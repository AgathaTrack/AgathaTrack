'use strict';

/**
 * Issue-agent handlers: shared
 *
 * Split out of issue-agent-handlers.js (R3 of #2717 S13). Moved verbatim; the entry
 * module re-exports every name, so workflows and tests keep their paths.
 */
const { fetchIssue, fetchAllIssueComments, setLabels, upsertMarkerComment, assignIssue, reopenIssue, closeIssue, rest, listProjectIssues } = require('./github-project-lib');
const { loadOrgFields, parseIssueFields, writeIssueFields } = require('../../scripts/issue_pipeline_v2_fields');
const { labelNames, v2Owns } = require('./pipeline-v2-owner');
const { listLinkedPrs, dodComplete } = require('../../scripts/issue_pipeline_v2_release');
const { umbrellaRollup, makeStageReader, describeBlockers } = require('../../scripts/issue_pipeline_v2_umbrella');

const ASSIGNEE = process.env.AGENT_ASSIGNEE || 'KanopeeKa';

const TRUSTED_UAT_BRANCH_AUTHORS = new Set(['pawpet-bot', 'pawpet-claude']);

const UAT_BRANCH_MARKER = '<!-- agent-uat-branch -->';

const MERGE_COMMIT_RE = /Merge commit:\s*`([0-9a-f]{40})`/i;


function isLightPlanTrackingIssue(issue) {
  return /^light-plan:/i.test(String(issue?.title || '').trim());
}


function lightPlanHasOpenChecklistItems(body) {
  const text = String(body || '');
  const idx = text.search(/(^|\n)#{2,4}\s*checklist/i);
  if (idx === -1) {
    return false;
  }
  return /^- \[ \]/m.test(text.slice(idx));
}


function parseTrustedMergeCommitFromComments(comments) {
  let latest = null;
  for (const comment of comments || []) {
    const author = comment.user?.login;
    const body = comment.body || '';
    if (!body.includes(UAT_BRANCH_MARKER)) {
      continue;
    }
    if (!author || !TRUSTED_UAT_BRANCH_AUTHORS.has(author)) {
      continue;
    }
    const match = MERGE_COMMIT_RE.exec(body);
    if (!match) {
      continue;
    }
    const updatedAt = comment.updated_at || comment.created_at || '';
    if (!latest || updatedAt >= latest.updatedAt) {
      latest = { mergeSha: match[1], updatedAt, commentId: comment.id };
    }
  }
  return latest?.mergeSha || null;
}


async function deployContainsMergeCommit(owner, repo, mergeSha, deploySha, token, compareFn) {
  if (!mergeSha || !deploySha || mergeSha === deploySha) {
    return mergeSha === deploySha;
  }
  try {
    const cmp = await (compareFn || ((a, b, c, d, t) =>
      rest('GET', `/repos/${a}/${b}/compare/${c}...${d}`, t)))(
      owner,
      repo,
      mergeSha,
      deploySha,
      token,
    );
    // compare base...head: `ahead` means head (deploy) contains base (merge) plus more.
    return cmp.status === 'ahead' || cmp.status === 'identical';
  } catch {
    return false;
  }
}


function parseLinkedIssues(prBody, { includeRefs = true } = {}) {
  const pattern = includeRefs
    ? /\b(?:fixes|closes|resolves|refs)\s+#(\d+)/gi
    : /\b(?:fixes|closes|resolves)\s+#(\d+)/gi;
  const matches = prBody.match(pattern) || [];
  return [...new Set(matches.map((m) => Number(m.replace(/\D/g, ''))))];
}


/**
 * Execute-plan control issue (driver programme), not a UAT ticket.
 * Light-plan tracking issues follow product release tracking (ISSUE-PIPELINE-D-002).
 */
function isPlanControlIssue(issue) {
  const title = String(issue?.title || '').trim();
  return /^(?:\[)?execute-plan\b/i.test(title);
}


/**
 * Issues the v2 engine owns (ISSUE_PIPELINE_V2=on, within the soak label if one is set) are left to
 * it: these handlers would move Status after the first merged PR, remove `busy` and reopen.
 */
function ownedByV2Engine(issue) {
  return v2Owns({ labels: labelNames(issue) });
}


/**
 * Sets the org `Stage` field, the board column. Agents do not write the project `Status` field. The
 * issue-fields PATCH replaces the issue's whole value set, so Blocked and Attempts the issue already
 * holds are carried in the same write.
 */
async function setIssueStage({ owner, repo, issueNumber, stageName, projectsPat }) {
  const fields = await loadOrgFields({ org: owner, token: projectsPat });
  const issue = await rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}`,
    projectsPat,
  );
  await writeIssueFields({
    owner,
    repo,
    issueNumber,
    token: projectsPat,
    fields,
    writes: { stage: stageName },
    parsed: parseIssueFields(issue, fields),
  });
}


function normalizeStageName(name) {
  return String(name || '').trim().toLowerCase();
}


function stageIs(actual, expected) {
  return normalizeStageName(actual) === normalizeStageName(expected);
}


/** Org `Stage` field (not the project Status column). */
async function readIssueOrgStage({ owner, repo, issueNumber, projectsPat, fields }) {
  const orgFields = fields || (await loadOrgFields({ org: owner, token: projectsPat }));
  const issue = await rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}`,
    projectsPat,
  );
  return { stage: parseIssueFields(issue, orgFields).stage, fields: orgFields };
}


/**
 * In progress → In Main (#2394 AAT): DoD ticked, no linked PR still open, ≥1 merge into `main`.
 */
async function mayEnterInMain({ owner, repo, issueNumber, issue, token, deps } = {}) {
  const fetchComments = deps?.fetchAllIssueComments ?? fetchAllIssueComments;
  const listPrs = deps?.listLinkedPrs ?? listLinkedPrs;
  const comments = await fetchComments(owner, repo, issueNumber, token);
  const { prs } = await listPrs({ owner, repo, issueNumber, token, comments, stage: 'In progress' });
  const someMergedToMain = prs.some((pr) => pr.merged && pr.base === 'main');
  const someOpen = prs.some((pr) => pr.state === 'open');
  return someMergedToMain && !someOpen && dodComplete(issue?.body);
}


/**
 * PIPE-UMB-D-001: an umbrella (issue with sub-issues) takes In Main or In UAT only when every
 * sub-issue is at In Main, In UAT or Done. An unreadable sub-issue list or stage fails closed.
 */
async function umbrellaClear({ owner, repo, issueNumber, projectsPat }) {
  try {
    const { blockers } = await umbrellaRollup({
      owner,
      repo,
      issueNumber,
      token: projectsPat,
      readStage: makeStageReader({ owner, repo, token: projectsPat }),
    });
    if (blockers.length > 0) {
      console.log(`Issue #${issueNumber}: umbrella waits for sub-issues ${describeBlockers(blockers)}; Stage left alone`);
    }
    return blockers.length === 0;
  } catch (error) {
    console.log(`Issue #${issueNumber}: umbrella rollup unreadable (${error.message}); Stage left alone`);
    return false;
  }
}


function ioOr(io) {
  return {
    mayEnterInMain: io?.mayEnterInMain || mayEnterInMain,
    umbrellaClear: io?.umbrellaClear || umbrellaClear,
    fetchIssue: io?.fetchIssue || fetchIssue,
    fetchAllIssueComments: io?.fetchAllIssueComments || fetchAllIssueComments,
    listProjectIssues: io?.listProjectIssues || listProjectIssues,
    compareCommits:
      io?.compareCommits ||
      ((o, r, base, head, tok) =>
        rest('GET', `/repos/${o}/${r}/compare/${base}...${head}`, tok)),
    fetchPullRequest: io?.fetchPullRequest || fetchPullRequest,
    setLabels: io?.setLabels || setLabels,
    reopenIssue: io?.reopenIssue || reopenIssue,
    setIssueStage: io?.setIssueStage || setIssueStage,
    readIssueOrgStage: io?.readIssueOrgStage || readIssueOrgStage,
    loadOrgFields: io?.loadOrgFields || ((args) => loadOrgFields(args)),
    upsertMarkerComment: io?.upsertMarkerComment || upsertMarkerComment,
    assignIssue: io?.assignIssue || assignIssue,
    closeIssue: io?.closeIssue || closeIssue,
    fetchPullsForCommit:
      io?.fetchPullsForCommit ||
      ((owner, repo, sha, tok) =>
        rest('GET', `/repos/${owner}/${repo}/commits/${sha}/pulls`, tok)),
  };
}


/** @param {number} prNumber @param {Date} [now] */
function uatTagName(prNumber, now = new Date()) {
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  return `uat-${yy}${mm}${dd}-${prNumber}`;
}


/** @param {string} ref Tag or ref name (e.g. uat-260716-193) */
function parseUatTag(ref) {
  const match = String(ref).match(/^uat-(\d{6})-(\d+)$/);
  if (!match) {
    return null;
  }
  return { yymmdd: match[1], prNumber: Number(match[2]) };
}


async function fetchPullRequest(owner, repo, prNumber, token) {
  return rest('GET', `/repos/${owner}/${repo}/pulls/${prNumber}`, token);
}


module.exports = {
  ASSIGNEE,
  TRUSTED_UAT_BRANCH_AUTHORS,
  UAT_BRANCH_MARKER,
  MERGE_COMMIT_RE,
  isLightPlanTrackingIssue,
  lightPlanHasOpenChecklistItems,
  parseTrustedMergeCommitFromComments,
  deployContainsMergeCommit,
  parseLinkedIssues,
  isPlanControlIssue,
  ownedByV2Engine,
  setIssueStage,
  normalizeStageName,
  stageIs,
  readIssueOrgStage,
  mayEnterInMain,
  umbrellaClear,
  ioOr,
  uatTagName,
  parseUatTag,
  fetchPullRequest,
};

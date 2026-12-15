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
/**
 * One primary delivery binding per PR (#3088 review). Pure: the caller passes the title from the same
 * snapshot as the body. Returns the single issue number written `(#n)` in the title that the body
 * also references, or null when there is no single binding (title missing or unreadable, none named,
 * or several). The PR's own number is never a binding, because squash titles append it.
 */
function resolvePrimaryIssue({ title, prNumber, issueNumbers }) {
  const named = [...String(title || '').matchAll(/\(#(\d+)\)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => n !== Number(prNumber) && issueNumbers.includes(n));
  const unique = [...new Set(named)];
  return unique.length === 1 ? unique[0] : null;
}

/**
 * The merge-time binding source (#3088 review). The subject of the squash commit on main is fixed at
 * merge and does not change when the PR title is edited, so every execution (merge handler, replay,
 * UAT result) reads the same primary. Null when the commit cannot be read: fail closed.
 */
async function primaryIssueFromMergeCommit({ api, owner, repo, mergeSha, prNumber, token, issueNumbers }) {
  if (!mergeSha) return null;
  let subject;
  try {
    subject = await api.fetchCommitSubject(owner, repo, mergeSha, token);
  } catch (error) {
    console.error(`PR #${prNumber}: merge commit unreadable, no delivery binding (${error.message})`);
    return null;
  }
  return resolvePrimaryIssue({ title: subject, prNumber, issueNumbers });
}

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
    fetchCommitSubject: io?.fetchCommitSubject || fetchCommitSubject,
    resolveReference: io?.resolveReference || ((args) => resolveReference(args)),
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


async function fetchCommitSubject(owner, repo, sha, token) {
  const commit = await rest('GET', `/repos/${owner}/${repo}/commits/${sha}`, token);
  return String(commit?.commit?.message || '').split('\n')[0];
}

async function fetchPullRequest(owner, repo, prNumber, token) {
  return rest('GET', `/repos/${owner}/${repo}/pulls/${prNumber}`, token);
}


/** Typed kinds a linked `#n` can resolve to (GH-03c). */
const REFERENCE_KIND = Object.freeze({
  ISSUE: 'issue',
  PULL_REQUEST: 'pull_request',
  NOT_FOUND: 'not_found',
});

/**
 * An unexpected reference-resolution failure. `classification` says what to do about it:
 * `authentication` and `permission` need a credential or scope fix, `transient` is a retry
 * candidate, `malformed` means GitHub answered something the handler cannot read. None of them
 * is evidence that the reference is invalid.
 */
class ReferenceResolutionError extends Error {
  constructor(message, { classification, status = null, number = null }) {
    super(message);
    this.name = 'ReferenceResolutionError';
    this.classification = classification;
    this.status = status;
    this.number = number;
  }
}

function classifyHttpFailure(status, headers) {
  if (status === 401) return 'authentication';
  if (status === 403) {
    // A 403 with an exhausted rate limit is a retry, not a missing scope.
    return headers?.get?.('x-ratelimit-remaining') === '0' ? 'transient' : 'permission';
  }
  if (status === 429 || status >= 500) return 'transient';
  return 'unexpected';
}

/**
 * Resolves one same-repository `#n` to a typed kind before any issue-specific call. GitHub's issue
 * endpoint also answers for pull requests (the object carries `pull_request`), so the kind is read
 * from the response rather than assumed from the keyword. A 404 is `not_found` only when the
 * repository itself is readable with the same token; otherwise the 404 may be a visibility or
 * permission gap and is raised as a failure. Network errors and unreadable bodies also throw.
 *
 * Narrow helper by design: the shared `rest()` client is unchanged, because it does not expose
 * the HTTP status that this classification needs.
 *
 * @param {{ owner: string, repo: string, number: number, token: string, fetchFn?: typeof fetch }} args
 * @returns {Promise<{ kind: string, number: number }>}
 */
async function resolveReference({ owner, repo, number, token, fetchFn = fetch }) {
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const get = async (url) => {
    try {
      return await fetchFn(url, { headers });
    } catch (error) {
      throw new ReferenceResolutionError(`network error resolving #${number}: ${error.message}`, {
        classification: 'transient',
        number,
      });
    }
  };

  const response = await get(`${base}/issues/${Number(number)}`);
  if (response.status === 404) {
    const repoResponse = await get(base);
    if (repoResponse.ok) {
      return { kind: REFERENCE_KIND.NOT_FOUND, number: Number(number) };
    }
    // A 404 on the repository itself means the token cannot see it: a permission gap, never "missing".
    throw new ReferenceResolutionError(
      `cannot confirm #${number} is missing: repository read returned ${repoResponse.status}`,
      {
        classification: repoResponse.status === 404 ? 'permission' : classifyHttpFailure(repoResponse.status, repoResponse.headers),
        status: repoResponse.status,
        number,
      },
    );
  }
  if (!response.ok) {
    throw new ReferenceResolutionError(`resolving #${number} failed with HTTP ${response.status}`, {
      classification: classifyHttpFailure(response.status, response.headers),
      status: response.status,
      number,
    });
  }

  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object' || Number(body.number) !== Number(number)) {
    throw new ReferenceResolutionError(`malformed issue response for #${number}`, {
      classification: 'malformed',
      status: response.status,
      number,
    });
  }
  return {
    kind: body.pull_request ? REFERENCE_KIND.PULL_REQUEST : REFERENCE_KIND.ISSUE,
    number: Number(number),
  };
}


/**
 * Resolves every candidate number before the caller performs any lifecycle write. Returns one
 * entry per number, in parse order. The first unexpected failure throws, so nothing downstream runs.
 * Non-issue outcomes are logged once per resolution with an actionable reason.
 */
async function resolveLinkedReferences({ api, owner, repo, numbers, token, source, prNumber }) {
  const references = [];
  for (const number of numbers) {
    const { kind } = await api.resolveReference({ owner, repo, number, token });
    references.push({ number, kind });
    if (kind === REFERENCE_KIND.PULL_REQUEST) {
      logReferenceOutcome({
        source,
        prNumber,
        number,
        outcome: 'reference_is_pull_request',
        reason: `#${number} is a pull request, not an issue; it is skipped. Link an issue with Refs/Fixes/Closes/Resolves #<issue>. PR-to-PR context needs no keyword.`,
      });
    } else if (kind === REFERENCE_KIND.NOT_FOUND) {
      logReferenceOutcome({
        source,
        prNumber,
        number,
        outcome: 'reference_not_found',
        reason: `#${number} does not exist in ${owner}/${repo}; it is skipped. Check the number in the PR body.`,
      });
    }
  }
  return references;
}


/** Structured, single-line log for the reference outcome. No PR comments are posted (no repeat noise). */
function logReferenceOutcome({ source, prNumber, number, outcome, reason }) {
  console.log(
    JSON.stringify({ event: 'linked_reference', source: source || 'merge', prNumber: prNumber ?? null, reference: number, outcome, reason }),
  );
}


/** UAT queue attribution: validated issue numbers only; a PR reference never appears as `issue-N`. */
function enqueuedByFor(prNumber, issueNumbers) {
  return issueNumbers.length > 0 ? `issue-${issueNumbers.join(',')}` : `pr-${prNumber}`;
}


module.exports = {
  REFERENCE_KIND,
  ReferenceResolutionError,
  resolveReference,
  resolveLinkedReferences,
  logReferenceOutcome,
  enqueuedByFor,
  ASSIGNEE,
  TRUSTED_UAT_BRANCH_AUTHORS,
  UAT_BRANCH_MARKER,
  MERGE_COMMIT_RE,
  isLightPlanTrackingIssue,
  lightPlanHasOpenChecklistItems,
  parseTrustedMergeCommitFromComments,
  deployContainsMergeCommit,
  parseLinkedIssues,
  resolvePrimaryIssue,
  primaryIssueFromMergeCommit,
  fetchCommitSubject,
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

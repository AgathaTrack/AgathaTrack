#!/usr/bin/env node
'use strict';

/**
 * auto-babysit.yml (workflow_dispatch from pull-request-relay.yml on main). Decides whether this PR has an
 * authorized driver to launch, and launches at most one pipeline-claude babysit (GH-04a).
 *
 * It never runs the universal babysit loop on its own. That loop runs only when `diagnostic_dry_run` is requested
 * explicitly. Every decision is one structured log line (`auto_babysit_outcome`) with the outcome:
 *   eligible          authorized, launched one babysit (`dispatched: true`)
 *   ineligible        no launch; reasons are posted once per PR revision and reason
 *   active_driver     an existing driver owns the PR (busy issue, execute-plan programme, fresh run marker)
 *   ownership_wait    a fresh `/ship-issue` lease owns the linked issue
 *   merge_lease_wait  informational: another PR holds merge-lease; this job never rebases
 *   obsolete_pr       PR is closed or merged
 *   superseded_revision  the PR head moved during evaluation; the newer revision's own event decides
 *   dry_run           explicit diagnostic dry-run (universal_babysit.sh --dry-run)
 *
 * Sync and push failures are classified by universal_babysit.sh (BABYSIT_OUTCOME lines); this job does not sync.
 *
 * @module .github/scripts/auto_babysit_run
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { createHash, randomBytes } = require('node:crypto');
const { parseRepo, rest, setLabels } = require('./github-project-lib');
const {
  inAutoBabysitR1Scope,
  parseLinkedIssueNumbers,
  buildDryRunVisibilityBody,
  buildEligibilityBody,
  ELIGIBILITY_MARKER,
} = require('../../scripts/lib/auto_babysit_scope');
const { fetchAllPages } = require('../../scripts/issue_pipeline_v2_comments');
const { listLinkedPrs } = require('../../scripts/lib/list_linked_prs');
const { loadConfig, resolveAgent, launchableAgents } = require('../../scripts/issue_pipeline_v2_config');
const {
  buildLaunchFailed,
  buildLaunchPending,
  buildLaunchRecord,
} = require('../../scripts/issue_pipeline_v2_launch');
const { launch } = require('../../scripts/pipeline_runners/claude');
const { planIdFromRefs } = require('../../scripts/lib/execute_plan_plans');
const { isFreshShipLease } = require('../../scripts/issue_pipeline_v2_ship_lease');
const { findTrustedRunMarker, isActiveRunMarker } = require('../../scripts/lib/pipeline_run_marker');
const { OUTCOMES, classifyPullRequest, isLifecycleSkip } = require('../../scripts/lib/ci_pr_eligibility');

const BUSY_LABEL = 'busy';
/** An active run marker owns the issue for this long after its last update (pipeline-claude-run timeout is 45 min). */
const RUN_MARKER_FRESH_MS = 60 * 60 * 1000;

function readEventPayload(env) {
  const file = env.GITHUB_EVENT_PATH;
  if (!file) {
    return {};
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function resolvePrNumber(event, env) {
  const manual = Number(env.PR_NUMBER || event?.inputs?.pr_number);
  if (Number.isInteger(manual) && manual > 0) {
    return manual;
  }
  const fromPr = event?.pull_request?.number;
  if (fromPr) {
    return Number(fromPr);
  }
  throw new Error('no pull request number in event');
}

function isTrue(value) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}

function labelNames(issue) {
  return (issue?.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
}

function isForkPull(pull, repoFullName) {
  const head = pull?.head?.repo?.full_name;
  return Boolean(head && repoFullName && head !== repoFullName);
}

/** Explicit diagnostics only. `--merge` is never passed: a babysit run does not grant merge authority. */
function dryRunArgs(prNumber) {
  return ['--pr', String(prNumber), '--dry-run'];
}

function parseBabysitOutcome(output) {
  const matches = [...String(output || '').matchAll(/^BABYSIT_OUTCOME (\{.*\})$/gm)];
  if (!matches.length) {
    return null;
  }
  try {
    return JSON.parse(matches[matches.length - 1][1]);
  } catch {
    return null;
  }
}

function runDryRunBabysit(repoRoot, prNumber) {
  const script = path.join(repoRoot, 'scripts', 'universal_babysit.sh');
  let output = '';
  let note = null;
  try {
    output = execFileSync(script, dryRunArgs(prNumber), {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 512 * 1024,
      timeout: 120_000,
    });
  } catch (error) {
    if (error.killed || error.signal === 'SIGTERM') {
      note = '(dry-run timed out after 120s; see Actions log)';
    } else {
      output = `${error.stdout || ''}\n${error.stderr || ''}`;
      note = `exit ${error.status ?? 1}`;
    }
  }
  const lines = String(output).split('\n').slice(-20);
  return { lines: note ? [...lines, note] : lines, outcome: parseBabysitOutcome(output) };
}

/**
 * Existing driver for the linked issue or PR, or null when none holds it. A stale busy-less run marker, an expired
 * lease, or a cleared `busy` label is a handoff: nothing here blocks recovery.
 * @returns {{ outcome: string, driver: string, reason: string } | null}
 */
function findExistingOwner({ pull, issue, comments, now }) {
  const labels = labelNames(issue);
  if (labels.includes(BUSY_LABEL)) {
    return { outcome: 'active_driver', driver: 'busy', reason: 'linked issue is `busy`; its pipeline run owns this PR' };
  }
  // Programme PRs (execute-plan plan and sync branches, light-plan and sprint integration bases) have their own driver.
  const planId = planIdFromRefs({ head_ref: pull?.head?.ref, base_ref: pull?.base?.ref });
  if (planId || labels.includes('execute-plan')) {
    return {
      outcome: 'active_driver',
      driver: 'programme',
      reason: 'programme PR (execute-plan, light-plan or sprint integration); its programme driver owns it (driver routing rows 1, 5, 7)',
    };
  }
  if (isFreshShipLease({ comments, now, labels })) {
    return { outcome: 'ownership_wait', driver: 'v2:ship', reason: 'a fresh `/ship-issue` lease owns the linked issue' };
  }
  const latest = findTrustedRunMarker(comments);
  if (latest && isActiveRunMarker(latest.marker)) {
    const updated = Date.parse(latest.comment.updated_at || latest.comment.created_at || '');
    if (Number.isFinite(updated) && now - updated < RUN_MARKER_FRESH_MS) {
      return {
        outcome: 'active_driver',
        driver: `run ${latest.marker.runId || 'unknown'}`,
        reason: 'an active pipeline run marker was updated within the run window',
      };
    }
  }
  return null;
}

function reasonKey(reasons) {
  return createHash('sha256').update(reasons.join('\n')).digest('hex').slice(0, 12);
}

/** Post the "not launched" comment unless this revision and reason already have one. */
async function postEligibilityOnce({ api, prNumber, sha, reasons }) {
  const shaKey = sha || 'unknown';
  const key = reasonKey(reasons);
  const marker = `<!-- ${ELIGIBILITY_MARKER} sha=${shaKey} reasons=${key} -->`;
  const comments = await api.listComments(prNumber);
  if (comments.some((comment) => String(comment.body || '').includes(marker))) {
    return 'deduped';
  }
  await api.createComment(prNumber, buildEligibilityBody({ prNumber, sha: shaKey, reasonKey: key, reasons }));
  return 'posted';
}

async function dispatchLiveBabysit({ api, owner, repo, issueNumber, config, token, launchAgent }) {
  const capable = launchableAgents(config, 'PR').filter((id) => resolveAgent(config, id)?.runner === 'claude');
  if (!capable.length) {
    throw new Error('no claude agent available for PR babysit dispatch');
  }
  const agentId = capable[0];
  const agent = resolveAgent(config, agentId);
  const issue = await api.getIssue(issueNumber);
  const nonce = randomBytes(16).toString('hex');
  await api.createComment(issueNumber, buildLaunchPending({ agent: agentId, purpose: 'babysit' }));
  await api.setLabels(issueNumber, [BUSY_LABEL], []);
  try {
    const out = await launchAgent({
      agent,
      issue,
      owner,
      repo,
      stage: 'babysit',
      method: 'PR',
      purpose: 'babysit',
      nonce,
      config,
      deps: { dispatchToken: token, randomRef: () => randomBytes(8).toString('hex') },
    });
    await api.createComment(
      issueNumber,
      buildLaunchRecord({
        runId: out.runId,
        agent: agentId,
        agentUrl: out.agentUrl || null,
        purpose: 'babysit',
        stage: 'babysit',
      }),
    );
    return { runId: out.runId, agentId };
  } catch (error) {
    await api.setLabels(issueNumber, [], [BUSY_LABEL]);
    await api.createComment(issueNumber, buildLaunchFailed({ agent: agentId, reason: error.message }));
    throw error;
  }
}

function defaultLog(record) {
  console.log(JSON.stringify({ event: 'auto_babysit_outcome', ...record }));
}

/**
 * Production decision path. Every outcome returns its record and logs it once.
 * Errors from the API propagate: a failed lookup is a visible failure, never a silent skip.
 */
async function runAutoBabysit({
  env = {},
  event = {},
  api,
  token,
  repoRoot,
  runDryRun = runDryRunBabysit,
  launchAgent = launch,
  loadConfigFn = loadConfig,
  now = Date.now(),
  log = defaultLog,
}) {
  const prNumber = resolvePrNumber(event, env);
  const repoFullName = env.GITHUB_REPOSITORY || '';
  const { owner, repo } = parseRepo(repoFullName);
  const liveEnabled = String(env.AUTO_BABYSIT_LIVE || '').trim().toLowerCase() === 'on';
  const diagnostic = isTrue(env.DIAGNOSTIC_DRY_RUN) || isTrue(event?.inputs?.diagnostic_dry_run);
  const expectedSha = event?.inputs?.head_sha || event?.pull_request?.head?.sha || null;

  const pull = await api.getPull(prNumber);
  const sha = pull.head?.sha || null;
  const emit = (outcome, fields = {}) => {
    const record = { outcome, pr: prNumber, sha: sha || expectedSha, ...fields };
    log(record);
    return record;
  };

  // Lifecycle classification (GH-03 shared helper): closed/merged PRs are obsolete, and a head that
  // moved since the triggering event is superseded by the newer revision's own event.
  const lifecycle = classifyPullRequest(pull, { eventHeadSha: expectedSha || '', eventNumber: prNumber });
  if (isLifecycleSkip(lifecycle.outcome)) {
    const outcome = lifecycle.outcome === OUTCOMES.SKIP_SUPERSEDED ? 'superseded_revision' : 'obsolete_pr';
    return emit(outcome, { reason: lifecycle.reason, expectedSha });
  }

  if (isForkPull(pull, repoFullName)) {
    const reasons = ['Fork PRs are out of scope for automatic babysitting.'];
    const comment = await postEligibilityOnce({ api, prNumber, sha, reasons });
    return emit('ineligible', { reasons, comment });
  }

  const author = pull.user?.login;
  const issueNumbers = parseLinkedIssueNumbers(`${pull.title || ''}\n${pull.body || ''}`);
  let issue = null;
  let comments = [];
  let prAuthors = [];
  if (issueNumbers.length === 1) {
    issue = await api.getIssue(issueNumbers[0]);
    comments = await api.listComments(issueNumbers[0]);
    const { prs } = await api.listLinkedPrs(issueNumbers[0], comments);
    prAuthors = [...new Set(prs.filter((linked) => linked.merged).map((linked) => linked.author).filter(Boolean))];
  }
  const inScope = inAutoBabysitR1Scope({ author, prAuthors });

  const reasons = [];
  if (!liveEnabled) reasons.push('`AUTO_BABYSIT_LIVE` is not `on`.');
  if (!inScope) reasons.push(`Author \`${author}\` is outside R1 pipeline scope.`);
  if (issueNumbers.length === 0) {
    reasons.push('No single `Refs #n` (or Fixes/Closes) issue on the PR for pipeline dispatch.');
  } else if (issueNumbers.length > 1) {
    reasons.push(`Multiple linked issues (${issueNumbers.join(', ')}); dispatch requires exactly one.`);
  }

  if (diagnostic) {
    const { lines, outcome: babysit } = runDryRun(repoRoot, prNumber);
    await api.createComment(
      prNumber,
      buildDryRunVisibilityBody({ prNumber, inScope, liveEnabled, reasons, summaryLines: lines }),
    );
    return emit('dry_run', { reasons, babysit: babysit || null });
  }

  if (reasons.length) {
    const comment = await postEligibilityOnce({ api, prNumber, sha, reasons });
    return emit('ineligible', { reasons, comment });
  }

  const issueNumber = issueNumbers[0];
  const existing = findExistingOwner({ pull, issue, comments, now });
  if (existing) {
    return emit(existing.outcome, { issue: issueNumber, driver: existing.driver, reason: existing.reason });
  }

  const holders = await api.listMergeLeaseHolders();
  const otherHolder = holders.find((holder) => holder.number !== prNumber);
  if (otherHolder) {
    emit('merge_lease_wait', {
      holder: otherHolder.number,
      reason: 'another PR holds merge-lease; the driver waits and does not rebase (policy §Merge coordination)',
    });
  }

  // A push during evaluation makes this decision obsolete; the newer revision's own event decides.
  const latest = await api.getPull(prNumber);
  if (latest.state !== 'open' || latest.merged) {
    return emit('obsolete_pr', { reason: 'PR closed or merged before launch' });
  }
  if (latest.head?.sha !== sha) {
    return emit('superseded_revision', { liveSha: latest.head?.sha || null, reason: 'head moved before launch' });
  }
  // Re-check ownership on fresh issue state immediately before launching. This narrows the window in
  // which another path (issue pipeline, manual handoff) can claim the issue; it is not an atomic claim.
  // The residual window is recorded as a limitation (the claim protocol is a follow-up, not part of GH-04a).
  const freshIssue = await api.getIssue(issueNumber);
  const freshComments = await api.listComments(issueNumber);
  const lateOwner = findExistingOwner({ pull: latest, issue: freshIssue, comments: freshComments, now });
  if (lateOwner) {
    return emit(lateOwner.outcome, {
      issue: issueNumber,
      driver: lateOwner.driver,
      reason: `owner appeared before launch: ${lateOwner.reason}`,
    });
  }

  const config = loadConfigFn();
  const { runId, agentId } = await dispatchLiveBabysit({
    api,
    owner,
    repo,
    issueNumber,
    config,
    token,
    launchAgent,
  });
  return emit('eligible', { dispatched: true, issue: issueNumber, agent: agentId, runId });
}

/** GitHub REST adapter used by main(). Tests pass an in-memory fake with the same method names. */
function createGitHubApi({ owner, repo, token }) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  return {
    getPull: (number) => rest('GET', `${base}/pulls/${number}`, token),
    getIssue: (number) => rest('GET', `${base}/issues/${number}`, token),
    listComments: (number) => fetchAllPages({ path: `${base}/issues/${number}/comments`, token }),
    createComment: (number, body) => rest('POST', `${base}/issues/${number}/comments`, token, { body }),
    setLabels: (number, add, remove) => setLabels(owner, repo, number, add, remove, token),
    // One page is enough: at most one PR holds merge-lease, so any second holder shows on the first page.
    listMergeLeaseHolders: () => rest('GET', `${base}/issues?labels=merge-lease&state=open&per_page=100`, token),
    listLinkedPrs: (issueNumber, comments) =>
      listLinkedPrs({ owner, repo, issueNumber, token, comments, stage: 'In progress' }),
  };
}

async function main(env = process.env) {
  const repoRoot = path.resolve(__dirname, '../..');
  if (!fs.existsSync(path.join(repoRoot, '.github/scripts/auto_babysit_run.js'))) {
    console.log(JSON.stringify({ event: 'auto_babysit_bootstrap_skip', reason: 'script not on main yet' }));
    return null;
  }
  const token = env.ENGINE_PAT || env.GH_TOKEN;
  if (!token) {
    throw new Error('ENGINE_PAT or GH_TOKEN required for in-repo PR auto-babysit');
  }
  const { owner, repo } = parseRepo(env.GITHUB_REPOSITORY || '');
  return runAutoBabysit({
    env,
    event: readEventPayload(env),
    api: createGitHubApi({ owner, repo, token }),
    token,
    repoRoot,
  });
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  runAutoBabysit,
  findExistingOwner,
  createGitHubApi,
  dryRunArgs,
  parseBabysitOutcome,
  postEligibilityOnce,
  RUN_MARKER_FRESH_MS,
};

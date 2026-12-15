'use strict';

/**
 * Execute-plan v2 observation: every GitHub read that feeds `decide()` (state-machine §4.0).
 * Reads only; writes live in execute_plan_tick.js.
 */

const { ExecutePlanError } = require('./execute_plan_constants');
const { findControlComments } = require('./execute_plan_approval');
const { acceptedAuthorizationIds } = require('./execute_plan_ack');
const { loadSnapshotAtRef } = require('./execute_plan_snapshot_v2');
const { parseStatusComment, STATUS_MARKER } = require('./execute_plan_status');
const { SCOPE_CONTEXT, scopeEntryFromStatuses, scopeFailedSince } = require('./execute_plan_scope_status');
const { isRequiredCheckFailure } = require('./execute_plan_checks');
const { assessPrimaryReviewLifecycle } = require('./pr_review_request_lib');
const { evaluateSecondaryGate } = require('./secondary_review_eval');

const CONFIG_PATH = '.github/execute-plan.config.json';
const SCOPE_CHECK = SCOPE_CONTEXT;
const UNKNOWN_RETRY_MS = 3000;
const PREUAT_ACTIVE = new Set(['queued', 'in_progress']);

/** Config / approval errors that prevent a decision exit `3` (contracts §3.7). */
function configError(message) {
  const err = new ExecutePlanError(message, 'config');
  err.exitCode = 3;
  return err;
}

const ms = (iso) => Date.parse(iso);
const labelNames = (labels) => (labels || []).map((l) => (typeof l === 'string' ? l : l.name));
const newest = (items, key = 'created_at') => items.reduce((a, b) => (!a || ms(b[key]) > ms(a[key]) ? b : a), null);

/** Config from main, control issue, status comment, snapshot at `init_sha`. Never reads the checkout. */
async function loadPlanContext(client, { planId, controlIssue }) {
  const file = await client.getFileAtRef(CONFIG_PATH, 'main');
  if (!file) throw configError(`${CONFIG_PATH} not found on main`);
  let config;
  try {
    config = JSON.parse(file.content);
  } catch (e) {
    throw configError(`${CONFIG_PATH} is not valid JSON: ${e.message}`);
  }

  let issueNumber = controlIssue ? Number(controlIssue) : null;
  if (!issueNumber && typeof client.listIssues === 'function') {
    const found = await client.listIssues({ labels: `plan:${planId}`, state: 'open' });
    const hit = (found || []).find((i) => !i.pull_request);
    issueNumber = hit ? hit.number : null;
  }
  if (!issueNumber) throw configError(`control issue for ${planId} not found (pass --issue N)`);

  const issue = await client.getIssue(issueNumber);
  const comments = await client.listIssueComments(issueNumber);
  const marker = STATUS_MARKER(planId);
  // Only the bot's own comment counts: its `init_sha` selects the snapshot everything else trusts.
  const statusComment = newest(
    comments.filter((c) => String(c.body || '').trimStart().startsWith(marker) && c.user && c.user.login === config.bot_login),
    'created_at',
  );
  const status = statusComment ? parseStatusComment(statusComment.body) : null;
  if (!status) throw configError(`status comment ${marker} not found on issue #${issueNumber}`);
  if (!status.init_sha) throw configError(`status comment on issue #${issueNumber} has no init_sha`);

  let loaded;
  try {
    loaded = await loadSnapshotAtRef(client, planId, status.init_sha);
  } catch (e) {
    throw configError(e.message);
  }
  return {
    planId,
    config,
    issueNumber,
    issue,
    comments,
    statusComment,
    status,
    snapshot: loaded.snapshot,
    planMarkdown: loaded.planMarkdown,
    acceptedAuthorizations: await acceptedAuthorizationIds(client, comments),
  };
}

async function readPull(client, number, sleep) {
  let pull = await client.getPull(number);
  if (pull.mergeable_state === 'unknown' && pull.state === 'open') {
    await sleep(UNKNOWN_RETRY_MS);
    pull = await client.getPull(number);
  }
  return pull;
}

/** `statuses` = the head's commit statuses: the scope result is read from the trusted status only, never from a check run. */
function latestRuns(runs, names, statuses = []) {
  return names.map((name) => {
    if (name === SCOPE_CHECK) {
      return scopeEntryFromStatuses(statuses)
        || { name, status: 'missing', conclusion: null, reason: null, completed_at: null };
    }
    const mine = runs.filter((r) => r.name === name);
    const run = mine.reduce((x, y) => (!x || Number(y.id) > Number(x.id) ? y : x), null);
    if (!run) return { name, status: 'missing', conclusion: null, reason: null, completed_at: null };
    return {
      name,
      status: run.status,
      conclusion: run.conclusion || null,
      reason: null,
      completed_at: run.completed_at || null,
    };
  });
}

async function failedAttempts(client, pr, names, epoch, headRuns, headStatuses, commits) {
  if (!epoch) return 0;
  const shas = [...new Set(commits.map((c) => c.sha))];
  let attempts = 0;
  for (const sha of shas) {
    const runs = sha === pr.head.sha ? headRuns : await client.listCheckRuns(sha);
    const statuses = !names.includes(SCOPE_CHECK) ? [] : sha === pr.head.sha ? headStatuses : await client.listCommitStatuses(sha);
    const failed = scopeFailedSince(statuses, epoch) || runs.some(
      (r) => r.name !== SCOPE_CHECK && names.includes(r.name) && isRequiredCheckFailure(r.conclusion) && r.completed_at && ms(r.completed_at) > ms(epoch),
    );
    if (failed) attempts += 1;
  }
  return attempts;
}

async function readyAt(client, pull) {
  if (pull.draft) return null;
  const timeline = await client.listIssueTimeline(pull.number);
  const ready = newest(timeline.filter((e) => e.event === 'ready_for_review'));
  return ready ? ready.created_at : pull.created_at;
}

const latestOf = (times) => times.filter(Boolean).reduce((a, b) => (!a || ms(b) > ms(a) ? b : a), null);

/** Newest `completed_at` once every check run on the head is complete; null while any is queued or running. */
function settledAt(runs) {
  if (!runs.length || runs.some((r) => r.status !== 'completed')) return null;
  return latestOf(runs.map((r) => r.completed_at));
}

/** @returns {Promise<object>} PrObs (state-machine §4.0) */
async function observePr(client, pr, { requiredChecks, epoch, owners = [], sleep = (t) => new Promise((r) => setTimeout(r, t)) }) {
  const pull = await readPull(client, pr.number, sleep);
  const headSha = pull.head.sha;
  const headRuns = await client.listCheckRuns(headSha);
  const headStatuses = requiredChecks.includes(SCOPE_CHECK) ? await client.listCommitStatuses(headSha) : [];
  const commits = await client.listPullCommits(pull.number);
  const headCommit = commits.find((c) => c.sha === headSha);
  const [threads, reviews, issueComments, ready, attempts] = await Promise.all([
    client.listUnresolvedThreads(pull.number),
    client.listPullReviews(pull.number),
    client.listIssueComments(pull.number),
    readyAt(client, pull),
    failedAttempts(client, { number: pull.number, head: { sha: headSha } }, requiredChecks, epoch, headRuns, headStatuses, commits),
  ]);
  const primaryLifecycle = assessPrimaryReviewLifecycle({ pull, issueComments, reviews });
  const secondaryGate = evaluateSecondaryGate({ pull, issueComments, reviews });
  const lastByUser = new Map();
  for (const r of reviews) {
    if (!r.user || !['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)) continue;
    const prev = lastByUser.get(r.user.login);
    if (!prev || ms(r.submitted_at) >= ms(prev.submitted_at)) lastByUser.set(r.user.login, r);
  }
  return {
    number: pull.number,
    node_id: pull.node_id,
    state: pull.merged_at ? 'merged' : pull.state,
    draft: Boolean(pull.draft),
    merged_at: pull.merged_at || null,
    merge_commit_sha: pull.merged_at ? pull.merge_commit_sha || null : null,
    head_ref: pull.head.ref,
    head_sha: headSha,
    base_ref: pull.base.ref,
    created_at: pull.created_at,
    ready_at: ready,
    mergeable_state: pull.mergeable_state || 'unknown',
    auto_merge_enabled: Boolean(pull.auto_merge),
    labels: labelNames(pull.labels),
    body: pull.body || '',
    checks: latestRuns(headRuns, requiredChecks, headStatuses),
    checks_settled_at: settledAt(headRuns),
    head_activity_at: latestOf([
      headCommit && headCommit.commit && headCommit.commit.committer && headCommit.commit.committer.date,
      ...headRuns.flatMap((r) => [r.started_at, r.completed_at]),
    ]),
    failed_attempts_since_epoch: attempts,
    unresolved_threads: threads,
    copilot_review_submitted: reviews.some((r) => r.user && /^copilot/i.test(r.user.login)),
    primary_review_required: primaryLifecycle.required,
    primary_review_merge_allowed: primaryLifecycle.mergeAllowed,
    secondary_review_required: Boolean(secondaryGate.secondary?.requirement?.required),
    secondary_review_merge_allowed: Boolean(secondaryGate.pass),
    owner_approved: owners.some((o) => lastByUser.has(o) && lastByUser.get(o).state === 'APPROVED'),
  };
}

const usable = (p) => p.state === 'open' || Boolean(p.merged_at); // closed-unmerged is ignored

/** @returns {Promise<object>} Observations with `uat: null` (tick fills it via observeUat, WP5). */
async function observe(client, ctx, { now, sleep }) {
  const { snapshot, config, status } = ctx;
  const integ = snapshot.integration_branch;
  const auth = findControlComments(ctx.comments, snapshot, config, { accepted: ctx.acceptedAuthorizations || new Set() });
  const epoch = auth.authorizing && auth.authorizing.valid ? auth.authorizing.created_at : null;
  const prOpts = (base) => ({
    requiredChecks: (base === 'main' ? config.required_checks.main : config.required_checks.integration),
    epoch,
    owners: config.owners,
    sleep,
  });
  const mostRecent = async (query) => {
    const pulls = (await client.listPulls({ ...query, state: 'all', pages: 1 })).filter(usable);
    const pick = newest(pulls);
    return pick ? observePr(client, pick, prOpts(pick.base.ref)) : null;
  };

  /** Phase branch may have a merged PR plus a newer open duplicate (#2236 vs #2237); merged wins. */
  const observePhase = async (headRef, baseRef) => {
    const pulls = (await client.listPulls({ head: headRef, base: baseRef, state: 'all', pages: 1 })).filter(usable);
    const mergedPull = newest(pulls.filter((p) => p.merged_at));
    const pick = mergedPull || newest(pulls);
    return {
      merged_into_integration: Boolean(mergedPull),
      pr: pick ? await observePr(client, pick, prOpts(baseRef)) : null,
      branchActivity: pulls.length > 0,
    };
  };

  const mainBranch = await client.getBranch('main');
  const mainHead = mainBranch && mainBranch.commit && mainBranch.commit.sha;
  const runs = await client.listWorkflowRuns(config.uat.preuat_workflow, { branch: 'main', pages: 1 });
  const preuatQueued = runs.some((r) => PREUAT_ACTIVE.has(r.status) && r.head_sha === mainHead);

  const integBranch = await client.getBranch(integ);
  const integration = { exists: Boolean(integBranch), head_sha: integBranch ? integBranch.commit.sha : null, behind_main_by: 0 };
  if (integBranch) integration.behind_main_by = (await client.compare(integ, 'main')).ahead_by || 0;

  const phases = [];
  for (const def of snapshot.phases) {
    const branchExists = Boolean(await client.getBranch(def.branch));
    const phase = await observePhase(def.branch, integ);
    phases.push({
      id: def.id,
      branch_exists: branchExists || phase.branchActivity,
      merged_into_integration: phase.merged_into_integration,
      pr: phase.pr,
    });
  }

  const syncOpen = (await client.listPulls({ head: 'main', base: integ, state: 'open', pages: 1 }))[0] || null;
  const intoInteg = await client.listPulls({ base: integ, state: 'all', pages: 3 });
  const syncPrefix = `cursor/${snapshot.plan_id}-sync-`;
  const resolves = intoInteg.filter((p) => p.head.ref.startsWith(syncPrefix) && epoch && ms(p.created_at) > ms(epoch)).length;
  const resolveOpen = newest(intoInteg.filter((p) => p.state === 'open' && p.head.ref.startsWith(syncPrefix)));

  const intoMain = await client.listPulls({ base: 'main', state: 'all', pages: 3 });
  const remPrefix = `cursor/${snapshot.plan_id}-remedial-`;
  const rem = intoMain.filter((p) => p.head.ref.startsWith(remPrefix));
  const remOpen = newest(rem.filter((p) => p.state === 'open'));
  const mergedRem = rem.filter((p) => p.merged_at && epoch && ms(p.merged_at) > ms(epoch)).length;

  const supportHeadRe = new RegExp(
    `^cursor/${snapshot.plan_id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-support-(\\d+)-\\d+$`,
  );
  const openByPhase = {};
  const mergedByPhase = {};
  for (const def of snapshot.phases) {
    const related = intoInteg.filter((p) => {
      const m = supportHeadRe.exec(p.head.ref || '');
      return m && m[1] === String(def.id);
    });
    openByPhase[def.id] = related.filter((p) => p.state === 'open').length;
    mergedByPhase[def.id] = related.filter((p) => p.merged_at && epoch && ms(p.merged_at) > ms(epoch)).length;
  }

  return {
    now,
    control: {
      labels: labelNames(ctx.issue.labels),
      authorizing: auth.authorizing,
      revoke_comment_at: auth.revoke_comment_at,
      status,
    },
    init_sha: status.init_sha,
    main: { head_sha: mainHead, preuat_queued_for_head: preuatQueued },
    integration,
    phases,
    sync: {
      open_pr: syncOpen ? await observePr(client, syncOpen, prOpts(integ)) : null,
      resolve_pr: resolveOpen ? await observePr(client, resolveOpen, prOpts(integ)) : null,
      resolve_prs_since_epoch: resolves,
    },
    release: { pr: await mostRecent({ head: integ, base: 'main' }) },
    remedial: { open_pr: remOpen ? await observePr(client, remOpen, prOpts('main')) : null, merged_since_epoch: mergedRem },
    support: { open_by_phase: openByPhase, merged_by_phase: mergedByPhase },
    uat: null,
  };
}

module.exports = { CONFIG_PATH, configError, latestRuns, loadPlanContext, observe, observePr };

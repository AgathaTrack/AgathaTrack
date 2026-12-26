'use strict';

/**
 * Pipeline v2 release readers (#2385 run B, P5): facts for the stages after Ready. Everything is
 * read, nothing is written: linked pull requests, the definition-of-done checklist, the engine's
 * own resume / intent-review markers, and what UAT and production have deployed.
 *
 * A pull request is "linked" when its body or title says `Refs|Closes|Fixes|Resolves #<n>` after
 * discovery from the timeline, issue comments, `v2:delivered` markers, or a bounded search (PIPE-V2-D-LINK-001).
 * The merge that counts is a merge into `main`; a phase PR merged into an integration branch is only open or closed work.
 */

const { rest } = require('../.github/scripts/github-project-lib');
const { PullFilesOverflow } = require('./lib/execute_plan_github');
const { fetchAllPages } = require('./issue_pipeline_v2_comments');
const { parseLaunchComment } = require('./issue_pipeline_v2_launch');
const { findVerifiedDoneVerdicts } = require('./issue_pipeline_v2_verdict');
const { commitOf } = require('./issue_pipeline_v2_secrets');
const {
  linksIssue,
  listLinkedPrs,
  deriveResumedExitSilent,
  buildProgressFinishChecklist,
  normalizeListLinkedPrsResult,
} = require('./lib/list_linked_prs');

const {
  dodComplete,
  isDeferredSoakDoDLine,
  isDeferredPostMergeDoDLine,
  DEFERRED_SOAK_DOOD_UNTICKED,
  DEFERRED_POST_MERGE_DOD_UNTICKED,
} = require('./lib/delivery_dod');
const {
  latestMergedUnfinishedAlertPr,
  mergedUnfinishedAlertPrs,
} = require('./lib/github_issue_workflow_markers');

const PULL_FILES_LIMIT = 3000;

const RESUME = 'v2:resume';
const CLOSEOUT = 'v2:closeout';
const REOPENED = 'v2:reopened';
const INTENT_REVIEW = 'v2:intent-review';
const CLOSEOUT_MARKER = /<!--\s*v2:closeout\b[^>]*\bmerge=([0-9a-f]+)\b[^>]*\bok=(0|1)\b/i;

/**
 * Newest engine delivery-cycle start: `v2:launch` / `v2:launch-pending` (delivery) or `v2:resume ok=1`.
 * `v2:launch-acked` is a receipt, not a start: the engine writes it on a later tick, so a run that posts
 * `done handoff` first would otherwise be older than its own cycle (#3162).
 */
function newestDeliveryCycleAt(comments, engine) {
  let newest = 0;
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at)) {
      continue;
    }
    if (
      markerNote(comment, engine, RESUME) &&
      !/<!--\s*v2:resume\b[^>]*\bok=0\b/.test(comment.body || '') &&
      at > newest
    ) {
      newest = at;
    }
    const record = parseLaunchComment(comment);
    if (
      record &&
      record.purpose === 'delivery' &&
      ['launch', 'launch-pending'].includes(record.kind) &&
      at > newest
    ) {
      newest = at;
    }
  }
  return newest > 0 ? newest : null;
}

/** Newest verified `done handoff` at or after the current delivery cycle start (PIPE-V2-D-HANDOFF-001). */
function deriveLastDoneHandoffAt({ comments, engineLogins, config }) {
  if (!config) {
    return null;
  }
  const engine = new Set(engineLogins || []);
  const cycleAt = newestDeliveryCycleAt(comments, engine);
  if (cycleAt == null) {
    return null;
  }
  const done = findVerifiedDoneVerdicts({ comments, config, engineLogins, limits: config.limits });
  const handoffs = done.filter((v) => v.value === 'handoff' && v.at >= cycleAt);
  return handoffs.length ? handoffs.at(-1).at : null;
}

/** An intent review counts only for the merge it was requested for (a later merge needs a new one). */
/**
 * The intent request for `mergeSha` (the newest one) and, when `config` is given, the time of its
 * verified done verdict (`doneAt`): a done verdict by the requested agent, posted at or after the
 * request (PIPE-V2-D-2696-002). Without `config` nothing can be verified, so `doneAt` stays null.
 */
function deriveIntentReviewFacts(comments, engineLogins, mergeSha, config) {
  if (!mergeSha) {
    return { requested: false };
  }
  const engine = new Set(engineLogins || []);
  let latest = null;
  const marker = new RegExp(`<!--\\s*${INTENT_REVIEW}\\b[^>]*\\bmerge=${mergeSha}\\b`);
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const body = comment.body || '';
    if (!marker.test(body)) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at)) {
      continue;
    }
    const agentMatch = body.match(/\bagent=([^\s>]+)/);
    if (!latest || at > latest.requestedAt) {
      latest = { requested: true, agent: agentMatch?.[1] || null, requestedAt: at };
    }
  }
  if (!latest) {
    return { requested: false };
  }
  return { ...latest, doneAt: config ? intentDoneAt(comments, engineLogins, latest, config) : null };
}

/** Post time of the newest verified done verdict of the requested agent, at or after the request. */
function intentDoneAt(comments, engineLogins, request, config) {
  if (!request.agent) return null;
  const done = findVerifiedDoneVerdicts({ comments, config, engineLogins, limits: config.limits });
  const mine = done.filter(
    (v) =>
      v.agentId === request.agent &&
      v.at >= request.requestedAt &&
      Number.isFinite(v.launchAt) &&
      v.launchAt >= request.requestedAt,
  );
  return mine.length ? mine.at(-1).at : null;
}

function intentReviewRequested(comments, engine, mergeSha) {
  return deriveIntentReviewFacts(comments, [...engine], mergeSha).requested;
}

function markerNote(comment, engine, marker) {
  return (
    engine.has(comment.user?.login) &&
    new RegExp(`<!--\\s*${marker}\\b`).test(comment.body || '')
  );
}

/**
 * A delivery run the engine started: `v2:launch-pending`, `v2:launch`, or `v2:launch-acked` with
 * `purpose=delivery` (or a legacy record with no purpose, treated as delivery). Doorbells and
 * `v2:launch-failed` do not count.
 */
const { commentCountsAsDeliveryActivity, engineCommentStartsDeliveryRun } = require('./lib/pipeline_delivery_worker_launch_evidence');
const {
  latestCloseoutUnauthorizedAlertPr,
  closeoutUnauthorizedAlertPrs,
} = require('./lib/pipeline_closeout_unauthorized_hold');

function engineStartedRun(comment, engine) {
  return engineCommentStartsDeliveryRun(comment, [...engine]);
}

/**
 * Delivery facts for In progress, In Main and In UAT.
 * `lastActivityAt` is the newest linked-PR update or non-engine comment: the engine's own
 * comments must not keep a stalled issue looking alive.
 */
function deriveDeliveryFacts({ issue, prs, comments, engineLogins, config }) {
  const engine = new Set(engineLogins || []);
  const merges = prs
    .filter((pr) => pr.merged && pr.base === 'main')
    .sort((a, b) => String(a.mergedAt).localeCompare(String(b.mergedAt)));
  const times = [
    ...prs.map((pr) => Date.parse(pr.updatedAt)),
    ...(comments || [])
      .filter((c) => commentCountsAsDeliveryActivity(c, engineLogins))
      .map((c) => Date.parse(c.created_at)),
  ].filter(Number.isFinite);
  const labels = (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
  const resumes = resumeRecords(comments, engine);
  const failedResumes = resumes.filter((record) => !record.ok);
  const lastMergeSha = merges.at(-1)?.mergeSha || null;
  const openLinkedPrs = prs.filter((pr) => pr.state === 'open').length;
  const checklistComplete = dodComplete(issue.body);
  const closeout = closeoutRecords(comments, engine, lastMergeSha);
  const failedCloseouts = closeout.filter((record) => !record.ok);
  const lastDoneHandoffAt = deriveLastDoneHandoffAt({ comments, engineLogins, config });
  return {
    delivery: {
      busy: labels.includes('busy'),
      dodComplete: checklistComplete,
      openLinkedPrs,
      mergedIntoMain: merges.length,
      mergedPrNumbers: merges.map((pr) => pr.number),
      lastMergeSha,
      mergedNotFinished: merges.length >= 1 && openLinkedPrs === 0 && !checklistComplete,
      lastActivityAt: times.length > 0 ? Math.max(...times) : null,
      // Only a resume that started uses the one resume; one that failed to start is retried on the backoff.
      resumed: resumes.some((record) => record.ok),
      failedResumes: failedResumes.length,
      lastResumeFailureAt: failedResumes.at(-1)?.at ?? null,
      closeoutOkForMerge: closeout.some((record) => record.ok),
      closeoutMarkerForMerge: closeout.length > 0,
      failedCloseouts: failedCloseouts.length,
      lastCloseoutFailureAt: failedCloseouts.at(-1)?.at ?? null,
      // Only a run the engine started is the engine's to resume; a hand-driven issue has no record.
      engineLaunched: (comments || []).some((c) => engineStartedRun(c, engine)),
      lastDoneHandoffAt,
    },
    intentReview: deriveIntentReviewFacts(comments, engineLogins, merges.at(-1)?.mergeSha, config),
    prAuthors: [...new Set(prs.filter((pr) => pr.merged).map((pr) => pr.author).filter(Boolean))],
    mergedUnfinishedAlertPr: latestMergedUnfinishedAlertPr(comments, engineLogins),
    mergedUnfinishedAlertPrs: mergedUnfinishedAlertPrs(comments),
    closeoutUnauthorizedAlertPr: latestCloseoutUnauthorizedAlertPr(comments, engineLogins),
    closeoutUnauthorizedAlertPrs: closeoutUnauthorizedAlertPrs(comments),
  };
}

/** Engine `v2:resume` records, oldest first: `{ ok, at }`. A record without `ok=0` started. */
function resumeRecords(comments, engine) {
  return (comments || [])
    .filter((c) => markerNote(c, engine, RESUME))
    .map((c) => ({ ok: !/<!--\s*v2:resume\b[^>]*\bok=0\b/.test(c.body || ''), at: Date.parse(c.created_at) }))
    .sort((a, b) => a.at - b.at);
}

/** Engine `v2:closeout` records for one merge sha, oldest first. */
function closeoutRecords(comments, engine, mergeSha) {
  if (!mergeSha) {
    return [];
  }
  const sha = String(mergeSha).toLowerCase();
  return (comments || [])
    .filter((c) => engine.has(c.user?.login))
    .map((c) => {
      const match = CLOSEOUT_MARKER.exec(c.body || '');
      if (!match || match[1].toLowerCase() !== sha) {
        return null;
      }
      return { ok: match[2] === '1', at: Date.parse(c.created_at) };
    })
    .filter(Boolean)
    .sort((a, b) => a.at - b.at);
}

function buildCloseout({ mergeSha, agent, ok }) {
  return [
    `<!-- ${CLOSEOUT} merge=${mergeSha} ok=${ok ? 1 : 0} -->`,
    ok
      ? `Started close-out run \`${agent}\` for merge \`${mergeSha}\`: tick delivery DoD rows against \`main\`, then \`finish-work\`.`
      : `Close-out for merge \`${mergeSha}\` failed to start (\`${agent}\`). The engine retries on the launch backoff.`,
  ].join('\n');
}

/** Fact name for a stalled hold after close-out (PIPE-V2-D-CLOSE-001 / #2717 S4). */
function progressStallMissing(delivery) {
  if ((delivery?.mergedIntoMain || 0) < 1) {
    return 'no-merge';
  }
  if ((delivery?.openLinkedPrs || 0) > 0) {
    return 'open-linked-pr';
  }
  if (delivery?.busy) {
    return 'busy';
  }
  if (!delivery?.dodComplete) {
    return 'dod-incomplete';
  }
  return 'dod-incomplete';
}

/** The engine reopened this issue once; a second close is then taken as deliberate. */
function reopenedByEngine(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  return (comments || []).some((comment) => markerNote(comment, engine, REOPENED));
}

function buildReopened({ stage }) {
  return [
    `<!-- ${REOPENED} -->`,
    `This issue was closed while its \`Stage\` was **${stage}**, before Done. An issue stays open until production has the merge, so it was reopened. If the close was deliberate, set \`Stage\` to Backlog or Done, or label it \`manual-only\`; the engine does not reopen it a second time.`,
  ].join('\n');
}

/**
 * `nonce` is the resumed run's nonce: only its hash is written (`commit=`), so the run's `done` verdict can
 * bind to this resume the way it binds to a `v2:launch` (PIPE-V2-D-REV3-011, #3162). A failed resume has no run.
 */
function buildResume({ agent, ok, runId = null, cursorAgentId = null, nonce = null }) {
  const result =
    `${runId ? ` run=${runId}` : ''}${cursorAgentId ? ` cursor_agent=${cursorAgentId}` : ''}` +
    `${ok && nonce ? ` commit=${commitOf(nonce)}` : ''}`;
  return [
    `<!-- ${RESUME} agent=${agent} ok=${ok ? 1 : 0}${result} -->`,
    ok
      ? `The run on this issue went quiet, so ${agent} was started again. If it goes quiet again the issue is marked \`Blocked: stalled\`.`
      : `The run on this issue went quiet and restarting ${agent} failed. It is retried on the launch backoff.`,
  ].join('\n');
}

const DEPLOY_WORKFLOWS = { UAT: 'deploy-uat.yml', PROD: 'deploy-prod.yml' };

/**
 * The commit the newest successful run of a deploy workflow ran for, or null. The `UAT` / `PROD`
 * environments are also used by smoke, reset and gate jobs, so a deployment record there does not
 * mean "deployed"; a green run of the deploy workflow itself does. Its `head_sha` is the `main`
 * commit being promoted (checked against the real runs). `status=success&per_page=1` also means
 * there is nothing to page through.
 */
async function latestDeploySha({ owner, repo, environment, token, restFn = rest }) {
  const file = DEPLOY_WORKFLOWS[environment];
  if (!file) {
    throw new Error(`No deploy workflow for environment ${environment}`);
  }
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const runs = await restFn('GET', `${base}/actions/workflows/${file}/runs?status=success&branch=main&per_page=1`, token);
  return runs?.workflow_runs?.[0]?.head_sha || null;
}

/** Does `deploySha` contain `mergeSha`? Compare reports `ahead` or `identical` when it does. */
async function deployContains({ owner, repo, mergeSha, deploySha, token, restFn = rest }) {
  if (!mergeSha || !deploySha) {
    return false;
  }
  if (mergeSha === deploySha) {
    return true;
  }
  try {
    const compare = await restFn(
      'GET',
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/compare/${mergeSha}...${deploySha}`,
      token,
    );
    return compare.status === 'ahead' || compare.status === 'identical';
  } catch {
    return false;
  }
}

/**
 * Every changed file of every merged PR linked to the issue (#2514 P3). Fail closed on overflow or API errors.
 */
async function loadMergedPrChangedPaths({ owner, repo, prNumbers, token, restFn = rest, listPullFiles }) {
  if (!prNumbers?.length) {
    return { changedPaths: [], changedPathsError: 'no-merged-prs' };
  }
  const list = listPullFiles || (async (number) => {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const files = await fetchAllPages({ path: `${base}/pulls/${number}/files`, token, restFn });
    if (files.length >= PULL_FILES_LIMIT) {
      const pull = await restFn('GET', `${base}/pulls/${number}`, token);
      const total = Math.max(files.length, Number(pull?.changed_files) || 0);
      if (total > PULL_FILES_LIMIT) {
        throw new PullFilesOverflow(
          `PR #${number} changes ${total} files; the API lists at most ${PULL_FILES_LIMIT}`,
        );
      }
    }
    return files;
  });
  try {
    const paths = new Set();
    for (const number of prNumbers) {
      const files = await list(number);
      for (const file of files) {
        if (file?.filename) paths.add(file.filename);
        if (file?.previous_filename) paths.add(file.previous_filename);
      }
    }
    return { changedPaths: [...paths] };
  } catch (error) {
    if (error instanceof PullFilesOverflow || error?.name === 'PullFilesOverflow') {
      return { changedPathsError: 'overflow' };
    }
    return { changedPathsError: String(error?.message || error || 'files-api-error') };
  }
}

module.exports = {
  RESUME,
  CLOSEOUT,
  engineStartedRun,
  INTENT_REVIEW,
  linksIssue,
  listLinkedPrs,
  normalizeListLinkedPrsResult,
  deriveResumedExitSilent,
  buildProgressFinishChecklist,
  loadMergedPrChangedPaths,
  dodComplete,
  isDeferredSoakDoDLine,
  isDeferredPostMergeDoDLine,
  DEFERRED_SOAK_DOOD_UNTICKED,
  DEFERRED_POST_MERGE_DOD_UNTICKED,
  deriveDeliveryFacts,
  closeoutRecords,
  buildCloseout,
  progressStallMissing,
  buildResume,
  reopenedByEngine,
  buildReopened,
  latestDeploySha,
  deployContains,
};

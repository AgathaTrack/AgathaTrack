#!/usr/bin/env node
'use strict';

/**
 * Collect, wait on and gate automatic PR reviews for /babysit, /babysit-plus and /babysit-uat.
 *
 *   node scripts/babysit_pr_reviews.js collect --pr <url|num>
 *   node scripts/babysit_pr_reviews.js wait --pr <url|num> [--timeout-min 15] [--interval-sec 30]
 *   node scripts/babysit_pr_reviews.js gate --pr <url|num> [--timeout-min 15] [--interval-sec 30]
 *
 * `gate` also waits for an in-progress secondary (Codex) review after the primary review is ready
 * (lib/babysit_secondary_wait.js). `wait` and `collect` stay primary-only.
 * Policy: docs/agent-efficiency/autonomous-pr-policy.md §Automatic reviews
 */

const { execSync, spawnSync } = require('child_process');
const { setTimeout: sleepMs } = require('timers/promises');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const {
  buildReviewCollectReport,
  isCopilotLogin,
  normalizeReviewThreads,
  parsePrRef,
  primaryReviewHold,
  readReviewThreadPage,
} = require('./lib/babysit_pr_reviews_lib');
const {
  buildReviewThreadsResponse,
  checkRollupFromRest,
  collectPages,
  isCcrGraphqlRefusal,
} = require('./lib/babysit_rest_snapshot_lib');
const { assessCursorReviewStatus } = require('./lib/pr_review_request_lib');
const { resolveRepository } = require('./lib/execute_plan_project');

const { evaluateSecondaryGate } = require('./lib/secondary_review_eval');
const {
  isSecondaryReviewHeadReady,
  mergeCommitStatusesIntoRollup,
} = require('./lib/babysit_merge_ruleset_ci_lib');
const {
  assessSecondaryActuatorLifecycle,
  SECONDARY_PHASE,
} = require('./lib/secondary_review_request_lib');
const { resolveBabysitWaitExit } = require('./lib/babysit_pr_reviews_gate');
const { CONFIG } = require('./lib/secondary_review_config');
const {
  resolveGateExitAfterSecondaryWait,
  waitForSecondaryReview,
} = require('./lib/babysit_secondary_wait');

const EXIT_ERROR = 1;
const EXIT_COPILOT_UNAVAILABLE = 3;
const THREAD_PAGE_CAP = 20;

const REVIEW_THREADS_QUERY = `
query($owner: String!, $repo: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          isResolved
          comments(first: 10) {
            nodes {
              author { login }
              body
              path
              line
              url
            }
          }
        }
      }
    }
  }
}`;

function usage() {
  console.error(`Usage:
  node scripts/babysit_pr_reviews.js collect --pr <url|owner/repo#n|n>
  node scripts/babysit_pr_reviews.js wait --pr <url|owner/repo#n|n> [--timeout-min 15] [--fallback-timeout-min 25] [--interval-sec 30]
  node scripts/babysit_pr_reviews.js gate --pr <url|owner/repo#n|n> [--timeout-min 15] [--fallback-timeout-min 25] [--interval-sec 30]

Outputs JSON with Copilot, Codex and legacy Cursor-review status and unresolved review threads (Copilot, Cursor, human).
  collect  one snapshot; exit 0 on success.
  wait     poll until no automated review is in progress; exit 0, or 3 when one is still pending at the timeout.
  gate     wait, then wait again while the secondary (Codex) review is in progress (up to reviewTimeoutMin; a
           request this run dispatched must start within startTimeoutMin); exit 0 when mergeReady and secondary satisfied; 2 when unresolved threads remain;
           3 when an automated review is still pending at the timeout and nothing is unresolved;
           4 when secondary review does not cover head; 5 when secondary blocked; 6 Copilot quiescence (merge blocked);
           7 when primary review lifecycle missing or configuration-blocked on an eligible agent PR.
Fetch or GraphQL failures exit 1 — never read them as "no threads".`);
  process.exit(EXIT_ERROR);
}

function ghJson(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`gh ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout || 'null');
}

function ghPaginated(path) {
  return (ghJson(['api', '--paginate', '--slurp', path]) || []).flat();
}

function resolvePr(flags) {
  const { owner, repo } = resolveRepository();
  return parsePrRef(flags.pr, owner, repo);
}

/** GraphQL reviewThreads, all pages; fails closed past the cap. */
function fetchReviewThreadsGraphql({ owner, repo, number }) {
  const nodes = [];
  let after = null;
  for (let page = 0; page < THREAD_PAGE_CAP; page += 1) {
    const args = ['api', 'graphql', '-f', `query=${REVIEW_THREADS_QUERY}`, '-f', `owner=${owner}`, '-f', `repo=${repo}`, '-F', `number=${number}`];
    if (after) args.push('-f', `after=${after}`);
    const { nodes: pageNodes, nextCursor } = readReviewThreadPage(ghJson(args), number);
    nodes.push(...pageNodes);
    if (!nextCursor) return nodes;
    after = nextCursor;
  }
  throw new Error(`PR #${number} has more than ${THREAD_PAGE_CAP * 100} review threads; inspect the GitHub UI`);
}

/**
 * Same threads from REST: the CCR review-thread route (resolved state, comment ids) joined to the REST
 * review comments. Used only where GraphQL is refused (Claude Code cloud sessions).
 */
function fetchReviewThreadsCcr({ owner, repo, number }) {
  const slug = `${owner}/${repo}`;
  const threads = ghJson(['api', `repos/${slug}/pulls/${number}/ccr/review_threads`]);
  const comments = ghPaginated(`repos/${slug}/pulls/${number}/comments`);
  return readReviewThreadPage(buildReviewThreadsResponse({ threads, comments }), number).nodes;
}

/**
 * Unresolved-thread source. GraphQL is tried first, everywhere. Only the CCR refusal switches to the
 * CCR route; any other failure is an error, so a failed read is never taken as "no threads".
 */
function fetchReviewThreads(pr) {
  try {
    return fetchReviewThreadsGraphql(pr);
  } catch (error) {
    if (!isCcrGraphqlRefusal(error.message)) throw error;
    return fetchReviewThreadsCcr(pr);
  }
}

/** REST for every read; GraphQL only for review-thread resolution, with the CCR route where it is refused. */
function fetchReviewSnapshot(pr, { timedOut = false } = {}) {
  const { owner, repo, number } = pr;
  const repoSlug = `${owner}/${repo}`;
  const pull = ghJson(['api', `repos/${repoSlug}/pulls/${number}`]);
  const reviews = ghPaginated(`repos/${repoSlug}/pulls/${number}/reviews`);
  const reviewComments = ghPaginated(`repos/${repoSlug}/pulls/${number}/comments`);
  const issueComments = ghPaginated(`repos/${repoSlug}/issues/${number}/comments`);
  const cursor = assessCursorReviewStatus({ issueComments, reviews, reviewComments });
  const report = buildReviewCollectReport({
    prNumber: number,
    pull,
    reviews,
    reviewComments,
    issueComments,
    threads: normalizeReviewThreads(fetchReviewThreads(pr), { cursorLogin: cursor.reviewerLogin }),
    timedOut,
  });
  const secondaryDecision = evaluateSecondaryGate({
    pull,
    reviews,
    issueComments,
  });
  report.secondary = secondaryDecision.secondary;
  report.secondaryGate = {
    pass: secondaryDecision.pass,
    exitCode: secondaryDecision.exitCode,
  };
  const actuatorLifecycle = assessSecondaryActuatorLifecycle({
    pull,
    issueComments,
    reviews,
  });
  report.secondaryActuator = actuatorLifecycle;
  report.secondaryActuatorBlocksRecovery =
    actuatorLifecycle.required
    && !actuatorLifecycle.mergeAllowed
    && actuatorLifecycle.recoveryRecommended;
  return report;
}

/**
 * Dispatches the secondary-review request when it is due. `dispatched` is true when this run has dispatched it,
 * now or on an earlier poll, so the gate knows to wait for the request to start.
 * @returns {{ report: object, dispatched: boolean }}
 */
function maybeRecoverSecondaryActuator(report, pr, { dispatched }) {
  const key = `secondary:${pr.number}`;
  const notDispatched = { report, dispatched: false };
  if (dispatched.has(key)) return { report, dispatched: true };
  if (primaryReviewHold(report)) return notDispatched;
  if (!report.secondaryActuatorBlocksRecovery) return notDispatched;
  const phase = report.secondaryActuator?.phase;
  if (
    phase !== SECONDARY_PHASE.MISSING
    && phase !== SECONDARY_PHASE.STALE
    && phase !== SECONDARY_PHASE.CONFIG_BLOCKED
    && phase !== SECONDARY_PHASE.PROVIDER_UNAVAILABLE
  ) {
    return notDispatched;
  }
  if (report.secondary.reason === 'review_round_budget_exhausted') return notDispatched;
  if (report.secondaryGate?.exitCode !== 4 && report.secondaryGate?.exitCode !== 5) return notDispatched;
  try {
    // REST only: `gh pr view` is GraphQL, which Claude Code sessions refuse, and a refusal here silently skipped the dispatch.
    const api = (apiPath) => ghJson(['api', apiPath]);
    const repoPath = `${pr.owner}/${pr.repo}`;
    const pull = api(`repos/${repoPath}/pulls/${pr.number}`);
    const sha = pull.head.sha;
    const checkRuns = collectPages(api, `repos/${repoPath}/commits/${sha}/check-runs`, 'check_runs');
    const statusPayload = api(`repos/${repoPath}/commits/${sha}/status`);
    const snapshot = {
      headRefOid: sha,
      statusCheckRollup: mergeCommitStatusesIntoRollup(
        checkRollupFromRest({ checkRuns }),
        statusPayload.statuses,
      ),
    };
    if (!isSecondaryReviewHeadReady(snapshot, report.secondary.requestedSha)) return notDispatched;
  } catch (error) {
    console.error(`secondary review CI check failed: ${error.message}`);
    return notDispatched;
  }
  if (!dispatchSecondaryReviewRecovery(pr.number)) return notDispatched;
  dispatched.add(key);
  return { report, dispatched: true };
}

function parsePositiveInt(value, flagName) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${flagName} must be a positive number (got ${value})`);
  }
  return parsed;
}

function print(report) {
  console.log(JSON.stringify(report, null, 2));
}

function dispatchSecondaryReviewRecovery(prNumber) {
  let repo = process.env.GITHUB_REPOSITORY;
  if (!repo) {
    try {
      const { owner, repo: name } = resolveRepository();
      repo = `${owner}/${name}`;
    } catch {
      return false;
    }
  }
  try {
    execSync(
      `gh workflow run secondary-review-request.yml --repo ${repo} --ref main -f pr_number=${prNumber}`,
      { stdio: 'pipe', encoding: 'utf8' },
    );
    console.error(`dispatched secondary-review-request.yml for PR #${prNumber} (secondary recovery)`);
    return true;
  } catch (error) {
    console.error(`secondary recovery dispatch failed: ${error.stderr || error.message}`);
    return false;
  }
}

function dispatchPrimaryReviewRecovery(prNumber) {
  let repo = process.env.GITHUB_REPOSITORY;
  if (!repo) {
    try {
      const { owner, repo: name } = resolveRepository();
      repo = `${owner}/${name}`;
    } catch {
      return false;
    }
  }
  try {
    execSync(
      `gh workflow run pr-review-request.yml --repo ${repo} --ref main -f pr_number=${prNumber}`,
      { stdio: 'pipe', encoding: 'utf8' },
    );
    console.error(`dispatched pr-review-request.yml for PR #${prNumber} (primary lifecycle recovery)`);
    return true;
  } catch (error) {
    console.error(`primary lifecycle recovery dispatch failed: ${error.stderr || error.message}`);
    return false;
  }
}

function maybeRecoverPrimaryLifecycle(report, pr, { dispatched }) {
  if (dispatched.has(pr.number)) return report;
  const lifecycle = report.primaryLifecycle || {};
  if (!lifecycle.recoveryRecommended) return report;
  if (lifecycle.phase !== 'missing' && lifecycle.phase !== 'config_blocked') return report;
  if (dispatchPrimaryReviewRecovery(pr.number)) dispatched.add(pr.number);
  return report;
}

/**
 * Polls until no automated review is in progress; returns the last report (timedOut when the deadline passed).
 * While the owner's Copilot request is still open the deadline stretches to --fallback-timeout-min (runner wait + Copilot review).
 */
async function waitForReviews(flags, { recoveryDispatched = new Set(), recoverSecondary = false } = {}) {
  const timeoutMin = parsePositiveInt(flags['timeout-min'] || 15, '--timeout-min');
  const fallbackTimeoutMin = parsePositiveInt(flags['fallback-timeout-min'] || 25, '--fallback-timeout-min');
  const intervalSec = parsePositiveInt(flags['interval-sec'] || 30, '--interval-sec');
  const startedAt = Date.now();
  const pr = resolvePr(flags);

  while (true) {
    let report = fetchReviewSnapshot(pr);
    report = maybeRecoverPrimaryLifecycle(report, pr, { dispatched: recoveryDispatched });
    if (recoverSecondary && report.readyForTriage) {
      report = maybeRecoverSecondaryActuator(report, pr, { dispatched: recoveryDispatched }).report;
    }
    if (report.readyForTriage) return report;
    const limitMin = report.reviewers.cursor.state === 'pending' ? Math.max(timeoutMin, fallbackTimeoutMin) : timeoutMin;
    if (Date.now() >= startedAt + limitMin * 60 * 1000) {
      report = fetchReviewSnapshot(pr, { timedOut: true });
      report = maybeRecoverPrimaryLifecycle(report, pr, { dispatched: recoveryDispatched });
      return recoverSecondary
        ? maybeRecoverSecondaryActuator(report, pr, { dispatched: recoveryDispatched }).report
        : report;
    }
    await sleepMs(intervalSec * 1000);
  }
}

/**
 * Gate only, after the primary review is ready. Waits while the secondary (Codex) review is in progress, or while a
 * request this run dispatched has not started yet. Any other state returns at once (SECONDARY-CODE-REVIEW-R-011).
 */
/**
 * Identity of the latest Copilot review request (timeline event time), or null when none. An expired primary
 * timeout belongs to this request only: a fresh request has a new identity and must be waited on.
 */
function copilotRequestIdentity(pr) {
  const timeline = ghPaginated(`repos/${pr.owner}/${pr.repo}/issues/${pr.number}/timeline`);
  let latest = null;
  for (const event of timeline) {
    if (event?.event !== 'review_requested' || !isCopilotLogin(event.requested_reviewer?.login)) continue;
    if (latest === null || String(event.created_at) > latest) latest = String(event.created_at);
  }
  return latest;
}

async function waitForSecondaryGate(flags, pr, report, { dispatched }) {
  const intervalMs = parsePositiveInt(flags['interval-sec'] || 30, '--interval-sec') * 1000;
  const expiredRequest = report.timedOut === true ? copilotRequestIdentity(pr) : null;
  return waitForSecondaryReview({
    initialReport: report,
    dispatchedThisRun: dispatched.has(`secondary:${pr.number}`),
    // Keep the expired timeout only while it still belongs to the same Copilot request.
    fetchReport: () => {
      const stillExpired = report.timedOut === true
        && expiredRequest !== null
        && copilotRequestIdentity(pr) === expiredRequest;
      return fetchReviewSnapshot(pr, { timedOut: stillExpired });
    },
    sleep: (ms) => sleepMs(ms),
    intervalMs,
    startTimeoutMs: CONFIG.startTimeoutMin * 60 * 1000,
    reviewTimeoutMs: CONFIG.reviewTimeoutMin * 60 * 1000,
  });
}

async function run(cmd, flags) {
  switch (cmd) {
    case 'collect': {
      print(fetchReviewSnapshot(resolvePr(flags)));
      return 0;
    }
    case 'wait': {
      const report = await waitForReviews(flags);
      print(report);
      return resolveBabysitWaitExit(report);
    }
    case 'gate': {
      const pr = resolvePr(flags);
      const recoveryDispatched = new Set();
      const primary = await waitForReviews(flags, { recoverSecondary: true, recoveryDispatched });
      const { report, stopReason, polls } = await waitForSecondaryGate(flags, pr, primary, {
        dispatched: recoveryDispatched,
      });
      report.secondaryWait = {
        dispatched: recoveryDispatched.has(`secondary:${pr.number}`),
        stopReason,
        polls,
      };
      print(report);
      return resolveGateExitAfterSecondaryWait(report, stopReason);
    }
    default:
      usage();
      return EXIT_ERROR;
  }
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);
  if (!flags.pr) usage();

  try {
    execSync('gh --version', { stdio: 'ignore' });
  } catch {
    console.error('babysit_pr_reviews: gh CLI is required');
    process.exit(EXIT_ERROR);
  }

  run(cmd, flags)
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(error.message);
      process.exit(EXIT_ERROR);
    });
}

main();

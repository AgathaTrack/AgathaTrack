'use strict';

/**
 * Gate-side wait for the secondary (Codex) review, after the primary review is ready.
 *
 * `nextSecondaryWaitStep` is the pure keep-waiting decision. `waitForSecondaryReview` drives it with an
 * injected fetch, sleep and clock, so tests run without real waiting. `wait` and `collect` never use this.
 * SSOT: docs/agent-efficiency/features/secondary-code-review.md (SECONDARY-CODE-REVIEW-R-011).
 */

const { SECONDARY_PHASE } = require('./secondary_review_request_lib');
const { resolveBabysitGateExit, EXIT_SECONDARY_PENDING } = require('./babysit_pr_reviews_gate');

const EXIT_SECONDARY_BLOCKED = 5;

const STEP = Object.freeze({ WAIT: 'wait', SETTLE: 'settle', STOP: 'stop' });

/**
 * Phases a request dispatched in this run can still show before the workflow writes its in-progress marker.
 * Only these are waited on for the start window; any other phase with no request in flight returns at once.
 */
const START_PHASES = Object.freeze([
  SECONDARY_PHASE.MISSING,
  SECONDARY_PHASE.STALE,
  SECONDARY_PHASE.PROVIDER_UNAVAILABLE,
]);

const BLOCKED_PHASES = Object.freeze([SECONDARY_PHASE.BLOCKED, SECONDARY_PHASE.CONFIG_BLOCKED]);

function lower(value) {
  return String(value || '').toLowerCase();
}

function step(action, reason, state) {
  return { action, reason, state };
}

/**
 * One keep-waiting decision. `state` carries across polls: `{ seenInProgress, settled }`.
 *
 * - `stop` returns the report as it is; the caller maps it to an exit with `resolveBabysitGateExit`.
 * - `wait` polls again after one interval.
 * - `settle` polls once more after one interval, then stops whatever that snapshot says, so inline threads
 *   that land just after the review completes are seen before exit 0.
 *
 * @param {{ seenInProgress?: boolean, settled?: boolean }} state
 * @param {object} input
 * @param {object} input.report              snapshot from fetchReviewSnapshot (with secondaryActuator and secondaryGate)
 * @param {string} input.headSha             head SHA when the wait began
 * @param {boolean} input.dispatchedThisRun  this run dispatched the secondary request
 * @param {number} input.elapsedMs           time since the wait began
 * @param {number} input.startTimeoutMs      window for a dispatched request to show in_progress
 * @param {number} input.reviewTimeoutMs     total window while the review is in progress
 * @returns {{ action: 'wait'|'settle'|'stop', reason: string, state: object }}
 */
function nextSecondaryWaitStep(state, input) {
  const { report, headSha, dispatchedThisRun, elapsedMs, startTimeoutMs, reviewTimeoutMs } = input;
  const current = { seenInProgress: false, settled: false, waited: false, ...state };

  if ((report.summary?.unresolvedCount || 0) > 0) return step(STEP.STOP, 'unresolved_threads', current);
  if (headSha && lower(report.secondary?.requestedSha) !== lower(headSha)) {
    return step(STEP.STOP, 'head_moved', current);
  }
  if (!report.readyForTriage) return step(STEP.STOP, 'primary_pending', current);
  if (report.primaryLifecycleBlocksMerge || report.copilotQuiescence?.active) {
    return step(STEP.STOP, 'primary_not_clean', current);
  }
  // Checked after the safety checks above, so the settle poll is held to the same bar as every other poll.
  if (current.settled) return step(STEP.STOP, 'settled', current);
  const actuator = report.secondaryActuator;
  if (!actuator?.required) return step(STEP.STOP, 'not_required', current);
  if (report.secondaryGate?.exitCode === EXIT_SECONDARY_BLOCKED) return step(STEP.STOP, 'blocked', current);

  const phase = actuator.phase;
  if (BLOCKED_PHASES.includes(phase)) return step(STEP.STOP, 'blocked', current);

  if (phase === SECONDARY_PHASE.COMPLETE) {
    // Complete on entry (nothing waited on) returns at once. Complete after any wait, including a dispatched
    // request that finished between polls without an in_progress snapshot, is settled first.
    if (!current.seenInProgress && !current.waited) return step(STEP.STOP, 'already_complete', current);
    return step(STEP.SETTLE, 'completed_after_wait', { ...current, settled: true });
  }

  if (phase === SECONDARY_PHASE.IN_PROGRESS) {
    const seen = { ...current, seenInProgress: true };
    if (elapsedMs >= reviewTimeoutMs) return step(STEP.STOP, 'review_timeout', seen);
    return step(STEP.WAIT, 'in_progress', { ...seen, waited: true });
  }

  if (current.seenInProgress) return step(STEP.STOP, 'phase_changed', current);

  if (dispatchedThisRun && START_PHASES.includes(phase)) {
    if (elapsedMs >= startTimeoutMs) return step(STEP.STOP, 'start_timeout', current);
    return step(STEP.WAIT, 'awaiting_start', { ...current, waited: true });
  }

  return step(STEP.STOP, 'not_pending', current);
}

/**
 * Polls until the decision stops. Any fetch error rejects, so a failed read never reads as a clean result.
 *
 * @param {object} options
 * @param {object} options.initialReport     the primary-ready snapshot the wait starts from
 * @param {boolean} options.dispatchedThisRun
 * @param {() => Promise<object>} options.fetchReport
 * @param {(ms: number) => Promise<void>} options.sleep
 * @param {() => number} [options.now]
 * @param {number} options.intervalMs
 * @param {number} options.startTimeoutMs
 * @param {number} options.reviewTimeoutMs
 * @returns {Promise<{ report: object, stopReason: string, polls: number }>}
 */
async function waitForSecondaryReview({
  initialReport,
  dispatchedThisRun,
  fetchReport,
  sleep,
  now = Date.now,
  intervalMs,
  startTimeoutMs,
  reviewTimeoutMs,
}) {
  const startedAt = now();
  const headSha = lower(initialReport.secondary?.requestedSha);
  // Two windows plus one settle poll, with slack: a safety net only, the decision stops first.
  const maxPolls = Math.ceil(reviewTimeoutMs / intervalMs) + 2;
  let report = initialReport;
  let state = { seenInProgress: false, settled: false };
  let polls = 0;

  for (;;) {
    const next = nextSecondaryWaitStep(state, {
      report,
      headSha,
      dispatchedThisRun,
      elapsedMs: now() - startedAt,
      startTimeoutMs,
      reviewTimeoutMs,
    });
    state = next.state;
    if (next.action === STEP.STOP) return { report, stopReason: next.reason, polls };
    if (polls >= maxPolls) return { report, stopReason: 'poll_cap', polls };
    polls += 1;
    await sleep(intervalMs);
    report = await fetchReport();
  }
}

/**
 * Gate exit after the secondary wait. Same precedence as `resolveBabysitGateExit`. A head that moved during the
 * wait never exits 0: the report is for a different head than the one the wait started on.
 * @returns {number}
 */
function resolveGateExitAfterSecondaryWait(report, stopReason) {
  const code = resolveBabysitGateExit(report);
  if (code === 0 && stopReason === 'head_moved') return EXIT_SECONDARY_PENDING;
  // A primary review that became pending during the wait falls through to the Copilot-unavailable exit 3, which
  // the merge path reads as merge-permitting. It is a continuation instead.
  if (code === 3 && stopReason === 'primary_pending' && !report.copilotUnavailable && !report.cursorUnavailable) {
    return EXIT_SECONDARY_PENDING;
  }
  return code;
}

module.exports = {
  START_PHASES,
  BLOCKED_PHASES,
  STEP,
  nextSecondaryWaitStep,
  waitForSecondaryReview,
  resolveGateExitAfterSecondaryWait,
};

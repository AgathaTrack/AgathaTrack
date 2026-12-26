'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SECONDARY_PHASE: P } = require('./secondary_review_request_lib');
const {
  nextSecondaryWaitStep,
  waitForSecondaryReview,
  resolveGateExitAfterSecondaryWait,
  STEP,
} = require('./babysit_secondary_wait');

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const INTERVAL_MS = 30 * 1000;
const START_MS = 3 * 60 * 1000;
const REVIEW_MS = 15 * 60 * 1000;

const EXIT_OK = 0;
const EXIT_UNRESOLVED = 2;
const EXIT_SECONDARY_PENDING = 4;
const EXIT_SECONDARY_BLOCKED = 5;

/** A gate snapshot shaped like fetchReviewSnapshot output, with the secondary gate derived from the phase. */
function snapshot({
  phase = P.COMPLETE,
  required = true,
  unresolved = 0,
  sha = HEAD,
  ready = true,
  primaryLifecycleBlocksMerge = false,
  quiescence = false,
} = {}) {
  let gate = { pass: true, exitCode: null };
  if (required && (phase === P.BLOCKED || phase === P.CONFIG_BLOCKED)) {
    gate = { pass: false, exitCode: EXIT_SECONDARY_BLOCKED };
  }
  else if (required && phase !== P.COMPLETE) gate = { pass: false, exitCode: EXIT_SECONDARY_PENDING };
  return {
    summary: { unresolvedCount: unresolved },
    readyForTriage: ready,
    mergeReady: ready && unresolved === 0 && gate.pass && !quiescence && !primaryLifecycleBlocksMerge,
    primaryLifecycleBlocksMerge,
    copilotQuiescence: { active: quiescence },
    copilotUnavailable: false,
    cursorUnavailable: false,
    secondary: { requestedSha: sha },
    secondaryActuator: { required, phase: required ? phase : P.NOT_REQUIRED },
    secondaryGate: gate,
  };
}

/**
 * Fake clock and sleep. `snapshots` are returned in order by fetchReport; the last one repeats.
 * Nothing actually waits: sleep only advances the fake clock.
 */
function harness(snapshots) {
  let clock = 0;
  let next = 0;
  const sleeps = [];
  return {
    sleeps,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    fetchReport: async () => {
      const index = Math.min(next, snapshots.length - 1);
      next += 1;
      return snapshots[index];
    },
  };
}

async function runWait(initial, snapshots, { dispatchedThisRun = false } = {}) {
  const h = harness(snapshots);
  const outcome = await waitForSecondaryReview({
    initialReport: initial,
    dispatchedThisRun,
    fetchReport: h.fetchReport,
    sleep: h.sleep,
    now: h.now,
    intervalMs: INTERVAL_MS,
    startTimeoutMs: START_MS,
    reviewTimeoutMs: REVIEW_MS,
  });
  return { ...outcome, exit: resolveGateExitAfterSecondaryWait(outcome.report, outcome.stopReason), sleeps: h.sleeps };
}

test('in_progress then a clean completion: exit 0, one settle poll', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [
      snapshot({ phase: P.IN_PROGRESS }),
      snapshot({ phase: P.COMPLETE }),
      snapshot({ phase: P.COMPLETE }),
    ],
  );
  assert.equal(result.exit, EXIT_OK);
  assert.equal(result.stopReason, 'settled');
  assert.equal(result.sleeps.length, 3, 'two waits for in_progress, then one settle interval');
});

test('in_progress then findings from the review: exit 2', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS }), snapshot({ phase: P.COMPLETE, unresolved: 1 })],
  );
  assert.equal(result.exit, EXIT_UNRESOLVED);
  assert.equal(result.stopReason, 'unresolved_threads');
});

test('threads appearing only in the extra settle snapshot: exit 2, not 0', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [
      snapshot({ phase: P.COMPLETE }),
      snapshot({ phase: P.COMPLETE, unresolved: 2 }),
    ],
  );
  assert.equal(result.exit, EXIT_UNRESOLVED);
  assert.equal(result.stopReason, 'unresolved_threads', 'the settle poll is held to the same checks');
  assert.equal(result.sleeps.length, 2, 'the completion poll and one settle interval');
});

test('in_progress until the review timeout: exit 4', async () => {
  const result = await runWait(snapshot({ phase: P.IN_PROGRESS }), [snapshot({ phase: P.IN_PROGRESS })]);
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
  assert.equal(result.stopReason, 'review_timeout');
  assert.equal(result.sleeps.length, REVIEW_MS / INTERVAL_MS);
});

test('dispatched this run but never starts: exit 4 at the start timeout', async () => {
  const result = await runWait(
    snapshot({ phase: P.MISSING }),
    [snapshot({ phase: P.MISSING })],
    { dispatchedThisRun: true },
  );
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
  assert.equal(result.stopReason, 'start_timeout');
  assert.equal(result.sleeps.length, START_MS / INTERVAL_MS);
});

test('dispatched this run, starts, then completes clean: exit 0', async () => {
  const result = await runWait(
    snapshot({ phase: P.MISSING }),
    [
      snapshot({ phase: P.MISSING }),
      snapshot({ phase: P.IN_PROGRESS }),
      snapshot({ phase: P.COMPLETE }),
      snapshot({ phase: P.COMPLETE }),
    ],
    { dispatchedThisRun: true },
  );
  assert.equal(result.exit, EXIT_OK);
  assert.equal(result.stopReason, 'settled');
});

test('dispatched request completes between polls without an in_progress snapshot: settled, exit 0', async () => {
  const result = await runWait(
    snapshot({ phase: P.MISSING }),
    [snapshot({ phase: P.COMPLETE }), snapshot({ phase: P.COMPLETE })],
    { dispatchedThisRun: true },
  );
  assert.equal(result.stopReason, 'settled');
  assert.equal(result.exit, EXIT_OK);
  assert.equal(result.sleeps.length, 2, 'one wait for the request to start, then one settle poll');
});

test('CI not green so nothing dispatched: exit 4 with no wait', async () => {
  const result = await runWait(snapshot({ phase: P.MISSING }), [snapshot({ phase: P.MISSING })]);
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
  assert.equal(result.stopReason, 'not_pending');
  assert.equal(result.sleeps.length, 0);
});

test('blocked phase while waiting: exit 5 at once', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS }), snapshot({ phase: P.BLOCKED })],
  );
  assert.equal(result.exit, EXIT_SECONDARY_BLOCKED);
  assert.equal(result.stopReason, 'blocked');
  assert.equal(result.sleeps.length, 2, 'one wait while in_progress, then stops on the blocked snapshot');
});

test('blocked on the first snapshot: exit 5 with no wait', async () => {
  const result = await runWait(snapshot({ phase: P.CONFIG_BLOCKED }), [snapshot({ phase: P.CONFIG_BLOCKED })]);
  assert.equal(result.exit, EXIT_SECONDARY_BLOCKED);
  assert.equal(result.sleeps.length, 0);
});

test('head moves while waiting: never exit 0', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS }), snapshot({ phase: P.COMPLETE, sha: OTHER })],
  );
  assert.equal(result.stopReason, 'head_moved');
  assert.notEqual(result.exit, EXIT_OK);
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
  assert.equal(result.sleeps.length, 2, 'one wait while in_progress, then stops on the first snapshot for the new head');
});

test('head moves while waiting, with unresolved threads on the new head: still exit 2', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS }), snapshot({ phase: P.COMPLETE, sha: OTHER, unresolved: 1 })],
  );
  assert.equal(result.exit, EXIT_UNRESOLVED);
});

test('secondary not required: same exit as today and no wait', async () => {
  const initial = snapshot({ required: false });
  const result = await runWait(initial, [snapshot({ required: false })]);
  assert.equal(result.stopReason, 'not_required');
  assert.equal(result.sleeps.length, 0);
  assert.equal(result.exit, EXIT_OK);
  assert.equal(result.report, initial);
});

test('complete before any in_progress: returned at once, no settle poll', async () => {
  const result = await runWait(snapshot({ phase: P.COMPLETE }), [snapshot({ phase: P.COMPLETE })]);
  assert.equal(result.stopReason, 'already_complete');
  assert.equal(result.sleeps.length, 0);
  assert.equal(result.exit, EXIT_OK);
});

test('in_progress then gone from the snapshot (not in flight): stops, exit 4', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS }), snapshot({ phase: P.MISSING })],
  );
  assert.equal(result.stopReason, 'phase_changed');
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
});

test('primary review pending again during the wait: stops, never 0 or 3', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS }), snapshot({ phase: P.IN_PROGRESS, ready: false })],
  );
  assert.equal(result.stopReason, 'primary_pending');
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
});

test('primary goes pending after Codex completes: exit 4, never the merge-permitting 3', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.COMPLETE, ready: false })],
  );
  assert.equal(result.stopReason, 'primary_pending');
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
});

test('head moves on the settle snapshot: never 0', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.COMPLETE }), snapshot({ phase: P.COMPLETE, sha: OTHER })],
  );
  assert.equal(result.stopReason, 'head_moved');
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
  assert.equal(result.sleeps.length, 2);
});

test('Copilot quiescence after the review completes: stops at once, exit 6', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.COMPLETE, quiescence: true })],
  );
  assert.equal(result.stopReason, 'primary_not_clean');
  assert.equal(result.exit, 6);
  assert.equal(result.sleeps.length, 1);
});

test('Copilot quiescence while the secondary is pending: exit 4 as before (precedence unchanged)', async () => {
  const result = await runWait(
    snapshot({ phase: P.IN_PROGRESS }),
    [snapshot({ phase: P.IN_PROGRESS, quiescence: true })],
  );
  assert.equal(result.stopReason, 'primary_not_clean');
  assert.equal(result.exit, EXIT_SECONDARY_PENDING);
});

test('a read error rejects: it never reads as a clean result', async () => {
  let clock = 0;
  await assert.rejects(
    waitForSecondaryReview({
      initialReport: snapshot({ phase: P.IN_PROGRESS }),
      dispatchedThisRun: false,
      fetchReport: async () => {
        throw new Error('gh api failed');
      },
      sleep: async (ms) => {
        clock += ms;
      },
      now: () => clock,
      intervalMs: INTERVAL_MS,
      startTimeoutMs: START_MS,
      reviewTimeoutMs: REVIEW_MS,
    }),
    /gh api failed/,
  );
});

test('nextSecondaryWaitStep is pure: it does not change the state it is given', () => {
  const state = { seenInProgress: false, settled: false };
  const next = nextSecondaryWaitStep(state, {
    report: snapshot({ phase: P.IN_PROGRESS }),
    headSha: HEAD,
    dispatchedThisRun: false,
    elapsedMs: 0,
    startTimeoutMs: START_MS,
    reviewTimeoutMs: REVIEW_MS,
  });
  assert.equal(next.action, STEP.WAIT);
  assert.deepEqual(state, { seenInProgress: false, settled: false });
  assert.equal(next.state.seenInProgress, true);
});

test('nextSecondaryWaitStep: a request started in this run waits through the start window only', () => {
  const input = {
    report: snapshot({ phase: P.PROVIDER_UNAVAILABLE }),
    headSha: HEAD,
    dispatchedThisRun: true,
    startTimeoutMs: START_MS,
    reviewTimeoutMs: REVIEW_MS,
  };
  assert.equal(nextSecondaryWaitStep({}, { ...input, elapsedMs: START_MS - 1 }).action, STEP.WAIT);
  assert.equal(nextSecondaryWaitStep({}, { ...input, elapsedMs: START_MS }).reason, 'start_timeout');
});

test('resolveGateExitAfterSecondaryWait keeps the 3 / 0 precedence when nothing was waited on', () => {
  const copilotUnavailable = { ...snapshot({ phase: P.COMPLETE }), copilotUnavailable: true, mergeReady: false };
  assert.equal(resolveGateExitAfterSecondaryWait(copilotUnavailable, 'already_complete'), 3);
  assert.equal(resolveGateExitAfterSecondaryWait(snapshot({ phase: P.COMPLETE }), 'settled'), EXIT_OK);
});

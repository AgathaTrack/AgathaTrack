'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { decideWake, runIdFromAgent, watch } = require('./pipeline_babysit_wait');

const pending = { ci: { state: 'pending', failing: [] }, review: { threads: [] } };
const ready = { ci: { state: 'green', failing: [] }, review: { mergeReady: true, secondaryGate: { pass: true } } };
const red = { ci: { state: 'red', failing: ['unit test'] }, review: { threads: [] } };
const hasReview = { ci: pending.ci, review: { readyForTriage: true, threads: [{ url: 'https://github.com/thread' }] } };

function fixture(observations, overrides = {}) {
  let index = 0;
  let time = 0;
  const calls = [];
  const deps = {
    head: 'a'.repeat(40),
    getTarget: async () => 'bc-123',
    getRun: async () => ({ id: 'run-1', status: 'FINISHED' }),
    getObservation: async () => observations[index++] ?? null,
    reserve: async (key) => { calls.push(['reserve', key]); return 99; },
    deliver: async (worker, reason, receipt) => { calls.push(['deliver', worker, reason, receipt]); },
    now: () => time,
    pause: async (ms) => { time += ms; },
    ...overrides,
  };
  return { calls, deps };
}

test('pending state and review quiescence make no Cursor wake', async () => {
  const { calls, deps } = fixture([pending, pending, pending]);
  assert.equal(await watch(deps), 'head-moved-or-closed');
  assert.deepEqual(calls, []);
  assert.equal(decideWake({ state: 'green' }, { mergeReady: true, secondaryGate: { pass: false } }), null);
  assert.equal(decideWake(pending.ci, { readyForTriage: false, threads: hasReview.review.threads }), null);
});

test('each stable actionable event reserves and delivers one wake', async () => {
  for (const [observation, reason] of [[red, 'ci'], [hasReview, 'review'], [ready, 'ready']]) {
    const { calls, deps } = fixture([pending, observation, observation]);
    assert.equal(await watch(deps), reason);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], ['deliver', 'bc-123', reason, 99]);
  }
});

test('head change, lost worker, and prior receipt do not wake', async () => {
  let reads = 0;
  const cases = [
    fixture([red]),
    fixture([red], { getTarget: async () => (++reads === 1 ? 'bc-123' : 'bc-different') }),
    fixture([red, red], { reserve: async () => null }),
  ];
  for (const { calls, deps } of cases) {
    await watch(deps);
    assert.deepEqual(calls, []);
  }
});

test('only the registered worker turn can be resumed once it finishes', async () => {
  let reads = 0;
  const { calls, deps } = fixture([red, red], {
    getRun: async () => ({ id: ++reads === 1 ? 'run-1' : 'run-2', status: 'FINISHED' }),
  });
  assert.equal(await watch(deps), 'different-worker-run');
  assert.deepEqual(calls, []);

  let attempts = 0;
  const busy = fixture([red, red, red], {
    getRun: async () => ({ id: 'run-1', status: ++attempts < 3 ? 'RUNNING' : 'FINISHED' }),
  });
  assert.equal(await watch(busy.deps), 'ci');
  assert.equal(busy.calls.length, 2);
});

test('run ID is read from the nested run shape or the latest run field', () => {
  assert.equal(runIdFromAgent({ run: { id: 'run-abc-1' }, latestRunId: 'run-abc-0' }), 'run-abc-1');
  assert.equal(runIdFromAgent({ latestRunId: 'run-abc-2' }), 'run-abc-2');
  assert.equal(runIdFromAgent({ latestRunId: 'not-a-run' }), null);
  assert.equal(runIdFromAgent({}), null);
});

test('ambiguous delivery fails without retrying its reservation', async () => {
  const { calls, deps } = fixture([red, red], {
    deliver: async () => { throw new Error('connection lost'); },
  });
  await assert.rejects(watch(deps), /connection lost/);
  assert.equal(calls.length, 1);
});

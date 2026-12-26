'use strict';

// PIPE-V2-D-REV6-001, -002: a red without an edit closes its round, and a launch that failed does not
// use the round's attempts. Replays the stall of issue 3137 from real comment formats.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { buildReviewRequest } = require('./issue_pipeline_v2_review');
const { planRounds } = require('./issue_pipeline_v2_round_plan');
const { decideRound } = require('./issue_pipeline_v2_rounds');
const {
  buildLaunchPendingV2,
  buildLaunchConfirmedV2,
  buildLaunchFailedV2,
} = require('./issue_pipeline_v2_doorbell_launch');

const config = loadConfig();
const ENGINE = config.engine.logins;
const MIN = 60 * 1000;
const T0 = Date.parse('2026-12-21T02:39:00Z');
const STAGE = 'In analysis';
const LOGIN = { 'claude-a': 'pawpet-claude', 'cursor-a': 'pawpet-bot' };

let nextId = 1;
const iso = (ms) => new Date(ms).toISOString();
const comment = (login, ms, body, updated = ms) => {
  const id = nextId++;
  return { id, node_id: `N${id}`, user: { login }, created_at: iso(ms), updated_at: iso(updated), body };
};
const request = (hash, assigned, ms, history = [], updated = ms) =>
  comment(ENGINE[0], ms, buildReviewRequest({ hash, assigned, history, config }), updated);
const failedLaunch = (agent, ms, nonce) => [
  comment(ENGINE[0], ms, buildLaunchPendingV2({ agent, stage: STAGE, nonce })),
  comment(ENGINE[0], ms + 1000, buildLaunchFailedV2({ agent, stage: STAGE, nonce, reason: 'timeout' })),
];
const startedLaunch = (agent, ms, nonce) => [
  comment(ENGINE[0], ms, buildLaunchPendingV2({ agent, stage: STAGE, nonce })),
  comment(ENGINE[0], ms + 1000, buildLaunchConfirmedV2({ runId: `run-${nonce}`, agent, stage: STAGE, nonce })),
];
const verdict = (agent, ms, nonce, hash, value) =>
  comment(LOGIN[agent], ms, `<!-- v2:verdict agent=${agent} nonce=${nonce} kind=review hash=${hash} value=${value} -->`);
// A reassigned request is an edited comment; it is trusted only when an engine login made the edit.
const editorsOf = (comments) => Object.fromEntries(comments.map((c) => [c.node_id, ENGINE[0]]));
const plan = (comments, now, over = {}) =>
  planRounds({ comments, config, engineLogins: ENGINE, editors: editorsOf(comments), edits: [], bodyHash: 'h0', issueNumber: 1, limits: config.limits, now, ...over });

test('issue 3137: R2 failed to launch, then a red without an edit: R3 starts at once on the same hash', () => {
  const comments = [
    request('h0', 'claude-a', T0, ['cursor-a'], T0 + 2 * MIN),
    ...failedLaunch('cursor-a', T0 + 1000, 'aa01'),
    ...startedLaunch('claude-a', T0 + 2 * MIN, 'aa02'),
    verdict('claude-a', T0 + 4 * MIN, 'aa02', 'h0', 'down'),
  ];
  const out = plan(comments, T0 + 5 * MIN);
  assert.deepEqual(out.derived[1].attempts.map((a) => a.result), ['launch-failed', 'red']);
  assert.deepEqual([out.plan.type, out.plan.round, out.plan.attempt, out.plan.hash], ['request-round', 'R3', 1, 'h0']);
  assert.equal(out.plan.agent, 'cursor-a', 'the brand that did not post the red answers it');
});

test('two rounds on one hash: each verdict stays with its own round, and a later up converges', () => {
  const comments = [
    request('h0', 'claude-a', T0),
    ...startedLaunch('claude-a', T0 + 1000, 'bb01'),
    verdict('claude-a', T0 + MIN, 'bb01', 'h0', 'down'),
    request('h0', 'cursor-a', T0 + 2 * MIN),
    ...startedLaunch('cursor-a', T0 + 2 * MIN + 1000, 'bb02'),
    verdict('cursor-a', T0 + 3 * MIN, 'bb02', 'h0', 'down'),
    request('h0', 'claude-a', T0 + 4 * MIN),
    ...startedLaunch('claude-a', T0 + 4 * MIN + 1000, 'bb03'),
    verdict('claude-a', T0 + 5 * MIN, 'bb03', 'h0', 'up'),
  ];
  const out = plan(comments, T0 + 6 * MIN);
  assert.deepEqual(out.derived.slice(1).map((r) => r.attempts[0].result), ['red', 'red', 'green']);
  assert.deepEqual([out.plan.type, out.plan.to], ['set-stage', 'Ready']);
});

test('a red counts even when its run is later reported as failed', () => {
  const comments = [request('h0', 'claude-a', T0), ...startedLaunch('claude-a', T0 + 1000, 'cc01'), verdict('claude-a', T0 + MIN, 'cc01', 'h0', 'down')];
  const { derived } = plan(comments, T0 + 2 * MIN);
  const out = decideRound({ bodyHash: 'h0', rounds: derived, now: T0 + 2 * MIN, config, holderFailed: true });
  assert.deepEqual([out.round, out.attempt], ['R3', 1]);
});

test('seven reds without an edit still end in no-convergence', () => {
  const round = (tier, type) => ({ tier, kind: 'review', hashIn: 'h0', attempts: [{ type, nonce: null, startedAt: T0, result: 'red', hashOut: null }] });
  const spec = { tier: 'a', kind: 'spec', hashIn: null, attempts: [{ type: 'cursor-a', nonce: null, startedAt: null, result: 'spec', hashOut: 'h0' }] };
  const rounds = [spec, round('a', 'claude-a'), round('a', 'cursor-a'), round('a', 'claude-a'), round('b', 'cursor-b'), round('b', 'claude-b'), round('b', 'claude-b')];
  assert.equal(decideRound({ bodyHash: 'h0', rounds, now: T0 + MIN, config }).round, 'C4');
  const out = decideRound({ bodyHash: 'h0', rounds: [...rounds, round('b', 'claude-b')], now: T0 + MIN, config });
  assert.deepEqual([out.type, out.reason], ['set-blocked', 'no-convergence']);
});

test('one failed launch and one silent run: the failed launch is retried, and only then is the round stalled', () => {
  const base = [
    request('h0', 'claude-a', T0, ['cursor-a'], T0 + 2 * MIN),
    ...failedLaunch('cursor-a', T0 + 1000, 'dd01'),
    ...startedLaunch('claude-a', T0 + 2 * MIN, 'dd02'),
  ];
  const retry = plan(base, T0 + 40 * MIN).plan;
  assert.deepEqual([retry.type, retry.round, retry.agent, retry.failureClass], ['request-round', 'R2', 'cursor-a', 'timeout']);
  const rerung = [
    request('h0', 'cursor-a', T0, ['claude-a'], T0 + 40 * MIN),
    ...base.slice(1),
    ...startedLaunch('cursor-a', T0 + 40 * MIN, 'dd03'),
  ];
  assert.equal(plan(rerung, T0 + 50 * MIN).plan.reason, 'analysis.round-waiting');
  const stalled = plan(rerung, T0 + 80 * MIN).plan;
  assert.deepEqual([stalled.type, stalled.reason, stalled.row], ['set-blocked', 'stalled', 'analysis.round-failed']);
});

test('launches that keep failing: next agent at once, then the launch backoff, then launch-failed; a release starts over', () => {
  const one = [request('h0', 'cursor-a', T0), ...failedLaunch('cursor-a', T0 + 1000, 'ee01')];
  const first = plan(one, T0 + MIN).plan;
  assert.deepEqual([first.type, first.agent, first.failureClass], ['request-round', 'claude-a', 'ring-failed'], 'the other agent, without waiting');

  const two = [request('h0', 'claude-a', T0, ['cursor-a'], T0 + MIN), ...one.slice(1), ...failedLaunch('claude-a', T0 + MIN, 'ee02')];
  // Two failures: the second entry of launchBackoffMin.
  const wait = config.limits.launchBackoffMin[1] * MIN;
  assert.equal(plan(two, T0 + 2 * MIN).plan.reason, 'analysis.launch-backoff');
  const again = plan(two, T0 + 2 * MIN + wait).plan;
  assert.deepEqual([again.type, again.agent], ['request-round', 'cursor-a'], 'the one that failed least recently');

  const four = [...two, ...failedLaunch('cursor-a', T0 + 40 * MIN, 'ee03'), ...failedLaunch('claude-a', T0 + 170 * MIN, 'ee04')];
  const held = plan(four, T0 + 171 * MIN).plan;
  assert.deepEqual([held.type, held.reason, held.row], ['set-blocked', 'launch-failed', 'analysis.launch-failed']);
  assert.equal(plan(four, T0 + 175 * MIN, { releasedAt: T0 + 174 * MIN }).plan.type, 'request-round');
});

test('In analysis: a retry whose launch is still pending is not read as failed again', () => {
  const comments = [
    request('h0', 'cursor-a', T0, ['claude-a'], T0 + 40 * MIN),
    ...failedLaunch('cursor-a', T0 + 1000, 'ff01'),
    ...startedLaunch('claude-a', T0 + 2 * MIN, 'ff02'),
    comment(ENGINE[0], T0 + 40 * MIN, buildLaunchPendingV2({ agent: 'cursor-a', stage: STAGE, nonce: 'ff03' })),
  ];
  assert.equal(plan(comments, T0 + 41 * MIN).plan.reason, 'analysis.round-waiting');
});
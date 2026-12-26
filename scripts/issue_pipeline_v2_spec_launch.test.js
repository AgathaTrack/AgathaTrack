'use strict';

// PIPE-V2-D-REV6-003: in To do, a doorbell launch that failed does not use the agent's attempt.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { buildSpecRequest, deriveSpecFacts } = require('./issue_pipeline_v2_comments');
const { decide } = require('./issue_pipeline_v2_decide');
const { sinceRelease } = require('./issue_pipeline_v2_holds');
const {
  buildLaunchPendingV2,
  buildLaunchConfirmedV2,
  buildLaunchFailedV2,
} = require('./issue_pipeline_v2_doorbell_launch');

const config = loadConfig();
const ENGINE = config.engine.logins;
const MIN = 60 * 1000;
const T0 = Date.parse('2026-12-21T02:32:00Z');
const STAGE = 'To do';

let nextId = 1;
const iso = (ms) => new Date(ms).toISOString();
const comment = (ms, body, updated = ms) => {
  const id = nextId++;
  return { id, node_id: `N${id}`, user: { login: ENGINE[0] }, created_at: iso(ms), updated_at: iso(updated), body };
};
const request = (assigned, ms, history = [], updated = ms) => comment(ms, buildSpecRequest({ assigned, history, config }), updated);
const pending = (agent, ms, nonce) => comment(ms, buildLaunchPendingV2({ agent, stage: STAGE, nonce }));
const failedLaunch = (agent, ms, nonce) => [
  pending(agent, ms, nonce),
  comment(ms + 1000, buildLaunchFailedV2({ agent, stage: STAGE, nonce, reason: 'fetch-failed' })),
];
const startedLaunch = (agent, ms, nonce) => [
  pending(agent, ms, nonce),
  comment(ms + 1000, buildLaunchConfirmedV2({ runId: `run-${nonce}`, agent, stage: STAGE, nonce })),
];
/** The live tick's To do decision. `ringFailed` is what the runner status check reports. */
const act = (comments, now, { ringFailed = false, labels = [], ...over } = {}) => {
  const spec = deriveSpecFacts({
    comments, reactions: [], config, engineLogins: ENGINE, limits: config.limits, now, issueNumber: 1, bodyHash: 'h0',
    // A reassigned request is an edited comment; it is trusted only when an engine login made the edit.
    editors: Object.fromEntries(comments.map((c) => [c.node_id, ENGINE[0]])),
  });
  return decide({
    mode: 'on', now, onBoard: true, stage: STAGE, blocked: '', labels, wip: 0, bodyHash: 'h0',
    roundRobinOrder: config.agents.map((a) => a.id), spec: { ...spec, ringFailed }, ...over,
  }, config);
};

const cursorFailed = () => [request('cursor-a', T0), ...failedLaunch('cursor-a', T0 + 1000, 'aa01')];
const thenClaude = (launch) => {
  const [, ...records] = cursorFailed();
  return [request('claude-a', T0, ['cursor-a'], T0 + 2 * MIN), ...records, ...launch];
};

test('a launch that failed: the other agent is rung at once', () => {
  const action = act(cursorFailed(), T0 + MIN, { ringFailed: true });
  assert.deepEqual([action.type, action.agent, action.attempts, action.failureClass], ['reassign', 'claude-a', 1, 'ring-failed']);
});

test('one failed launch and one silent run: the failed launch is retried, and only then is the issue stalled', () => {
  const comments = thenClaude(startedLaunch('claude-a', T0 + 2 * MIN, 'bb02'));
  assert.equal(act(comments, T0 + 10 * MIN).reason, 'todo.waiting');
  const retry = act(comments, T0 + 40 * MIN);
  assert.deepEqual([retry.type, retry.agent, retry.failureClass], ['reassign', 'cursor-a', 'timeout']);

  const rerung = [
    request('cursor-a', T0, ['claude-a'], T0 + 40 * MIN),
    ...comments.slice(1),
    ...startedLaunch('cursor-a', T0 + 40 * MIN, 'bb03'),
  ];
  assert.equal(act(rerung, T0 + 50 * MIN).reason, 'todo.waiting');
  const stalled = act(rerung, T0 + 80 * MIN);
  assert.deepEqual([stalled.type, stalled.reason, stalled.row], ['set-blocked', 'stalled', 'todo.stalled']);
});

test('a run that started and then failed still uses the attempt', () => {
  const comments = [
    request('claude-a', T0, ['cursor-a'], T0 + 40 * MIN),
    ...startedLaunch('cursor-a', T0 + 1000, 'cc01'),
    ...startedLaunch('claude-a', T0 + 40 * MIN, 'cc02'),
  ];
  assert.equal(act(comments, T0 + 41 * MIN, { ringFailed: true }).reason, 'stalled');
});

test('launches that keep failing wait for the backoff, then block as launch-failed; a release starts over', () => {
  const two = thenClaude(failedLaunch('claude-a', T0 + 2 * MIN, 'dd02'));
  assert.equal(act(two, T0 + 3 * MIN, { ringFailed: true }).reason, 'todo.launch-backoff');
  // Two failures: the second entry of launchBackoffMin.
  const again = act(two, T0 + 3 * MIN + config.limits.launchBackoffMin[1] * MIN, { ringFailed: true });
  assert.deepEqual([again.type, again.agent], ['reassign', 'cursor-a'], 'the one that failed least recently');

  const four = [...two, ...failedLaunch('cursor-a', T0 + 40 * MIN, 'dd03'), ...failedLaunch('claude-a', T0 + 170 * MIN, 'dd04')];
  const now = T0 + 171 * MIN;
  const held = act(four, now, { ringFailed: true });
  assert.deepEqual([held.type, held.reason, held.row], ['set-blocked', 'launch-failed', 'todo.launch-failed']);
  assert.equal(act(four, now, { ringFailed: true, blocked: 'launch-failed' }).type, 'none', 'the engine keeps its own hold');

  const released = sinceRelease(four, STAGE, now, ENGINE);
  assert.equal(act(released, now + MIN).type, 'request-spec', 'a release drops the old request and its failures');
});

test('a retry whose launch is still pending is not read as failed again', () => {
  const [, ...records] = thenClaude(startedLaunch('claude-a', T0 + 2 * MIN, 'ee02'));
  const comments = [request('cursor-a', T0, ['claude-a'], T0 + 40 * MIN), ...records, pending('cursor-a', T0 + 40 * MIN, 'ee03')];
  assert.equal(act(comments, T0 + 41 * MIN).reason, 'todo.waiting');
});
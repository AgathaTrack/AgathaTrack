#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildContext, run } = require('./pr_review_request');
const { CURSOR_REVIEW_MARKER } = require('./lib/pr_review_request_lib');
const {
  ENV,
  botStateComment,
  installFetch,
  stateWrites,
  withExitCodeRestore,
} = require('./test/pr_review_request_test_harness');

async function restart(options) {
  const { calls, restore } = installFetch(options);
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  return calls;
}

test('restart asks for Copilot again after a retryable or retired state', async (t) => {
  const states = [
    { state: 'unavailable', reason: 'missing_owner_copilot_token' },
    { state: 'unavailable', reason: 'copilot_request_failed' },
    { state: 'unavailable', reason: 'cursor_launch_failed' },
    { state: 'cursor-launch-intent', agent_id: 'a1', run_id: 'r1' },
    { state: 'cursor-launched', launched_at: '2026-12-14T00:00:00Z' },
  ];
  for (const state of states) {
    await t.test(`${state.state} ${state.reason || ''}`, async () => {
      const calls = await restart({ issueComments: [botStateComment(state)], copilotStartsAfter: 1 });
      assert.deepEqual(stateWrites(calls), ['requested', 'copilot']);
      assert.ok(calls.every((c) => c.hostname === 'api.github.com'));
    });
  }
});

test('restart leaves a confirmed-unavailable Copilot alone', async () =>
  withExitCodeRestore(async () => {
    const calls = await restart({
      issueComments: [botStateComment({ state: 'unavailable', reason: 'primary_providers_unavailable' })],
    });
    assert.equal(process.exitCode, undefined);
    assert.equal(stateWrites(calls).length, 0);
  }));

test('restart keeps a Cursor review that already finished on an old PR', async () => {
  const calls = await restart({
    issueComments: [botStateComment({ state: 'cursor-launched', launched_at: '2026-12-14T00:00:00Z' })],
    reviews: [{ user: { login: 'pawpet-bot' }, submitted_at: '2026-12-14T00:05:00Z', body: `ok ${CURSOR_REVIEW_MARKER}` }],
  });
  assert.equal(stateWrites(calls).length, 0);
});

test('copilot marker after completed review does not re-request Copilot', async () => {
  const calls = await restart({ issueComments: [botStateComment({ state: 'copilot' })] });
  assert.ok(!calls.some((c) => c.path.endsWith('/requested_reviewers')));
  assert.equal(stateWrites(calls).length, 0);
});

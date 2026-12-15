#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildContext, run } = require('./pr_review_request');
const { CURSOR_REVIEW_MARKER } = require('./lib/pr_review_request_lib');
const {
  ENV,
  pullFixture,
  botStateComment,
  installFetch,
  stateBodies,
  stateWrites,
  launches,
  withExitCodeRestore,
} = require('./test/pr_review_request_test_harness');

test('buildContext requires repo, PR number and GITHUB_TOKEN', () => {
  assert.throws(() => buildContext({}, {}), /required/);
  assert.throws(() => buildContext({ pr: '7' }, { GITHUB_REPOSITORY: 'o/r' }), /GITHUB_TOKEN/);
  const ctx = buildContext({ pr: '7' }, { GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't' });
  assert.equal(ctx.model, 'composer-2.5');
  assert.equal(ctx.waitMs, 8 * 60 * 1000);
});

test('requests Copilot with the owner token and stops once Copilot starts', async () => {
  const { calls, restore } = installFetch({ copilotStartsAfter: 1 });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  const request = calls.find((c) => c.method === 'POST' && c.path.endsWith('/requested_reviewers'));
  assert.equal(request.auth, 'Bearer owner-token');
  assert.deepEqual(request.body, { reviewers: ['copilot-pull-request-reviewer[bot]'] });
  assert.deepEqual(stateWrites(calls), ['requested', 'copilot']);
  assert.ok(!calls.some((c) => c.hostname === 'api.cursor.com' && c.method === 'POST'));
  assert.ok(calls.filter((c) => c.path.includes('/issues/')).every((c) => c.method === 'GET' || c.auth === 'Bearer actions-token'));
});

test('launches the Cursor review agent on the PR head when Copilot never starts', async () => {
  const { calls, restore } = installFetch();
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/requested_reviewers')));
  const launch = calls.find((c) => c.hostname === 'api.cursor.com' && c.method === 'POST');
  assert.equal(launch.body.model.id, 'composer-2.5');
  assert.deepEqual(launch.body.model.params, [{ id: 'fast', value: 'false' }]);
  assert.equal(launch.body.repos[0].startingRef, 'cursor/x-44e7');
  assert.equal(launch.body.workOnCurrentBranch, false);
  assert.equal(launch.body.envVars.GH_TOKEN, 'bot-token');
  assert.ok(launch.body.prompt.text.includes(CURSOR_REVIEW_MARKER));
  assert.deepEqual(stateWrites(calls), [
    'requested',
    'cursor-launch-intent',
    'cursor-launch-intent',
    'cursor-launched',
  ]);
  const intentBodies = stateBodies(calls).filter((s) => s.state === 'cursor-launch-intent');
  assert.equal(intentBodies.at(-1).agent_id, 'a1');
  assert.equal(intentBodies.at(-1).run_id, 'r1');
  const launched = stateBodies(calls).at(-1);
  assert.equal(launched.reviewer_login, 'pawpet-bot');
  assert.ok(launched.launched_at);
});

test('replaces a ruleset Copilot request (made as the unlicensed author) with the owner request', async () => {
  const { calls, restore } = installFetch({
    pull: pullFixture({ requested_reviewers: [{ login: 'Copilot' }] }),
    copilotStartsAfter: 1,
  });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  const reviewerCalls = calls.filter((c) => c.path.endsWith('/requested_reviewers')).map((c) => c.method);
  assert.equal(reviewerCalls.at(-1), 'POST');
  assert.ok(reviewerCalls.indexOf('DELETE') < reviewerCalls.indexOf('POST'));
  assert.ok(calls.filter((c) => c.path.endsWith('/requested_reviewers')).every((c) => c.auth === 'Bearer owner-token'));
  assert.deepEqual(stateWrites(calls), ['requested', 'copilot']);
});

test('a PR closed by the post-deadline snapshot gets no withdrawal and no agent', async () => {
  const { calls, restore } = installFetch({ closeAfter: 1 });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  assert.ok(!calls.some((c) => c.method === 'DELETE'));
  assert.equal(launches(calls).length, 0);
  assert.deepEqual(stateWrites(calls), ['requested']);
});

test('skips PRs that are not agent-authored and PRs already handled', async () => {
  let fx = installFetch({ pull: pullFixture({ user: { login: 'KanopeeKa' } }) });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    fx.restore();
  }
  assert.ok(!fx.calls.some((c) => c.method !== 'GET'));

  const handled = [botStateComment({ state: 'cursor-launched' })];
  fx = installFetch({ issueComments: handled });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    fx.restore();
  }
  assert.ok(!fx.calls.some((c) => c.method !== 'GET'));
});

test('without an owner token, goes straight to the Cursor fallback', async () => {
  const { calls, restore } = installFetch();
  try {
    await run(buildContext({ pr: '7' }, { ...ENV, OWNER_COPILOT_REQUEST_TOKEN: '' }));
  } finally {
    restore();
  }
  assert.ok(!calls.some((c) => c.path.endsWith('/requested_reviewers')));
  assert.deepEqual(stateWrites(calls), ['cursor-launch-intent', 'cursor-launch-intent', 'cursor-launched']);
  const intentBodies = stateBodies(calls).filter((s) => s.state === 'cursor-launch-intent');
  assert.equal(intentBodies.at(-1).agent_id, 'a1');
  assert.equal(intentBodies.at(-1).run_id, 'r1');
});

test('without a Cursor key either, records the review as unavailable', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch();
    try {
      await run(buildContext({ pr: '7' }, { ...ENV, OWNER_COPILOT_REQUEST_TOKEN: '', CURSOR_API_KEY: '' }));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.deepEqual(stateWrites(calls), ['unavailable']);
  }));

test('resume requested state without cancel-and-re-request', async () => {
  const issueComments = [
    botStateComment({ state: 'requested', requested_at: '2026-12-14T00:00:00Z' }),
  ];
  const { calls, restore } = installFetch({ issueComments, copilotStartsAfter: 1 });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  assert.ok(!calls.some((c) => c.method === 'POST' && c.path.endsWith('/requested_reviewers')));
  assert.ok(!calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/requested_reviewers')));
  assert.deepEqual(stateWrites(calls), ['copilot']);
});

test('cursor launch records intent before API call', async () => {
  const { calls, restore } = installFetch();
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  const states = stateWrites(calls);
  assert.ok(states.includes('cursor-launch-intent'));
  assert.ok(states.indexOf('cursor-launch-intent') < states.lastIndexOf('cursor-launched'));
  const postIdx = calls.findIndex((c) => c.hostname === 'api.cursor.com' && c.method === 'POST');
  const firstIntentIdx = calls.findIndex(
    (c) => c.path === '/repos/o/r/issues/7/comments' && c.method === 'POST',
  );
  assert.ok(firstIntentIdx >= 0 && postIdx > firstIntentIdx);
});
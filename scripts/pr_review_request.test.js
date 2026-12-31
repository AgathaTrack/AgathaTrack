#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildContext, run } = require('./pr_review_request');
const { agentRequestedReviewers } = require('./lib/pr_review_request_lib');
const {
  ENV,
  pullFixture,
  botStateComment,
  installFetch,
  stateBodies,
  stateWrites,
  withExitCodeRestore,
} = require('./test/pr_review_request_test_harness');

test('buildContext requires repo, PR number and GITHUB_TOKEN', () => {
  assert.throws(() => buildContext({}, {}), /required/);
  assert.throws(() => buildContext({ pr: '7' }, { GITHUB_REPOSITORY: 'o/r' }), /GITHUB_TOKEN/);
  const ctx = buildContext({ pr: '7' }, { GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't' });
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

test('records Copilot as unavailable and launches nothing when it never starts', async () => {
  const { calls, restore } = installFetch();
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/requested_reviewers')));
  assert.ok(calls.every((c) => c.hostname === 'api.github.com'));
  assert.deepEqual(stateWrites(calls), ['requested', 'unavailable']);
  assert.equal(stateBodies(calls).at(-1).reason, 'primary_providers_unavailable');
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

test('a PR closed by the post-deadline snapshot gets no withdrawal and no unavailable state', async () => {
  const { calls, restore } = installFetch({ closeAfter: 1 });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  assert.ok(!calls.some((c) => c.method === 'DELETE'));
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

  const handled = [botStateComment({ state: 'copilot' })];
  fx = installFetch({ issueComments: handled });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    fx.restore();
  }
  assert.ok(!fx.calls.some((c) => c.method !== 'GET'));
});

test('without an owner token, records a configuration failure', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch();
    try {
      await run(buildContext({ pr: '7' }, { ...ENV, OWNER_COPILOT_REQUEST_TOKEN: '' }));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.ok(!calls.some((c) => c.path.endsWith('/requested_reviewers')));
    assert.equal(stateBodies(calls).at(-1).reason, 'missing_owner_copilot_token');
  }));

test('a refused Copilot request is a configuration failure, not an unavailable reviewer', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch({ refuseRequest: true });
    try {
      await run(buildContext({ pr: '7' }, ENV));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.deepEqual(stateWrites(calls), ['unavailable']);
    assert.equal(stateBodies(calls).at(-1).reason, 'copilot_request_failed');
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

const requested = (by, to) => ({
  event: 'review_requested',
  actor: { login: by },
  review_requester: { login: by },
  requested_reviewer: { login: to },
});
const pullWith = (...logins) => pullFixture({ requested_reviewers: logins.map((login) => ({ login })) });

async function runWith(options, flags = {}) {
  const fx = installFetch(options);
  try {
    await run(buildContext({ pr: '7', ...flags }, ENV));
  } finally {
    fx.restore();
  }
  return fx.calls;
}
const withdrawals = (calls) =>
  calls.filter((c) => c.method === 'DELETE' && !/copilot/i.test(c.body.reviewers.join()));

test('selects only reviewers whose latest request came from an agent account', () => {
  const events = [
    requested('pawpet-bot', 'KanopeeKa'),
    requested('pawpet-bot', 'pawpet-claude'),
    requested('KanopeeKa', 'pawpet-claude'),
    requested('pawpet-bot', 'Copilot'),
  ];
  const pull = pullWith('KanopeeKa', 'pawpet-claude', 'Copilot', 'no-event');
  assert.deepEqual(agentRequestedReviewers({ pull, events }), ['KanopeeKa']);
  assert.deepEqual(agentRequestedReviewers({ pull: pullWith(), events }), []);

  // Latest by timestamp, whatever order the API returns.
  const newestFirst = [
    { ...requested('KanopeeKa', 'pawpet-claude'), created_at: '2026-12-31T12:00:00Z' },
    { ...requested('pawpet-bot', 'pawpet-claude'), created_at: '2026-12-31T11:00:00Z' },
  ];
  assert.deepEqual(agentRequestedReviewers({ pull, events: newestFirst }), []);
});

test('withdraws agent-made requests with the Actions token and still requests Copilot', async () => {
  const calls = await runWith({
    pull: pullWith('KanopeeKa', 'pawpet-claude'),
    events: [requested('pawpet-bot', 'KanopeeKa'), requested('pawpet-bot', 'pawpet-claude')],
    copilotStartsAfter: 1,
  });
  assert.deepEqual(withdrawals(calls)[0].body, { reviewers: ['KanopeeKa', 'pawpet-claude'] });
  assert.equal(withdrawals(calls)[0].auth, 'Bearer actions-token');
  assert.deepEqual(stateWrites(calls), ['requested', 'copilot']);
});

test('keeps a request a person made', async () => {
  const calls = await runWith({
    pull: pullWith('pawpet-claude'),
    events: [requested('KanopeeKa', 'pawpet-claude')],
    copilotStartsAfter: 1,
  });
  assert.equal(withdrawals(calls).length, 0);
});

test('withdraws on a later run even when Copilot is already handled', async () => {
  const calls = await runWith({
    pull: pullWith('KanopeeKa'),
    events: [requested('pawpet-bot', 'KanopeeKa')],
    issueComments: [botStateComment({ state: 'copilot' })],
  });
  assert.equal(withdrawals(calls).length, 1);
});

test('a refused withdrawal does not stop the Copilot request; dry run withdraws nothing', async () => {
  const options = {
    pull: pullWith('KanopeeKa'),
    events: [requested('pawpet-bot', 'KanopeeKa')],
    copilotStartsAfter: 1,
  };
  const refused = await runWith({ ...options, refuseWithdrawal: true });
  assert.deepEqual(stateWrites(refused), ['requested', 'copilot']);
  const dry = await runWith(options, { 'dry-run': true });
  assert.equal(withdrawals(dry).length, 0);
});

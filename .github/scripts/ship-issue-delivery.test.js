'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { runShipPrCheck } = require('./ship-issue-delivery');

const headSha = 'a'.repeat(40);
const pr = {
  state: 'open', base: { ref: 'main' }, head: { sha: headSha },
  body: 'Refs #3134', created_at: '2026-12-21T00:23:40Z',
};
const config = { agents: [{ id: 'cursor-a' }], engine: { logins: ['pawpet-engine'] } };

function setup({ pull = pr, comments = [], labels = ['ship-issue', 'go'] } = {}) {
  const statuses = [];
  const client = {
    getPull: async () => pull,
    getIssue: async () => ({ labels }),
    listIssueComments: async () => comments,
    createCommitStatus: async (sha, status) => statuses.push({ sha, ...status }),
  };
  const run = () => runShipPrCheck({ client, config, mode: 'on', scopeLabel: 'go', number: 3147, headSha });
  return { run, statuses };
}

function record(body, created_at = '2026-12-21T00:20:00Z', login = 'pawpet-engine') {
  return { body, created_at, user: { login } };
}

const launch = '<!-- v2:launch run=delivery-run agent=cursor-a purpose=delivery -->';

test('refuses an early PR even after an engine delivery worker starts later', async () => {
  const { run, statuses } = setup({ comments: [
    record('<!-- v2:launch run=review-run agent=cursor-a purpose=doorbell stage=In analysis -->'),
    record('<!-- v2:launch-pending agent=cursor-a purpose=delivery -->'),
    record(launch, '2026-12-21T00:25:00Z'),
  ] });
  await assert.rejects(run(), /had no confirmed engine delivery worker/);
  assert.equal(statuses.at(-1).state, 'failure');
  assert.equal(statuses.at(-1).sha, headSha);
});

test('accepts a ship PR opened by the time engine delivery was already authorized', async () => {
  const { run, statuses } = setup({ comments: [record(launch)] });
  await run();
  assert.equal(statuses.at(-1).state, 'success');
  assert.equal(statuses.at(-1).context, 'ship-issue-delivery');
});

test('ignores a launch posted by a non-engine account', async () => {
  const { run } = setup({ comments: [record(launch, '2026-12-21T00:20:00Z', 'pawpet-bot')] });
  await assert.rejects(run(), /had no confirmed engine delivery worker/);
});

test('accepts AAT quality relaunch authority after prior delivery close-out', async () => {
  const agentConfig = { agents: [{ id: 'cursor-b' }], engine: { logins: ['pawpet-engine'] } };
  const relaunch = '<!-- v2:aat-relaunch merge=abc reason=quality agent=cursor-b -->';
  const statuses = [];
  const client = {
    getPull: async () => ({ ...pr, created_at: '2026-12-21T03:00:00Z' }),
    getIssue: async () => ({ labels: ['ship-issue', 'go'] }),
    listIssueComments: async () => [
      record(launch, '2026-12-21T00:28:00Z'),
      record('<!-- v2:delivered pr=3151 -->', '2026-12-21T01:52:00Z'),
      record(relaunch, '2026-12-21T02:11:00Z'),
    ],
    createCommitStatus: async (sha, status) => statuses.push({ sha, ...status }),
  };
  await runShipPrCheck({
    client, config: agentConfig, mode: 'on', scopeLabel: 'go', number: 3147, headSha,
  });
  assert.equal(statuses.at(-1).state, 'success');
});

test('preserves ordinary PRs and skips superseded heads', async () => {
  const ordinary = setup({ labels: ['go'] });
  await ordinary.run();
  assert.equal(ordinary.statuses.at(-1).state, 'success');

  const superseded = setup({ pull: { ...pr, head: { sha: 'b'.repeat(40) } } });
  await superseded.run();
  assert.deepEqual(superseded.statuses, []);
});

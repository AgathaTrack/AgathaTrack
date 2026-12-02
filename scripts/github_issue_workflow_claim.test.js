#!/usr/bin/env node
'use strict';

// start-work claim check (#2907): a held issue exits 2 with no writes; the engine's own launch succeeds.

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('path');
const { startWork, validateStartWorkFlags, ClaimHeldError, UsageError } = require('./github_issue_workflow');
const { evaluateClaim } = require('./lib/github_issue_claim');
const { loadConfig } = require('./issue_pipeline_v2_config');

const NOW = Date.parse('2026-12-02T12:00:00Z');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const CONFIG = loadConfig();
const ENGINE = 'pawpet-engine';

function comment(id, body, login, msAgo) {
  const created_at = new Date(NOW - msAgo).toISOString();
  return { id, body, user: { login }, created_at, updated_at: created_at };
}

const launchPending = (id, agent, msAgo) =>
  comment(id, `<!-- v2:launch-pending agent=${agent} purpose=delivery -->\nLaunching ${agent}.`, ENGINE, msAgo);
const launchRecord = (id, agent, msAgo) =>
  comment(id, `<!-- v2:launch run=run-${id} agent=${agent} purpose=delivery -->\nStarted.`, ENGINE, msAgo);
const runMarker = (id, login, msAgo) =>
  comment(id, '<!-- cursor-agent-run: {"status":"running","runId":"r1"} -->', login, msAgo);

/** Fake client: records every write, and fails the test if a read it does not expect is made. */
function fakeClient({ me, labels = [], assignees = [], comments = [] }) {
  const writes = [];
  const client = {
    writes,
    async getAuthenticatedUser() {
      return { login: me };
    },
    async getIssue() {
      return { labels: labels.map((name) => ({ name })), assignees: assignees.map((login) => ({ login })) };
    },
    async listIssueComments() {
      return comments;
    },
    async addLabels(n, add) {
      writes.push(['addLabels', n, add]);
    },
    async removeLabel(n, label) {
      writes.push(['removeLabel', n, label]);
    },
    async updateIssue(n, patch) {
      writes.push(['updateIssue', n, patch]);
      return {};
    },
  };
  return client;
}

async function claim(opts, flags = {}) {
  const client = fakeClient(opts);
  const postComment = async (n, body) => {
    client.writes.push(['comment', n, body]);
    return { ok: true };
  };
  const result = await startWork({ issueNumber: 2907, flags, client, config: CONFIG, now: NOW, postComment });
  return { result, writes: client.writes };
}

async function expectHeld(opts) {
  const client = fakeClient(opts);
  const postComment = async (n, body) => {
    client.writes.push(['comment', n, body]);
  };
  await assert.rejects(
    () => startWork({ issueNumber: 2907, flags: {}, client, config: CONFIG, now: NOW, postComment }),
    (err) => {
      assert.ok(err instanceof ClaimHeldError, 'throws ClaimHeldError');
      assert.equal(err.exitCode, 2);
      assert.equal(err.message.split('\n').length, 1, 'one-line reason');
      return true;
    },
  );
  assert.deepEqual(client.writes, [], 'a held issue gets no writes');
}

test('two callers on one issue: the first claims, the second exits 2 and writes nothing', async () => {
  // One shared issue: the first claim's comment, label and assignee are what the second caller reads.
  const state = { labels: [], assignees: [], comments: [], writes: [] };
  const sharedClient = (me) => ({
    async getAuthenticatedUser() {
      return { login: me };
    },
    async getIssue() {
      return { labels: state.labels.map((name) => ({ name })), assignees: state.assignees.map((login) => ({ login })) };
    },
    async listIssueComments() {
      return state.comments;
    },
    async addLabels(n, add) {
      state.writes.push(['addLabels', n, add]);
      state.labels.push(...add);
    },
    async removeLabel() {},
    async updateIssue(n, patch) {
      state.writes.push(['updateIssue', n, patch]);
      state.assignees = patch.assignees;
      return {};
    },
  });
  const postComment = async (n, body) => {
    state.writes.push(['comment', n, body]);
    state.comments.push(comment(state.comments.length + 1, body, state.me, 0));
  };
  state.me = 'pawpet-bot';
  await startWork({ issueNumber: 2907, flags: {}, client: sharedClient('pawpet-bot'), config: CONFIG, now: NOW, postComment });
  const afterFirst = state.writes.length;
  assert.equal(afterFirst, 3, 'first claim writes comment, label and assignee');

  state.me = 'pawpet-claude';
  await assert.rejects(
    () =>
      startWork({ issueNumber: 2907, flags: {}, client: sharedClient('pawpet-claude'), config: CONFIG, now: NOW, postComment }),
    (err) => err instanceof ClaimHeldError && err.exitCode === 2 && /held by pawpet-bot/.test(err.message),
  );
  assert.equal(state.writes.length, afterFirst, 'second caller writes nothing');
});

test('free issue: start-work claims it (comment, busy label, caller assigned)', async () => {
  const { result, writes } = await claim({ me: 'pawpet-claude' });
  assert.equal(result.claim.held, false);
  assert.deepEqual(
    writes.map((w) => w[0]),
    ['comment', 'addLabels', 'updateIssue'],
  );
  assert.deepEqual(writes[1], ['addLabels', 2907, ['busy']]);
  assert.deepEqual(writes[2][2], { assignees: ['pawpet-claude'] });
});

test('held by another agent: an engine-launched run for claude-a blocks pawpet-bot; exit 2, no writes', async () => {
  await expectHeld({
    me: 'pawpet-bot',
    labels: ['busy'],
    assignees: ['pawpet-claude'],
    comments: [launchPending(1, 'claude-a', 5 * MIN)],
  });
});

test('held by a manual claim: a plain start-work comment 10 min ago, busy, assigned to another login; exit 2, no writes', async () => {
  await expectHeld({
    me: 'pawpet-claude',
    labels: ['busy'],
    assignees: ['KanopeeKa'],
    comments: [comment(1, 'Work started.', 'KanopeeKa', 10 * MIN)],
  });
});

test('held by a manual claim from pawpet-bot (second session on pawpet-claude); exit 2, no writes', async () => {
  await expectHeld({
    me: 'pawpet-claude',
    labels: ['busy'],
    assignees: ['pawpet-bot'],
    comments: [comment(1, 'Work started.', 'pawpet-bot', 30 * MIN)],
  });
});

test('held by another login through a fresh run marker from another author; exit 2, no writes', async () => {
  await expectHeld({
    me: 'pawpet-claude',
    comments: [runMarker(1, 'pawpet-bot', 10 * MIN)],
  });
});

test('held by the caller: busy label and assignee are the caller, and its own run marker is fresh; succeeds', async () => {
  const { result, writes } = await claim({
    me: 'pawpet-claude',
    labels: ['busy'],
    assignees: ['pawpet-claude'],
    comments: [runMarker(1, 'pawpet-claude', 10 * MIN)],
  });
  assert.equal(result.claim.held, false);
  assert.equal(writes.length, 3);
});

test('engine-launched agent succeeds: pending launch for cursor-a, caller pawpet-bot (its actsAs)', async () => {
  const { result, writes } = await claim({
    me: 'pawpet-bot',
    labels: ['busy'],
    comments: [launchPending(1, 'cursor-a', 2 * MIN)],
  });
  assert.equal(result.claim.held, false);
  assert.match(result.claim.reason, /engine-launched run cursor-a/);
  assert.equal(writes.length, 3, 'the launched agent writes its claim');
});

test('engine-launched agent succeeds once its run record exists (launch, busy, caller claude-a actsAs pawpet-claude)', async () => {
  const { result, writes } = await claim({
    me: 'pawpet-claude',
    labels: ['busy'],
    assignees: ['pawpet-claude'],
    comments: [launchPending(1, 'claude-a', 20 * MIN), launchRecord(2, 'claude-a', 15 * MIN)],
  });
  assert.equal(result.claim.held, false);
  assert.equal(writes.length, 3);
});

test('engine-launched agent succeeds even when a stale assignee from an earlier run is still on the issue', async () => {
  const { result } = await claim({
    me: 'pawpet-bot',
    labels: ['busy'],
    assignees: ['pawpet-claude'],
    comments: [launchPending(1, 'cursor-a', 2 * MIN)],
  });
  assert.equal(result.claim.held, false);
});

test('engine launch blocks a different login: claude-a holds a live run, pawpet-bot is refused', async () => {
  await expectHeld({
    me: 'pawpet-bot',
    labels: ['busy'],
    comments: [launchRecord(1, 'claude-a', 5 * MIN)],
  });
});

test('a stale engine run with a recent human comment and no busy label is not a hold', async () => {
  // The 3-day-old engine run is not live, and without `busy` a recent comment is not a claim.
  const { result } = await claim({
    me: 'pawpet-bot',
    labels: [],
    comments: [launchRecord(1, 'claude-a', 3 * 24 * HOUR), comment(2, 'Looking at this.', 'KanopeeKa', 5 * MIN)],
  });
  assert.equal(result.claim.held, false);
});

test('stale busy is not a hold: a busy label with no activity for longer than the inactivity window', async () => {
  const { result, writes } = await claim({
    me: 'pawpet-bot',
    labels: ['busy'],
    assignees: ['KanopeeKa'],
    comments: [launchRecord(1, 'claude-a', 3 * 24 * HOUR), runMarker(2, 'KanopeeKa', 3 * 24 * HOUR)],
  });
  assert.equal(result.claim.held, false);
  assert.match(result.claim.reason, /stale/);
  assert.equal(writes.length, 3);
});

test('evaluateClaim: stale pending launch is not a hold either', () => {
  const claimState = evaluateClaim({
    labels: ['busy'],
    comments: [launchPending(1, 'claude-a', 3 * 24 * HOUR)],
    me: 'pawpet-bot',
    config: CONFIG,
    now: NOW,
  });
  assert.equal(claimState.held, false);
});

test('--force without --reason is refused before any GitHub read', async () => {
  assert.throws(() => validateStartWorkFlags({ force: true }), (err) => {
    assert.ok(err instanceof UsageError);
    assert.equal(err.exitCode, 1);
    assert.match(err.message, /--reason/);
    return true;
  });
  const client = fakeClient({ me: 'pawpet-bot' });
  client.getIssue = () => {
    throw new Error('must not read before a refused flag');
  };
  await assert.rejects(
    () => startWork({ issueNumber: 2907, flags: { force: true }, client, config: CONFIG, now: NOW }),
    /--reason/,
  );
});

test('--force with --reason overrides a hold and posts the reason on the issue', async () => {
  const { result, writes } = await claim(
    {
      me: 'pawpet-bot',
      labels: ['busy'],
      comments: [launchPending(1, 'claude-a', 5 * MIN)],
    },
    { force: true, reason: 'owner handover, claude-a run is abandoned' },
  );
  assert.equal(result.claim.held, true);
  const commentBody = writes.find((w) => w[0] === 'comment')[2];
  assert.match(commentBody, /Forced start-work over pawpet-claude \(engine run claude-a\): owner handover, claude-a run is abandoned/);
  assert.equal(writes.length, 3);
});

test('--force value swallowed as the flag value is refused', () => {
  assert.throws(() => validateStartWorkFlags({ force: 'owner handover' }), /on its own/);
});

test('--check on a free issue reports free and writes nothing (no comment, busy label or assignee)', async () => {
  const client = fakeClient({ me: 'pawpet-claude', labels: [], assignees: [], comments: [] });
  const postComment = async () => {
    client.writes.push(['comment']);
  };
  const result = await startWork({ issueNumber: 2907, flags: { check: true }, client, config: CONFIG, now: NOW, postComment });
  assert.equal(result.checked, true);
  assert.equal(result.claim.held, false);
  assert.deepEqual(client.writes, [], 'check-only writes nothing');
});

test('--check on a held issue exits 2 and writes nothing', async () => {
  const client = fakeClient({
    me: 'pawpet-bot',
    labels: ['busy'],
    comments: [launchPending(1, 'claude-a', 5 * MIN)],
  });
  const postComment = async () => {
    client.writes.push(['comment']);
  };
  await assert.rejects(
    () => startWork({ issueNumber: 2907, flags: { check: true }, client, config: CONFIG, now: NOW, postComment }),
    (err) => err instanceof ClaimHeldError && err.exitCode === 2 && /held by pawpet-claude/.test(err.message),
  );
  assert.deepEqual(client.writes, [], 'check-only never writes, even when held');
});

test('--check cannot be combined with --force, and takes no value', () => {
  assert.throws(() => validateStartWorkFlags({ check: true, force: true, reason: 'x' }), (err) => {
    assert.ok(err instanceof UsageError);
    assert.equal(err.exitCode, 1);
    return true;
  });
  assert.throws(() => validateStartWorkFlags({ check: 'yes' }), /on its own/);
});

test('CLI: start-work --check --force exits 1 before any GitHub call', () => {
  const script = path.join(__dirname, 'github_issue_workflow.js');
  const result = spawnSync(process.execPath, [script, 'start-work', '--issue', '2907', '--check', '--force', '--reason', 'x'], {
    encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', EXECUTE_PLAN_TOKEN: '' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /only reports a hold/);
});

test('CLI: start-work --force without --reason exits 1 before any GitHub call', () => {
  const script = path.join(__dirname, 'github_issue_workflow.js');
  const result = spawnSync(process.execPath, [script, 'start-work', '--issue', '2907', '--force'], {
    encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: '', GITHUB_TOKEN: '', EXECUTE_PLAN_TOKEN: '' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--reason/);
});

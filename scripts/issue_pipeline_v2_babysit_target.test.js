'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRunTask, stagePromptsForConfig } = require('./issue_pipeline_v2_launch');
const { loadConfig } = require('./issue_pipeline_v2_config');

const prompts = stagePromptsForConfig(loadConfig());
const base = { prompts, number: 3032, stage: 'babysit', method: 'PR', purpose: 'babysit' };

test('babysit task names the open PRs it must babysit and forbids a new delivery', () => {
  const task = buildRunTask({ ...base, openPrNumbers: [3046] });
  assert.match(task, /Babysit target: open PR #3046 into `main`/);
  assert.match(task, /Do not open a new PR/);
  assert.match(task, /\/babysit-plus/);
});

test('babysit task lists several open PRs', () => {
  assert.match(buildRunTask({ ...base, openPrNumbers: [3046, 3047] }), /open PR #3046, #3047 into/);
});

test('babysit task is unchanged when no open PR is known', () => {
  const plain = buildRunTask({ ...base });
  assert.equal(buildRunTask({ ...base, openPrNumbers: [] }), plain);
  assert.doesNotMatch(plain, /Babysit target/);
});

test('openPrNumbers does not change non-babysit tasks', () => {
  const args = { ...base, stage: 'In progress', purpose: 'delivery' };
  assert.equal(buildRunTask({ ...args, openPrNumbers: [3046] }), buildRunTask(args));
});

const { findOpenBabysitTargets, findUnlinkedBabysitTargets } = require('./pipeline_claude_prepare');

test('findOpenBabysitTargets keeps only labeled, ready, same-repo PRs into main', async () => {
  const repo = { full_name: 'o/r' };
  const eligible = { labels: [{ name: 'auto-babysit+' }], head: { repo }, base: { ref: 'main', repo } };
  const find = async () => [
    { ...eligible, number: 3046 },
    { ...eligible, number: 3047, base: { ref: 'cursor/x-integration-1', repo } },
    { ...eligible, number: 3048, labels: [] },
    { ...eligible, number: 3049, draft: true },
    { ...eligible, number: 3050, head: { repo: { full_name: 'fork/r' } } },
  ];
  assert.deepEqual(await findOpenBabysitTargets({ client: {}, issueNumber: 3032, find }), [3046]);
});

test('findOpenBabysitTargets fails closed when the lookup cannot be verified', async () => {
  const find = async () => {
    throw new Error('linked-pr-verification-failed');
  };
  await assert.rejects(findOpenBabysitTargets({ client: {}, issueNumber: 3032, find }), /linked-pr-verification-failed/);
});

test('babysit task names an unlinked open PR as the target when no linked PR is open', () => {
  const task = buildRunTask({ ...base, openPrNumbers: [], unlinkedPrNumbers: [3035] });
  assert.match(task, /Babysit target: open PR #3035 into `main`, mentioned on this issue but not linked/);
  assert.match(task, /\/babysit-plus/);
  assert.match(task, /Do not open a new PR/);
});

test('a linked open PR wins over unlinked ones', () => {
  const task = buildRunTask({ ...base, openPrNumbers: [3046], unlinkedPrNumbers: [3035] });
  assert.match(task, /Babysit target: open PR #3046 into `main` for this issue/);
  assert.doesNotMatch(task, /#3035/);
});

test('unlinkedPrNumbers does not change non-babysit tasks', () => {
  const args = { ...base, stage: 'In progress', purpose: 'delivery' };
  assert.equal(buildRunTask({ ...args, unlinkedPrNumbers: [3035] }), buildRunTask(args));
});

test('findUnlinkedBabysitTargets keeps main PRs only, asks for a strict lookup and propagates errors', async () => {
  let seen;
  const list = async (args) => {
    seen = args;
    return [
      { number: 3035, author: 'pawpet-claude', base: 'main' },
      { number: 3050, author: 'pawpet-bot', base: 'cursor/x-integration-1' },
      { number: 3051, author: 'pawpet-bot', base: null },
    ];
  };
  assert.deepEqual(
    await findUnlinkedBabysitTargets({ owner: 'o', repo: 'r', issueNumber: 2997, token: 't', list }),
    [3035],
  );
  assert.equal(seen.strict, true);
  assert.equal(seen.autoBabysitOnly, true);
  const fail = async () => {
    throw new Error('lookup failed');
  };
  await assert.rejects(findUnlinkedBabysitTargets({ owner: 'o', repo: 'r', issueNumber: 2997, token: 't', list: fail }), /lookup failed/);
});

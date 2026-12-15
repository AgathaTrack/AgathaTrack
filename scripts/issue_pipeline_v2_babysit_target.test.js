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

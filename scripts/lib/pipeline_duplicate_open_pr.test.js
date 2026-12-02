'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findDuplicates, titleTokens, jaccard, taskIds, bodyRefs } = require('./duplicate_open_pr_lib');

const pull = (number, title, { head = 'other-branch', base = 'main', body = '' } = {}) => ({
  number,
  title,
  body,
  html_url: `https://example.test/pull/${number}`,
  head: { ref: head },
  base: { ref: base },
});

const candidate = (title, extra = {}) => ({ title, branch: 'mine', base: 'main', ...extra });

test('titleTokens drops the conventional prefix and stop words', () => {
  assert.deepEqual([...titleTokens('feat(ci): add the guard (#12)')].sort(), ['add', 'guard']);
});

test('jaccard is 0 for empty sets and the shared fraction otherwise', () => {
  assert.equal(jaccard(new Set(), new Set(['a'])), 0);
  assert.equal(jaccard(new Set(['a', 'b']), new Set(['a', 'c'])), 1 / 3);
});

test('taskIds reads plan ids and #n references from a title', () => {
  const ids = taskIds('PIPE-V2-D-DELIVER-005 follow-up for #2907');
  assert.ok(ids.has('PIPE-V2-D-DELIVER-005'));
  assert.ok(ids.has('#2907'));
});

test('bodyRefs collects Refs, Closes, Fixes and Resolves', () => {
  assert.deepEqual([...bodyRefs('Refs #1\nCloses #2\nfixes #3')].sort(), ['#1', '#2', '#3']);
});

test('no open PRs is ok', () => {
  assert.equal(findDuplicates(candidate('Anything at all'), []).status, 'ok');
});

test('a shared task id from another branch blocks', () => {
  const result = findDuplicates(candidate('Work for #2907'), [pull(5, 'Unrelated title #2907 part')]);
  assert.equal(result.status, 'block');
  assert.equal(result.blocks[0].reason, 'shared-task-id');
});

test('a normalised title at or above 0.6 blocks', () => {
  const result = findDuplicates(candidate('Add claim check before start-work'), [
    pull(6, 'feat: add claim check before start-work refusal'),
  ]);
  assert.equal(result.status, 'block');
  assert.equal(result.blocks[0].reason, 'similar-title');
});

test('a Refs reference alone only warns', () => {
  const result = findDuplicates(candidate('Completely different wording here', { body: 'Refs #77' }), [
    pull(7, 'Other wording entirely', { body: 'Refs #77' }),
  ]);
  assert.equal(result.status, 'warn');
  assert.equal(result.warns[0].reason, 'shared-refs');
});

test('the same branch and base is the caller’s own PR and is skipped', () => {
  const result = findDuplicates(candidate('Work for #2907', { number: null }), [
    pull(8, 'Work for #2907', { head: 'mine', base: 'main' }),
  ]);
  assert.equal(result.status, 'ok');
});

test('a PR into the integration programme is exempt', () => {
  const result = findDuplicates(candidate('Work for #2907', { integrationBranch: 'cursor/x-integration-1' }), [
    pull(9, 'Work for #2907', { base: 'cursor/x-integration-1' }),
  ]);
  assert.equal(result.status, 'ok');
});

test('the candidate PR itself is excluded by number', () => {
  const result = findDuplicates(candidate('Work for #2907', { number: 9 }), [pull(9, 'Work for #2907')]);
  assert.equal(result.status, 'ok');
});

test('an explicit task id is matched', () => {
  const result = findDuplicates(candidate('Plain title', { tasks: ['PIPE-X-1'] }), [
    pull(10, 'Other PIPE-X-1 work'),
  ]);
  assert.equal(result.status, 'block');
});

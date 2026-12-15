'use strict';
// Tests for scripts/ci/promote-covered-prs.js and the Pre-UAT concurrency contract.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { extractPrNumbers, pickPreviousGreenHead } = require('./ci/promote-covered-prs');

test('extractPrNumbers reads squash subjects and merge commits, de-duplicated, in order', () => {
  const messages = [
    'feat(pet-care): care clock (#2974)\n\nbody (#9999 in body is ignored)',
    'Merge pull request #3001 from org/branch',
    'fix(e2e): shard retry (#3002)',
    'feat(pet-care): care clock (#2974)',
    'chore: no pr number here',
    'docs: mid-subject (#42) trailing words',
  ];
  assert.deepEqual(extractPrNumbers(messages), [2974, 3001, 3002]);
});

test('extractPrNumbers returns an empty list for empty input', () => {
  assert.deepEqual(extractPrNumbers([]), []);
  assert.deepEqual(extractPrNumbers([undefined, null, '']), []);
});

test('pickPreviousGreenHead skips the current run, the current head and non-green runs', () => {
  const runs = [
    { id: 10, head_sha: 'aaa', conclusion: 'success' }, // current run
    { id: 9, head_sha: 'bbb', conclusion: 'cancelled' },
    { id: 8, head_sha: 'ccc', conclusion: 'success' }, // first green before current
    { id: 7, head_sha: 'ddd', conclusion: 'success' },
  ];
  assert.equal(pickPreviousGreenHead(runs, { preUatRunId: 10, headSha: 'aaa' }), 'ccc');
});

test('pickPreviousGreenHead returns empty when there is no earlier green run', () => {
  const runs = [{ id: 10, head_sha: 'aaa', conclusion: 'success' }];
  assert.equal(pickPreviousGreenHead(runs, { preUatRunId: 10, headSha: 'aaa' }), '');
});

test('pre-uat-e2e coalesces: one running plus one pending, never cancelling a running run', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'pre-uat-e2e.yml'), 'utf8');
  assert.match(wf, /concurrency:\n {2}group: pre-uat-e2e\n {2}cancel-in-progress: false/);
  assert.doesNotMatch(wf, /cancel-in-progress: true/);
});

test('promote-uat records covered PRs in the manifest and keeps actions read for the run lookup', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'promote-uat.yml'), 'utf8');
  assert.match(wf, /promote-covered-prs\.js/);
  assert.match(wf, /PRE_UAT_RUN_ID: \$\{\{ github\.event\.workflow_run\.id \}\}/);
  // Job-level permissions replace the workflow-level block, so actions: read must be listed here.
  const promoteTag = wf.slice(wf.indexOf('  promote-tag:'));
  assert.match(promoteTag.slice(0, promoteTag.indexOf('    outputs:')), /actions: read/);
});

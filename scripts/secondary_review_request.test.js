'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isSecondaryReviewHeadReady } = require('./lib/babysit_merge_preflight_lib');

test('requires a green CI gate on the exact head before requesting Codex', () => {
  const head = 'a'.repeat(40);
  const ci = { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' };
  const pr = { headRefOid: head, statusCheckRollup: [ci] };
  assert.equal(isSecondaryReviewHeadReady(pr, head), true);
  assert.equal(isSecondaryReviewHeadReady(pr, 'b'.repeat(40)), false);
  assert.equal(isSecondaryReviewHeadReady({ ...pr, statusCheckRollup: [{ ...ci, name: 'Docs gate' }] }, head), false);
  assert.equal(isSecondaryReviewHeadReady({ ...pr, statusCheckRollup: [{ ...ci, status: 'IN_PROGRESS' }] }, head), false);
  assert.equal(isSecondaryReviewHeadReady({ ...pr, statusCheckRollup: [{ ...ci, conclusion: 'FAILURE' }] }, head), false);
});

test('auto-babysit Claude action receives the same repository rollback variable', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/pipeline-claude-run.yml'), 'utf8');
  const action = workflow.split('- name: Run Claude Code')[1].split('        with:')[0];
  assert.match(action, /SECONDARY_REVIEW_MODE: \$\{\{ vars\.SECONDARY_REVIEW_MODE \}\}/);
});

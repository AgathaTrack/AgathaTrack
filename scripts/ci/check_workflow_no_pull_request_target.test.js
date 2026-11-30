'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');
const { declaresPullRequestTarget } = require('./check_workflow_no_pull_request_target');

describe('declaresPullRequestTarget', () => {
  it('detects bare and commented keys', () => {
    assert.equal(
      declaresPullRequestTarget('on:\n  pull_request_target: # legacy\n  push:\n'),
      true,
    );
    assert.equal(declaresPullRequestTarget("on:\n  'pull_request_target':\n"), true);
    assert.equal(declaresPullRequestTarget('on:\n  pull_request:\n'), false);
  });
});

const script = path.join(__dirname, 'check_workflow_no_pull_request_target.js');
const result = spawnSync(process.execPath, [script], { stdio: 'inherit' });
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
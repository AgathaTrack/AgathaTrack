'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  launchAllowedByGoLabel,
  shouldDryRunAction,
} = require('./pipeline_v2_scope');

describe('pipeline_v2_scope', () => {
  const env = { ISSUE_PIPELINE_V2: 'on', ISSUE_PIPELINE_V2_LABEL: 'go' };

  test('without go: finishing writes apply', () => {
    const action = { type: 'set-stage', to: 'In Main' };
    assert.equal(shouldDryRunAction({ action, labels: [], env, live: true }), false);
  });

  test('without go: launches dry-run', () => {
    const action = { type: 'launch', agent: 'worker' };
    assert.equal(shouldDryRunAction({ action, labels: [], env, live: true }), true);
    assert.equal(launchAllowedByGoLabel({ labels: [], env }), false);
  });

  test('with go: launches allowed', () => {
    const action = { type: 'launch', agent: 'worker' };
    assert.equal(shouldDryRunAction({ action, labels: ['go'], env, live: true }), false);
  });
});
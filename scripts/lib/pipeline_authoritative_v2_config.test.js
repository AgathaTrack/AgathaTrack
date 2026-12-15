'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveOwnershipFromConfig,
  readAuthoritativePipelineConfig,
} = require('./pipeline_authoritative_v2_config');
const { evaluateDeliveryEligibility } = require('./pipeline_delivery_eligibility');

const ENGINE = ['pawpet-engine'];

test('authoritative mode ignores local dry-run (does not take legacy path)', () => {
  const o = resolveOwnershipFromConfig({
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    issueLabels: ['go'],
    env: { ISSUE_PIPELINE_V2: 'dry-run' },
  });
  assert.equal(o.ownership, 'live-v2');
  assert.equal(o.mode, 'on');
});

test('authoritative mode ignores local on upgrade when repo is off', () => {
  const o = resolveOwnershipFromConfig({
    authoritativeMode: 'off',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    issueLabels: [],
    env: { ISSUE_PIPELINE_V2: 'on' },
  });
  assert.equal(o.ownership, 'confirmed-legacy');
  assert.equal(o.mode, 'off');
});

test('unreadable authoritative config is unknown, not legacy', () => {
  const o = resolveOwnershipFromConfig({
    authoritativeMode: null,
    authoritativeModeReadable: false,
    scopeLabel: '',
    scopeReadable: true,
    issueLabels: [],
    env: { ISSUE_PIPELINE_V2: 'off' },
  });
  assert.equal(o.ownership, 'unknown');
  assert.equal(o.reason, 'config-unreadable');
});

test('incident 2997 regression: live-on plus local dry-run does not allow ship implement via legacy path', () => {
  const d = evaluateDeliveryEligibility({
    operation: 'implement',
    role: 'ship-orchestrator',
    stage: 'In analysis',
    labels: ['ship-issue', 'busy'],
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments: [],
    engineLogins: ENGINE,
    env: { ISSUE_PIPELINE_V2: 'dry-run' },
  });
  assert.equal(d.allowed, false);
  assert.notEqual(d.reason, 'legacy-path');
  assert.equal(d.ownership, 'live-v2');
});

test('readAuthoritativePipelineConfig: repo scope wins over local env when fetchVariable is used', async () => {
  const auth = await readAuthoritativePipelineConfig({
    env: { ISSUE_PIPELINE_V2: 'on', ISSUE_PIPELINE_V2_LABEL: 'local-only' },
    fetchVariable: async (name) => {
      if (name === 'ISSUE_PIPELINE_V2') return 'on';
      if (name === 'ISSUE_PIPELINE_V2_LABEL') return 'soak-repo';
      return '';
    },
  });
  assert.equal(auth.scopeLabel, 'soak-repo');
  assert.equal(auth.authoritativeModeReadable, true);
});
'use strict';

/**
 * Delivery-guard incident regression for #2997 / PR #3017 (fixture only).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateDeliveryEligibility } = require('./lib/pipeline_delivery_eligibility');
const { evaluateDeliveryMergeGuard } = require('./lib/babysit_merge_recheck_lib');

const ENGINE = ['pawpet-engine'];

test('ship orchestrator at In analysis: implement refused', () => {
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
  });
  assert.equal(d.allowed, false);
});

test('premature PR merge recheck refused at In analysis', () => {
  const pr = {
    number: 3017,
    title: 'Fix spinner',
    body: 'Refs #2997\n\nProse only.',
  };
  const guard = evaluateDeliveryMergeGuard({
    pr,
    evaluateForIssue: () =>
      evaluateDeliveryEligibility({
        operation: 'merge',
        role: 'ship-orchestrator',
        stage: 'In analysis',
        labels: ['ship-issue'],
        authoritativeMode: 'on',
        authoritativeModeReadable: true,
        scopeLabel: '',
        scopeReadable: true,
        comments: [],
        engineLogins: ENGINE,
      }),
  });
  assert.equal(guard.allowed, false);
});

test('Stage In Main without engine transition evidence is a reporting concern only in eligibility merge', () => {
  const d = evaluateDeliveryEligibility({
    operation: 'closeout',
    role: 'ship-orchestrator',
    stage: 'In Main',
    labels: ['ship-issue'],
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments: [],
    engineLogins: ENGINE,
    pull: { merged_at: '2026-12-14T20:22:00Z', body: 'Refs #2997', title: 't' },
    issueNumber: 2997,
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'orchestrator-forbidden');
});
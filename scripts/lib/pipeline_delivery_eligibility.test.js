'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateDeliveryEligibility, EXIT } = require('./pipeline_delivery_eligibility');
const { buildLaunchPending, buildLaunchRecord } = require('../issue_pipeline_v2_launch');
const { classifyMergeCloseoutEligibility } = require('./pipeline_delivery_closeout_evidence');

const ENGINE = ['pawpet-engine'];
const iso = (ms) => new Date(ms).toISOString();
const comment = (id, login, ms, body) => ({
  id,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(ms),
  body,
});

test('orchestrator refused implement at In analysis (PIPE-V2-D-CLOSE-003)', () => {
  const d = evaluateDeliveryEligibility({
    operation: 'implement',
    role: 'ship-orchestrator',
    stage: 'In analysis',
    labels: ['ship-issue', 'go'],
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments: [],
    engineLogins: ENGINE,
  });
  assert.equal(d.allowed, false);
  assert.equal(d.row, 'PIPE-V2-D-CLOSE-003');
});

test('mission.deliver.premature blocks mutations when flagged', () => {
  const d = evaluateDeliveryEligibility({
    operation: 'implement',
    role: 'delivery-worker',
    stage: 'In analysis',
    missionDeliverPremature: true,
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments: [],
    engineLogins: ENGINE,
    pipelineAgentId: 'cursor-a',
  });
  assert.equal(d.allowed, false);
  assert.equal(d.row, 'mission.deliver.premature');
});

test('worker without authority refused', () => {
  const d = evaluateDeliveryEligibility({
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'Ready',
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments: [],
    engineLogins: ENGINE,
    pipelineAgentId: 'cursor-a',
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'no-worker-authority');
});

test('confirmed delivery launch allows worker merge at Ready', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const comments = [
    comment(
      1,
      ENGINE[0],
      at,
      buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'babysit' }),
    ),
  ];
  const d = evaluateDeliveryEligibility({
    operation: 'merge',
    role: 'babysit-worker',
    stage: 'In progress',
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments,
    engineLogins: ENGINE,
    pipelineAgentId: 'cursor-a',
  });
  assert.equal(d.allowed, true);
});

test('launch-pending returns exit launch_pending for worker implement', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const comments = [
    comment(1, ENGINE[0], at, buildLaunchPending({ agent: 'cursor-a', purpose: 'delivery' })),
  ];
  const d = evaluateDeliveryEligibility({
    operation: 'implement',
    role: 'delivery-worker',
    stage: 'Ready',
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments,
    engineLogins: ENGINE,
    pipelineAgentId: 'cursor-a',
  });
  assert.equal(d.allowed, false);
  assert.equal(d.exitCode, EXIT.launch_pending);
  assert.equal(d.reason, 'launch-pending');
});

test('premature merge closeout refused without delivery launch before merge', () => {
  const mergedAt = '2026-12-14T20:22:00Z';
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: [],
      engineLogins: ENGINE,
      mergedAt,
      issueNumber: 2997,
    }),
    'confirmed-premature',
  );
  const d = evaluateDeliveryEligibility({
    operation: 'closeout',
    role: 'delivery-worker',
    stage: 'In Main',
    issueNumber: 2997,
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    comments: [],
    engineLogins: ENGINE,
    pipelineAgentId: 'cursor-a',
    pull: { merged_at: mergedAt, body: 'Refs #2997', title: 'Fix' },
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'premature-merge');
});

test('local ISSUE_PIPELINE_V2=off does not downgrade authoritative on', () => {
  const { resolveOwnershipFromConfig } = require('./pipeline_authoritative_v2_config');
  const o = resolveOwnershipFromConfig({
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    issueLabels: ['go'],
    env: { ISSUE_PIPELINE_V2: 'off' },
  });
  assert.equal(o.ownership, 'live-v2');
});
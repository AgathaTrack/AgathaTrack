'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateDeliveryEligibility, EXIT } = require('./pipeline_delivery_eligibility');
const { buildLaunchPending, buildLaunchRecord } = require('../issue_pipeline_v2_launch');
const { buildAatLaunch, buildAatRelaunch } = require('../issue_pipeline_v2_acceptance');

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

const closeoutInput = {
  operation: 'closeout',
  role: 'unidentified',
  stage: 'In Main',
  issueNumber: 2997,
  authoritativeMode: 'on',
  authoritativeModeReadable: true,
  scopeLabel: '',
  scopeReadable: true,
  comments: [],
  engineLogins: ENGINE,
  pull: { number: 3000, merged_at: '2026-12-14T20:22:00Z', body: 'Refs #2997', title: 'Fix' },
};

test('a merged PR closes out with no engine launch and no owner approval (D-014)', () => {
  const d = evaluateDeliveryEligibility(closeoutInput);
  assert.equal(d.allowed, true);
  assert.equal(d.reason, 'clear');
});

test('closeout ignores engine holds and still honours human holds (D-014)', () => {
  for (const blocked of ['stalled', 'launch-failed']) {
    assert.equal(evaluateDeliveryEligibility({ ...closeoutInput, blocked }).allowed, true, blocked);
  }
  for (const blocked of ['decision', 'question', 'paused', 'sensitive']) {
    assert.equal(evaluateDeliveryEligibility({ ...closeoutInput, blocked }).reason, `blocked-${blocked}`);
  }
  const merge = evaluateDeliveryEligibility({ ...closeoutInput, operation: 'merge', stage: 'In progress', blocked: 'stalled' });
  assert.equal(merge.reason, 'blocked-stalled');
});

const baseV2 = {
  authoritativeMode: 'on',
  authoritativeModeReadable: true,
  scopeLabel: '',
  scopeReadable: true,
  engineLogins: ENGINE,
  stage: 'In progress',
  comments: [],
};

function deliveryLaunchFor(agent, ms = Date.parse('2026-12-14T19:00:00Z')) {
  return [
    comment(
      1,
      ENGINE[0],
      ms,
      buildLaunchRecord({ runId: 'r1', agent, purpose: 'delivery' }),
    ),
  ];
}

test('A1–A3: unrecognised or unidentified role never passes merge/implement (review regression)', () => {
  const comments = deliveryLaunchFor('claude-a');
  for (const role of ['unidentified', 'anything']) {
    const merge = evaluateDeliveryEligibility({
      ...baseV2,
      operation: 'merge',
      role,
      comments,
    });
    assert.equal(merge.allowed, false, `merge role=${role}`);
    assert.equal(merge.reason, 'no-worker-authority');
    const implement = evaluateDeliveryEligibility({
      ...baseV2,
      operation: 'implement',
      role,
      comments,
    });
    assert.equal(implement.allowed, false, `implement role=${role}`);
  }
  const wrongAgent = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'implement',
    role: 'unidentified',
    pipelineAgentId: 'cursor-a',
    comments,
  });
  assert.equal(wrongAgent.allowed, false);
});

test('hand-driven light-plan: implement allowed without engine launch markers', () => {
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'implement',
    role: 'delivery-worker',
    stage: 'In progress',
    labels: ['light-plan', 'busy'],
    comments: [],
    issueNumber: 3207,
  });
  assert.equal(d.allowed, true);
  assert.equal(d.reason, 'clear');
});

test('light-plan phase PR into integration: merge allowed without engine launch markers', () => {
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'babysit-worker',
    stage: 'In progress',
    labels: ['light-plan', 'busy'],
    comments: [],
    pull: { number: 3211, base: { ref: 'cursor/issue-delivery-finish-integration-fe48' }, body: 'Refs #3207', title: 'phase' },
    issueNumber: 3207,
  });
  assert.equal(d.allowed, true);
  assert.equal(d.reason, 'clear');
});

test('A4: delivery-worker without pipelineAgentId refused', () => {
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'Ready',
    comments: deliveryLaunchFor('cursor-a'),
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'no-worker-authority');
});

test('B1: In Main implement requires aat-relaunch naming caller, not aat-launch alone', () => {
  const sha = 'a'.repeat(40);
  const comments = [
    ...deliveryLaunchFor('claude-a'),
    comment(
      2,
      ENGINE[0],
      Date.parse('2026-12-14T19:30:00Z'),
      buildAatLaunch({ mergeSha: sha, runId: 'r9', agent: 'claude-a' }),
    ),
  ];
  const blocked = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'implement',
    role: 'delivery-worker',
    stage: 'In Main',
    pipelineAgentId: 'claude-a',
    comments,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'in-main-without-remediation');
  const commentsWithRelaunch = [
    ...comments,
    comment(
      3,
      ENGINE[0],
      Date.parse('2026-12-14T20:00:00Z'),
      buildAatRelaunch({ mergeSha: sha, agent: 'claude-a', reason: 'implementation' }),
    ),
  ];
  const allowed = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'implement',
    role: 'delivery-worker',
    stage: 'In Main',
    pipelineAgentId: 'claude-a',
    comments: commentsWithRelaunch,
  });
  assert.equal(allowed.allowed, true);
});

test('superseded launch: earlier agent refused after newer launch for another agent', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const comments = [
    comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
    comment(2, ENGINE[0], t1, buildLaunchRecord({ runId: 'r2', agent: 'cursor-b', purpose: 'delivery' })),
  ];
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'Ready',
    pipelineAgentId: 'cursor-a',
    comments,
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'no-worker-authority');
});

test('v2:delivered after launch ends worker authority', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const comments = [
    comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
    comment(2, ENGINE[0], t1, '<!-- v2:delivered pr=99 -->\nFinished.'),
  ];
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'Ready',
    pipelineAgentId: 'cursor-a',
    comments,
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'no-worker-authority');
});

test('unidentified caller waits on issue-wide delivery launch-pending', () => {
  const comments = [
    comment(1, ENGINE[0], Date.parse('2026-12-14T19:00:00Z'), buildLaunchPending({ agent: 'claude-a' })),
  ];
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'implement',
    role: 'unidentified',
    stage: 'Ready',
    comments,
  });
  assert.equal(d.allowed, false);
  assert.equal(d.exitCode, EXIT.launch_pending);
});

test('authoritative on with unreadable scope fails closed to unknown ownership', () => {
  const { resolveOwnershipFromConfig } = require('./pipeline_authoritative_v2_config');
  const o = resolveOwnershipFromConfig({
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: null,
    scopeReadable: false,
    issueLabels: ['go'],
    env: {},
  });
  assert.equal(o.ownership, 'unknown');
  assert.equal(o.reason, 'scope-unreadable');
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

test('local ISSUE_PIPELINE_V2=dry-run does not downgrade authoritative on', () => {
  const { resolveOwnershipFromConfig } = require('./pipeline_authoritative_v2_config');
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

test('delivery-worker with purpose=delivery may merge at In progress without aat-remediation in purposeAllow (#3134)', () => {
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'In progress',
    pipelineAgentId: 'cursor-a',
    comments: deliveryLaunchFor('cursor-a'),
  });
  assert.equal(d.allowed, true);
});

test('aat-remediation-only worker refused at merge outside aat-only stage (#3134)', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const comments = [
    comment(
      1,
      ENGINE[0],
      at,
      buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'aat-remediation' }),
    ),
  ];
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'Ready',
    pipelineAgentId: 'cursor-a',
    comments,
  });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, 'no-worker-authority');
});

test('delivery-worker with purpose=resume may merge at In progress (#3134)', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const comments = [
    comment(
      1,
      ENGINE[0],
      at,
      buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'resume' }),
    ),
  ];
  const d = evaluateDeliveryEligibility({
    ...baseV2,
    operation: 'merge',
    role: 'delivery-worker',
    stage: 'In progress',
    pipelineAgentId: 'cursor-a',
    comments,
  });
  assert.equal(d.allowed, true);
});
test('a verification-only closeout launch cannot implement, maintain or merge a delivery PR', () => {
  for (const operation of ['implement', 'maintain-pr', 'merge']) {
    const d = evaluateDeliveryEligibility({
      operation, role: 'delivery-worker', stage: 'In progress',
      authoritativeMode: 'on', authoritativeModeReadable: true, scopeLabel: '', scopeReadable: true,
      engineLogins: ENGINE, pipelineAgentId: 'cursor-a',
      comments: [comment(1, ENGINE[0], Date.parse('2026-12-21T01:00:00Z'),
        buildLaunchRecord({ runId: 'run-closeout', agent: 'cursor-a', purpose: 'closeout' }))],
    });
    assert.equal(d.allowed, false);
    assert.equal(d.reason, 'no-worker-authority');
  }
});

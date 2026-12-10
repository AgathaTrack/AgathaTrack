'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { buildLaunchRecord } = require('../issue_pipeline_v2_launch');
const { buildShipLeaseMarker } = require('../issue_pipeline_v2_ship_lease');
const { commitOf } = require('../issue_pipeline_v2_secrets');
const { buildDoneComment } = require('../pipeline_verdict');
const {
  evaluateStartWorkClaim,
  callerContextFromEnv,
  buildForceOverrideComment,
  launchReportedDone,
} = require('./github_issue_workflow_claim');

const config = loadConfig();
const ENGINE = config.engine.logins;
const LIMITS = config.limits;
const NOW = Date.parse('2026-11-29T12:00:00Z');
const NONCE_A = 'aa'.repeat(16);
const NONCE_B = 'bb'.repeat(16);

function engineComment(body, created_at, login = ENGINE[0]) {
  return {
    id: Math.random(),
    user: { login },
    body,
    created_at,
    updated_at: created_at,
  };
}

function launchComment({ agent = 'cursor-b', purpose = 'delivery', nonce = null, at = '2026-11-29T10:00:00Z' }) {
  return engineComment(
    buildLaunchRecord({ runId: 'run-1', agent, purpose, nonce: nonce || undefined }),
    at,
  );
}

function shipLeaseComment({ lease, at = NOW - 5 * 60 * 1000 }) {
  const body = buildShipLeaseMarker({ lease, at: new Date(at).toISOString() });
  return {
    id: 9,
    user: { login: 'pawpet-bot' },
    body,
    created_at: new Date(at).toISOString(),
    updated_at: new Date(at).toISOString(),
  };
}

test('evaluateStartWorkClaim blocks foreign live launch', () => {
  const comments = [launchComment({ agent: 'cursor-b', purpose: 'delivery' })];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: 'Method: PR',
    labels: ['busy'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: { pipelineAgentId: 'claude-a', runNonceCommit: null },
  });
  assert.equal(result.ok, false);
  assert.equal(result.holder.kind, 'launch');
});

test('evaluateStartWorkClaim allows caller doorbell launch matched by commit', () => {
  const comments = [
    engineComment(
      buildLaunchRecord({ runId: 'run-door', agent: 'cursor-b', purpose: 'doorbell', stage: 'To do', nonce: NONCE_A }),
      '2026-11-29T10:00:00Z',
    ),
  ];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: '',
    labels: ['busy'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: { pipelineAgentId: null, runNonceCommit: commitOf(NONCE_A) },
  });
  assert.equal(result.ok, true);
});

test('evaluateStartWorkClaim allows caller engine delivery launch without commit', () => {
  const comments = [launchComment({ agent: 'claude-a', purpose: 'delivery', nonce: null })];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: 'Method: PR',
    labels: ['busy'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: { pipelineAgentId: 'claude-a', runNonceCommit: null },
  });
  assert.equal(result.ok, true);
});

test('evaluateStartWorkClaim allows busy after delivery launch with done handoff', () => {
  const launch = launchComment({ agent: 'claude-a', purpose: 'delivery', at: '2026-11-29T08:00:00Z' });
  const done = engineComment(
    buildDoneComment({ agentId: 'claude-a', nonce: NONCE_B, value: 'handoff' }),
    '2026-11-29T09:00:00Z',
    'pawpet-claude',
  );
  assert.equal(
    launchReportedDone(
      { kind: 'launch', purpose: 'delivery', agent: 'claude-a', at: Date.parse('2026-11-29T08:00:00Z') },
      { comments: [launch, done], config, engineLogins: ENGINE, limits: LIMITS },
    ),
    true,
  );
  const result = evaluateStartWorkClaim({
    comments: [launch, done],
    now: NOW,
    config,
    issueBody: 'Method: PR',
    labels: ['busy'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: { pipelineAgentId: 'cursor-b', runNonceCommit: null },
  });
  assert.equal(result.ok, true);
});

test('evaluateStartWorkClaim allows stale launch', () => {
  const comments = [launchComment({ at: '2026-11-20T08:00:00Z' })];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: 'Method: PR',
    labels: ['busy'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: callerContextFromEnv({ PIPELINE_AGENT_ID: 'claude-a' }),
  });
  assert.equal(result.ok, true);
});

test('evaluateStartWorkClaim blocks foreign fresh ship lease', () => {
  const comments = [shipLeaseComment({ lease: 'other-session' })];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: '',
    labels: ['ship-issue'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: callerContextFromEnv({}),
    leaseId: null,
  });
  assert.equal(result.ok, false);
  assert.equal(result.holder.kind, 'ship-lease');
});

test('evaluateStartWorkClaim allows ship child with matching lease-id', () => {
  const comments = [shipLeaseComment({ lease: 'my-bc-id' })];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: '',
    labels: ['ship-issue'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: callerContextFromEnv({}),
    leaseId: 'my-bc-id',
  });
  assert.equal(result.ok, true);
});

test('doorbell launch with verified edit claim is not a foreign holder', () => {
  const nonce = NONCE_B;
  const launch = engineComment(
    buildLaunchRecord({ runId: 'run-door', agent: 'cursor-b', purpose: 'doorbell', stage: 'In analysis', nonce }),
    '2026-11-29T08:00:00Z',
  );
  const claim = {
    id: 2,
    user: { login: 'pawpet-bot' },
    created_at: '2026-11-29T08:15:00Z',
    updated_at: '2026-11-29T08:15:00Z',
    body: `<!-- v2:claim agent=cursor-b kind=edit hash=${'h'.repeat(16)} commit=${commitOf(nonce)} -->`,
  };
  const comments = [launch, claim];
  const result = evaluateStartWorkClaim({
    comments,
    now: NOW,
    config,
    issueBody: '',
    labels: ['busy'],
    engineLogins: ENGINE,
    limits: LIMITS,
    caller: { pipelineAgentId: 'claude-a', runNonceCommit: null },
  });
  assert.equal(result.ok, true);
});

test('buildForceOverrideComment requires reason text', () => {
  assert.throws(() => buildForceOverrideComment(''), /--reason/);
  assert.match(buildForceOverrideComment('recovery after crash'), /start-work:force/);
});
test('evaluateStartWorkClaim refuses a replayed wake whose own ship lease was released (#2905)', () => {
  const at = new Date(NOW - 5 * 60 * 1000).toISOString();
  const comments = [{
    id: 9,
    user: { login: 'pawpet-bot' },
    created_at: at,
    updated_at: at,
    body: buildShipLeaseMarker({ lease: 'my-bc-id', at, next: 'released' }),
  }];
  const base = { comments, now: NOW, config: {}, issueBody: '', labels: [], stage: 'In progress', engineLogins: [], limits: {}, caller: 'x' };
  const refused = evaluateStartWorkClaim({ ...base, leaseId: 'my-bc-id' });
  assert.equal(refused.ok, false);
  assert.equal(refused.holder.kind, 'ship-lease-released');
  assert.equal(evaluateStartWorkClaim({ ...base, leaseId: 'fresh-id' }).ok, true);
  assert.equal(evaluateStartWorkClaim({ ...base, leaseId: 'my-bc-id', force: true }).ok, true);
});

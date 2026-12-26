'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_LAUNCH_PURPOSE,
  findWorkerAuthority,
  findPendingWorkerLaunch,
  isSupersededOrFailedDeliveryLaunch,
} = require('./pipeline_delivery_worker_evidence');
const { buildLaunchRecord, buildLaunchFailed, buildLaunchPending } = require('../issue_pipeline_v2_launch');

const ENGINE = ['pawpet-engine'];
const iso = (ms) => new Date(ms).toISOString();
const comment = (id, login, ms, body) => ({
  id,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(ms),
  body,
});

const baseCtx = {
  engineLogins: ENGINE,
  pipelineAgentId: 'cursor-a',
  purposeAllow: [DEFAULT_LAUNCH_PURPOSE, 'babysit', 'closeout', 'resume'].filter(Boolean),
};

test('accepts aat-relaunch when default launch purpose is allowed', () => {
  const launchAt = Date.parse('2026-12-14T18:00:00Z');
  const relaunchAt = Date.parse('2026-12-14T20:00:00Z');
  const agent = baseCtx.pipelineAgentId;
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(
        1,
        ENGINE[0],
        launchAt,
        buildLaunchRecord({
          runId: 'r-old',
          agent,
          purpose: /purpose=(\w+)/.exec(buildLaunchRecord({ runId: 'p', agent: 'p' }))?.[1],
        }),
      ),
      comment(
        2,
        ENGINE[0],
        relaunchAt,
        `<!-- v2:aat-relaunch merge=abc reason=implementation agent=${agent} -->\nRelaunch.`,
      ),
    ],
  });
  assert.ok(auth);
  assert.equal(auth.kind, 'aat-remediation');
  assert.equal(auth.at, relaunchAt);
});

test('accepts purpose=delivery engine launch without AAT relaunch', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], at, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
    ],
  });
  assert.ok(auth);
  assert.equal(auth.kind, 'launch');
  assert.equal(auth.record.agent, 'cursor-a');
  assert.equal(auth.at, at);
});

test('accepts v=2 delivery launch records from the engine tick', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const body =
    '<!-- v2:launch v=2 run=run-abc agent=cursor-a purpose=delivery stage=Ready -->\nStarted delivery run.';
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [comment(1, ENGINE[0], at, body)],
  });
  assert.ok(auth);
  assert.equal(auth.kind, 'launch');
});

test('refuses when pipelineAgentId mismatches the newest delivery launch', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    pipelineAgentId: 'cursor-b',
    comments: [
      comment(1, ENGINE[0], at, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
    ],
  });
  assert.equal(auth, null);
});

test('refuses after a newer delivery launch for another agent (superseded)', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      comment(2, ENGINE[0], t1, buildLaunchRecord({ runId: 'r2', agent: 'cursor-b', purpose: 'delivery' })),
    ],
  });
  assert.equal(auth, null);
});

test('refuses when the newest record is launch-failed for this agent', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      comment(2, ENGINE[0], t1, buildLaunchFailed({ agent: 'cursor-a', reason: 'api error' })),
    ],
  });
  assert.equal(auth, null);
});

test('refuses after v2:delivered ends the delivery run', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      comment(2, ENGINE[0], t1, '<!-- v2:delivered pr=99 -->\nFinished.'),
    ],
  });
  assert.equal(auth, null);
});

test('refuses after done-complete verdict for this agent', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      comment(
        2,
        ENGINE[0],
        t1,
        '<!-- v2:verdict agent=cursor-a nonce=abc123 kind=done value=complete -->\nDone.',
      ),
    ],
  });
  assert.equal(auth, null);
});

test('a PR-bearing completion (pr=) ends worker authority like a bare completion (PIPE-V2-D-3106-002)', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      comment(
        2,
        ENGINE[0],
        t1,
        '<!-- v2:verdict agent=cursor-a nonce=abc123 kind=done value=complete pr=3150 -->\nDone.',
      ),
    ],
  });
  assert.equal(auth, null);
});

test('resume ok supersedes an older launch for the same agent', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:30:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' })),
      comment(2, ENGINE[0], t1, '<!-- v2:resume agent=cursor-a ok=1 -->\nResumed.'),
    ],
  });
  assert.ok(auth);
  assert.equal(auth.kind, 'resume');
  assert.equal(auth.at, t1);
});

test('babysit launch does not satisfy delivery-only purposeAllow', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const auth = findWorkerAuthority({
    ...baseCtx,
    purposeAllow: ['delivery'],
    comments: [
      comment(1, ENGINE[0], at, buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'babysit' })),
    ],
  });
  assert.equal(auth, null);
});

test('findPendingWorkerLaunch returns newest launch-pending for caller', () => {
  const at = Date.parse('2026-12-14T19:00:00Z');
  const pending = findPendingWorkerLaunch({
    comments: [comment(1, ENGINE[0], at, buildLaunchPending({ agent: 'cursor-a', purpose: 'delivery' }))],
    engineLogins: ENGINE,
    pipelineAgentId: 'cursor-a',
    purposes: ['delivery'],
  });
  assert.ok(pending);
  assert.equal(pending.kind, 'launch-pending');
});

test('aat-relaunch without companion launch is superseded by another agent delivery launch', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T19:00:00Z');
  const agent = 'cursor-a';
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, `<!-- v2:aat-relaunch merge=abc reason=implementation agent=${agent} run=r0 -->`),
      comment(2, ENGINE[0], t1, buildLaunchRecord({ runId: 'r2', agent: 'cursor-b', purpose: 'delivery' })),
    ],
  });
  assert.equal(auth, null);
});

test('aat-relaunch authority ends when a failure marker follows the start', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const t1 = Date.parse('2026-12-14T18:30:00Z');
  const agent = 'cursor-a';
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [
      comment(1, ENGINE[0], t0, `<!-- v2:aat-relaunch merge=abc reason=implementation agent=${agent} -->`),
      comment(
        2,
        ENGINE[0],
        t1,
        `<!-- v2:aat-relaunch merge=abc reason=implementation agent=${agent} failed=1 -->`,
      ),
    ],
  });
  assert.equal(auth, null);
});

test('aat-relaunch without run= still authorizes the worker while pending', () => {
  const t0 = Date.parse('2026-12-14T18:00:00Z');
  const agent = 'cursor-a';
  const auth = findWorkerAuthority({
    ...baseCtx,
    comments: [comment(1, ENGINE[0], t0, `<!-- v2:aat-relaunch merge=abc reason=implementation agent=${agent} -->`)],
  });
  assert.ok(auth);
  assert.equal(auth.kind, 'aat-remediation');
});

test('isSupersededOrFailedDeliveryLaunch treats launch-failed as stale', () => {
  const latest = { kind: 'launch-failed', agent: 'cursor-a' };
  assert.equal(isSupersededOrFailedDeliveryLaunch(latest), true);
  assert.equal(isSupersededOrFailedDeliveryLaunch({ kind: 'launch', agent: 'cursor-a' }), false);
  assert.equal(isSupersededOrFailedDeliveryLaunch(null), true);
});
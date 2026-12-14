'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { commitOf } = require('./issue_pipeline_v2_secrets');
const {
  buildLaunchPendingV2,
  buildLaunchConfirmedV2,
  buildLaunchFailedV2,
  resolveDoorbellLifecycles,
} = require('./issue_pipeline_v2_doorbell_launch');

const ENGINE = ['pawpet-engine'];
const NONCE = 'cd'.repeat(16);
const COMMIT = commitOf(NONCE);

const c = (body, created, updated = created) => ({
  user: { login: ENGINE[0] },
  created_at: new Date(created).toISOString(),
  updated_at: new Date(updated).toISOString(),
  body,
});

test('confirmed lifecycle exposes startedAt and confirmedAt', () => {
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const t1 = Date.parse('2026-12-01T10:01:20Z');
  const life = resolveDoorbellLifecycles({
    comments: [
      c(buildLaunchPendingV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }), t0),
      c(buildLaunchConfirmedV2({ runId: 'r1', agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }), t1),
    ],
    engineLogins: ENGINE,
  }).get(COMMIT);
  assert.equal(life.state, 'confirmed');
  assert.equal(life.startedAt, t0);
  assert.equal(life.confirmedAt, t1);
});

test('edited confirmation fails closed', () => {
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const t1 = Date.parse('2026-12-01T10:01:20Z');
  const life = resolveDoorbellLifecycles({
    comments: [
      c(buildLaunchPendingV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }), t0),
      c(buildLaunchConfirmedV2({ runId: 'r1', agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }), t1, t1 + 1000),
    ],
    engineLogins: ENGINE,
  }).get(COMMIT);
  assert.equal(life.state, 'invalid');
});

test('failure invalidates confirmation regardless of order', () => {
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const map = resolveDoorbellLifecycles({
    comments: [
      c(buildLaunchPendingV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }), t0),
      c(buildLaunchConfirmedV2({ runId: 'r1', agent: 'cursor-a', stage: 'In analysis', nonce: NONCE }), t0 + 1000),
      c(buildLaunchFailedV2({ agent: 'cursor-a', stage: 'In analysis', nonce: NONCE, reason: 'model-rejected' }), t0 + 2000),
    ],
    engineLogins: ENGINE,
  });
  assert.equal(map.get(COMMIT).state, 'failed');
});
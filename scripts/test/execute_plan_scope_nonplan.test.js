'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateNonPlanForbidden,
  forbiddenGateMode,
  nonPlanInfrastructureOutcome,
} = require('../lib/execute_plan_scope_nonplan');

test('nonPlanInfrastructureOutcome enforce fails closed', () => {
  const out = nonPlanInfrastructureOutcome('file list', new Error('boom'), 'enforce');
  assert.deepEqual([out.conclusion, out.title], ['failure', 'error']);
});

test('nonPlanInfrastructureOutcome report-only stays green', () => {
  const out = nonPlanInfrastructureOutcome('config', new Error('missing'), 'report-only');
  assert.deepEqual([out.conclusion, out.title], ['success', 'error-advisory']);
});

test('evaluateNonPlanForbidden owner ack clears violations', () => {
  const ack = { id: 1, state: 'APPROVED', commit_id: 'sha', user: { login: 'KanopeeKa' } };
  const ev = evaluateNonPlanForbidden({
    files: ['db/migrations/a.sql'],
    scopeAckReview: ack,
    mode: 'enforce',
    owners: ['KanopeeKa'],
  });
  assert.deepEqual([ev.conclusion, ev.title], ['success', 'ok']);
  assert.match(ev.summary, /owner-approved/);
});

test('forbiddenGateMode: unset or empty is report-only, anything unrecognised enforces', () => {
  const prev = process.env.FORBIDDEN_GATE_MODE;
  try {
    delete process.env.FORBIDDEN_GATE_MODE;
    assert.equal(forbiddenGateMode(), 'report-only');
    for (const [raw, want] of [
      ['', 'report-only'], ['report-only', 'report-only'], ['enforce', 'enforce'], ['enforced', 'enforce'], ['Report', 'enforce'],
    ]) {
      process.env.FORBIDDEN_GATE_MODE = raw;
      assert.equal(forbiddenGateMode(), want, `value ${JSON.stringify(raw)}`);
    }
  } finally {
    if (prev === undefined) delete process.env.FORBIDDEN_GATE_MODE;
    else process.env.FORBIDDEN_GATE_MODE = prev;
  }
});

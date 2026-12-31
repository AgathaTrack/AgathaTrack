#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const script = path.join(__dirname, 'assert-uat-gates.sh');

function runGates(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uat-migrate-gates-'));
  const outFile = path.join(dir, 'out');
  try {
    execFileSync('bash', [script], {
      env: {
        ...process.env,
        GITHUB_STEP_SUMMARY: '/dev/null',
        GITHUB_OUTPUT: outFile,
        DEPLOY_RESULT: 'success',
        SMOKE_RESULT: 'success',
        BUILD_RESULT: 'success',
        ...env,
      },
      encoding: 'utf8',
    });
    return { ok: true, outputs: fs.readFileSync(outFile, 'utf8') };
  } catch (err) {
    return {
      ok: false,
      status: err.status,
      outputs: fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '',
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('assert-uat-gates migrate: 0 pending passes', () => {
  const r = runGates({
    MIGRATE_STATUS_COLLECTED: 'true',
    MIGRATE_PENDING_COUNT: '0',
  });
  assert.equal(r.ok, true);
});

test('assert-uat-gates migrate: 2 pending fails', () => {
  const r = runGates({
    MIGRATE_STATUS_COLLECTED: 'true',
    MIGRATE_PENDING_COUNT: '2',
    MIGRATE_AUTO_APPLIED: 'false',
  });
  assert.equal(r.ok, false);
});

test('assert-uat-gates migrate: pending after auto-migrate still fails', () => {
  const r = runGates({
    MIGRATE_STATUS_COLLECTED: 'true',
    MIGRATE_PENDING_COUNT: '2',
    MIGRATE_AUTO_APPLIED: 'true',
  });
  assert.equal(r.ok, false);
  assert.match(r.outputs, /gate_failure_class=code/);
});

test('assert-uat-gates migrate: unknown with collected fails', () => {
  const r = runGates({
    MIGRATE_STATUS_COLLECTED: 'true',
    MIGRATE_PENDING_COUNT: 'unknown',
  });
  assert.equal(r.ok, false);
});

test('assert-uat-gates migrate: not collected skips', () => {
  const r = runGates({
    MIGRATE_STATUS_COLLECTED: 'false',
    MIGRATE_PENDING_COUNT: 'unknown',
  });
  assert.equal(r.ok, true);
  assert.match(r.outputs, /gate_failure_class=none/);
});
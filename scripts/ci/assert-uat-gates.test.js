#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const script = path.join(__dirname, 'assert-uat-gates.sh');

function runGates(env, expectFail = false) {
  const outFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'uat-gates-')), 'out');
  try {
    const out = execFileSync('bash', [script], {
      env: {
        ...process.env,
        GITHUB_STEP_SUMMARY: '/dev/null',
        GITHUB_OUTPUT: outFile,
        DEPLOY_RESULT: 'success',
        BUILD_RESULT: 'success',
        ...env,
      },
      encoding: 'utf8',
    });
    const outputs = fs.readFileSync(outFile, 'utf8');
    if (expectFail) assert.fail('expected non-zero exit');
    return { out, outputs };
  } catch (err) {
    const outputs = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
    if (!expectFail) throw err;
    return { status: err.status, outputs, out: String(err.stdout || '') };
  } finally {
    try {
      fs.rmSync(path.dirname(outFile), { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

test('assert-uat-gates: ssh_proof_missing smoke failure is infra_only', () => {
  const { status, outputs } = runGates(
    {
      SMOKE_RESULT: 'failure',
      SMOKE_FAILURE_KIND: 'ssh_proof_missing',
    },
    true,
  );
  assert.equal(status, 1);
  assert.match(outputs, /gate_failure_class=infra_only/);
});

test('assert-uat-gates: waf smoke failure stays infra_only', () => {
  const { outputs } = runGates({
    SMOKE_RESULT: 'failure',
    SMOKE_FAILURE_KIND: 'waf',
  }, true);
  assert.match(outputs, /gate_failure_class=infra_only/);
});

test('assert-uat-gates: unknown health failure stays code', () => {
  const { outputs } = runGates(
    {
      SMOKE_RESULT: 'failure',
      SMOKE_FAILURE_KIND: 'unknown',
    },
    true,
  );
  assert.match(outputs, /gate_failure_class=code/);
});
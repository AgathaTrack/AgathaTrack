#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');

const script = path.join(__dirname, 'assert-uat-pre-smoke-proof.sh');

function runProof(env, expectFail = false) {
  try {
  const out = execFileSync('bash', [script], {
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });
    if (expectFail) assert.fail('expected non-zero exit');
    return out;
  } catch (err) {
    if (!expectFail) throw err;
    return { status: err.status, stdout: String(err.stdout || ''), stderr: String(err.stderr || '') };
  }
}

test('assert-uat-pre-smoke-proof: verified proofs pass', () => {
  const out = runProof({
    PRE_SMOKE_OK: 'true',
    DEPLOY_VERIFICATION: 'verified',
    SSH_PROOFS_OK: 'true',
  });
  assert.match(out, /Deploy proofs verified/);
  assert.doesNotMatch(out, /UNVERIFIED/);
});

test('assert-uat-pre-smoke-proof: enforced missing proof fails', () => {
  const err = runProof(
    {
      PRE_SMOKE_OK: 'false',
      DEPLOY_VERIFICATION: 'unverified',
      SSH_PROOFS_OK: 'false',
    },
    true,
  );
  assert.equal(err.status, 1);
  assert.match(err.stdout + err.stderr, /Smoke blocked/);
});

test('assert-uat-pre-smoke-proof: empty pre_smoke_ok fails', () => {
  const err = runProof(
    {
      PRE_SMOKE_OK: '',
      DEPLOY_VERIFICATION: 'unverified',
      SSH_PROOFS_OK: 'false',
    },
    true,
  );
  assert.equal(err.status, 1);
});

test('assert-uat-pre-smoke-proof: skipped proofs pass with UNVERIFIED warning', () => {
  const out = runProof({
    PRE_SMOKE_OK: 'true',
    DEPLOY_VERIFICATION: 'unverified',
    SSH_PROOFS_OK: 'skipped',
  });
  assert.match(out, /UNVERIFIED/);
  assert.doesNotMatch(out, /Deploy proofs OK/);
  assert.doesNotMatch(out, /Deploy proofs verified/);
});
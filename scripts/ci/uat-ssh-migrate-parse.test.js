#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');

const stateTest = path.join(__dirname, 'test-uat-deploy-state-migrate.sh');
const parseLib = path.join(__dirname, 'uat-migrate-status-parse.lib.sh');

function parseStatus(output) {
  const out = execFileSync(
    'bash',
    [
      '-c',
      'set -euo pipefail; source "$UAT_MIGRATE_PARSE_LIB"; migrate_status_collected=false; migrate_pending_count=unknown; uat_migrate_apply_status_output "$1"; printf "%s %s" "$migrate_status_collected" "$migrate_pending_count"',
      'bash',
      output,
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, UAT_MIGRATE_PARSE_LIB: parseLib },
    },
  ).trim();
  return out.split(/\s+/);
}

test('uat migrate parse: 110 applied, 0 pending → 0', () => {
  const [collected, pending] = parseStatus('Migration ledger\\n110 applied, 0 pending.');
  assert.equal(collected, 'true');
  assert.equal(pending, '0');
});

test('uat migrate parse: 108 applied, 2 pending → 2', () => {
  const [collected, pending] = parseStatus('108 applied, 2 pending.');
  assert.equal(collected, 'true');
  assert.equal(pending, '2');
});

test('uat migrate parse: missing line → unknown', () => {
  const [collected, pending] = parseStatus('no summary here');
  assert.equal(collected, 'true');
  assert.equal(pending, 'unknown');
});

test('prepare-uat-ssh-remote bundles migrate parser for remote deploy', () => {
  const prepare = path.join(__dirname, 'prepare-uat-ssh-remote.sh');
  const bundle = path.join(__dirname, '../../.ci-uat-ssh-remote.sh');
  execFileSync('bash', [prepare], { cwd: path.join(__dirname, '../..') });
  const contents = require('fs').readFileSync(bundle, 'utf8');
  assert.match(contents, /uat_migrate_apply_status_output/);
});

test('uat deploy state: migrate fields survive post-restart state write', () => {
  const out = execFileSync('bash', [stateTest], { encoding: 'utf8' });
  assert.match(out, /migrate state integration OK/);
});
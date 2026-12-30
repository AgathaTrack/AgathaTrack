#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const path = require('path');

const stateTest = path.join(__dirname, 'test-uat-deploy-state-migrate.sh');

const parseSnippet = `
set -euo pipefail
migrate_status_collected=false
migrate_pending_count=unknown
migrate_status_out="$1"
migrate_status_collected=true
parsed_pending="$(
  printf '%s\\n' "\${migrate_status_out}" \\
    | grep -Eo '[0-9]+ applied, [0-9]+ pending\\.' \\
    | tail -1 \\
    | sed -E 's/.*, ([0-9]+) pending\\./\\1/' || true
)"
if [[ "\${parsed_pending}" =~ ^[0-9]+$ ]]; then
  migrate_pending_count="\${parsed_pending}"
else
  migrate_pending_count=unknown
fi
printf '%s %s' "\${migrate_status_collected}" "\${migrate_pending_count}"
`;

function parseStatus(output) {
  const out = execFileSync('bash', ['-c', parseSnippet, 'bash', output], { encoding: 'utf8' }).trim();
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

test('uat deploy state: migrate fields survive post-restart state write', () => {
  const out = execFileSync('bash', [stateTest], { encoding: 'utf8' });
  assert.match(out, /migrate state integration OK/);
});
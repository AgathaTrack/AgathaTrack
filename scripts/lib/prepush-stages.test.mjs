#!/usr/bin/env node
// Tests for the staged, resumable pre-push.sh: stage list, dry-run resume,
// status (DIED detection) and the internal --run-stage guard.
// Runs against a temp state dir; never runs a real stage.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(REPO_ROOT, 'scripts/pre-push.sh');

function run(args, { stateDir, env = {} } = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, PREPUSH_STATE_DIR: stateDir, ...env },
  });
}

function tmpState() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-stages-'));
}

test('--list-stages prints the stages in order, with one entry per Flutter shard', () => {
  const r = run(['--list-stages']);
  assert.equal(r.status, 0, r.stderr);
  const names = r.stdout.trim().split('\n');
  assert.equal(names[0], 'governance');
  assert.ok(names.indexOf('server') > names.indexOf('governance'));
  assert.ok(names.includes('flutter-analyze'));
  assert.ok(names.some((n) => n.startsWith('flutter-shard:')));
  assert.equal(names.at(-1), 'format');
});

test('--stage with an unknown name exits 2 without running anything', () => {
  const r = run(['--stage', 'no-such-stage'], { stateDir: tmpState() });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown stage/);
});

test('--run-stage refuses to run without the parent lock', () => {
  const r = run(['--run-stage', 'governance'], { stateDir: tmpState(), env: { PREPUSH_PARENT_LOCK: '' } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /internal/);
});

test('--status reports DIED when the recorded process is gone and no exit was written', () => {
  const dir = tmpState();
  fs.writeFileSync(
    path.join(dir, 'last-run'),
    ['pid=999999', 'sha=abc', 'updated=2026-12-11T00:00:00Z', 'stage=server', 'status=running'].join('\n') + '\n',
  );
  const r = run(['--status'], { stateDir: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /DIED: pid 999999 is gone/);
  assert.match(r.stdout, /last stage: server/);
});

test('--status reports RUNNING while the recorded process is alive', () => {
  const dir = tmpState();
  fs.writeFileSync(
    path.join(dir, 'last-run'),
    [`pid=${process.pid}`, 'sha=abc', 'stage=governance', 'status=running'].join('\n') + '\n',
  );
  const r = run(['--status'], { stateDir: dir });
  assert.match(r.stdout, /RUNNING: pid \d+, stage governance/);
});

test('--resume --dry-run skips a stage whose pass marker matches the current tree, runs the rest', () => {
  const dir = tmpState();
  const fp = run(['--print-fingerprint'], { stateDir: dir }).stdout.trim();
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).stdout.trim();
  fs.mkdirSync(path.join(dir, sha));
  fs.writeFileSync(path.join(dir, sha, 'governance.pass'), `fp=${fp} seconds=3\n`);
  const r = run(['--resume', '--dry-run'], { stateDir: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /skip {2}governance/);
  assert.match(r.stdout, /run {3}server/);
});

test('--resume --dry-run reruns a stage whose marker was written for a different tree', () => {
  const dir = tmpState();
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).stdout.trim();
  fs.mkdirSync(path.join(dir, sha));
  fs.writeFileSync(path.join(dir, sha, 'governance.pass'), 'fp=0000000000000000 seconds=3\n');
  const r = run(['--resume', '--dry-run', '--stage', 'governance'], { stateDir: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /run {3}governance/);
});

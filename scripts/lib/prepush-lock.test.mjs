#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOCK_HELPER = path.join(REPO_ROOT, 'scripts/lib/prepush-lock.sh');

function runHolder(lockDir, holdMs) {
  return spawnSync(
    'bash',
    [
      '-c',
      `source "${LOCK_HELPER}"; PREPUSH_REPO_ROOT="${REPO_ROOT}" PREPUSH_LOCK_DIR="${lockDir}" prepush_acquire_lock; sleep ${holdMs}`,
    ],
    { encoding: 'utf8', timeout: holdMs + 15_000 },
  );
}

function tryAcquire(lockDir) {
  return spawnSync(
    'bash',
    [
      '-c',
      `source "${LOCK_HELPER}"; PREPUSH_REPO_ROOT="${REPO_ROOT}" PREPUSH_LOCK_DIR="${lockDir}" prepush_acquire_lock`,
    ],
    { encoding: 'utf8', timeout: 10_000 },
  );
}

test('prepush lock rejects a second concurrent holder', async () => {
  const lockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-lock-test-'));
  const holdSecs = 15;
  const holder = spawn(
    'bash',
    [
      '-c',
      `source "${LOCK_HELPER}"; PREPUSH_REPO_ROOT="${REPO_ROOT}" PREPUSH_LOCK_DIR="${lockDir}" prepush_acquire_lock; sleep ${holdSecs}`,
    ],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 300));

  const second = tryAcquire(lockDir);
  assert.equal(second.status, 2, second.stdout + second.stderr);
  assert.match(second.stderr, /already running|lock busy/i);

  holder.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 100));
});
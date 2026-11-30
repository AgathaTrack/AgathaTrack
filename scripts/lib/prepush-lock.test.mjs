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

function tryAcquire(lockDir) {
  return spawnSync(
    'bash',
    [
      '-c',
      `source "${LOCK_HELPER}"; PREPUSH_REPO_ROOT="${REPO_ROOT}" PREPUSH_LOCK_DIR="${lockDir}" prepush_acquire_lock`,
    ],
    { encoding: 'utf8',
      timeout: 10_000 },
  );
}

async function waitForPidFile(lockDir, timeoutMs = 5000) {
  const pidFile = path.join(lockDir, 'pid');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(pidFile)) {
      const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          return pid;
        } catch {
          /* holder not ready yet */
        }
      }
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`pid file not ready under ${lockDir} within ${timeoutMs}ms`);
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
    { stdio: 'ignore', detached: true },
  );
  holder.unref();

  await waitForPidFile(lockDir);

  const second = tryAcquire(lockDir);
  assert.equal(second.status, 2, second.stdout + second.stderr);
  assert.match(second.stderr, /already running|lock busy/i);

  try {
    process.kill(holder.pid, 'SIGTERM');
  } catch {
    /* already exited */
  }
  await new Promise((r) => setTimeout(r, 100));
});
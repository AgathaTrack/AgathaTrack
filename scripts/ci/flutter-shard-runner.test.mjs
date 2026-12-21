import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { chunk, parseReport, planRun, toRelative, unprovenFiles } from './flutter-shard-runner.mjs';
import { formatLcov, parseLcov } from './lcov-merge.mjs';

const ev = (o) => JSON.stringify(o);
const suite = (id, file) => ev({ type: 'suite', suite: { id, path: `/w/repo/flutter_app/${file}` } });
const root = (suiteID, testCount) => ev({ type: 'group', group: { id: 100 + suiteID, suiteID, parentID: null, testCount } });
const start = (id, suiteID) => ev({ type: 'testStart', test: { id, suiteID, name: `t${id}` } });
const done = (testID, result = 'success', hidden = false) => ev({ type: 'testDone', testID, result, hidden, skipped: false });

test('toRelative strips everything up to flutter_app/', () => {
  assert.equal(toRelative('/home/x/AgathaCheck/flutter_app/test/a_test.dart'), 'test/a_test.dart');
});

test('parseReport marks passed, failed and incomplete suites', () => {
  const text = [
    suite(0, 'test/pass_test.dart'), root(0, 2), start(1, 0), done(1, 'success', true), start(2, 0), done(2), start(3, 0), done(3),
    suite(1, 'test/fail_test.dart'), root(1, 1), start(4, 1), done(4, 'failure'),
    suite(2, 'test/crash_test.dart'), root(2, 3), start(5, 2), done(5),
    suite(3, 'test/load_error_test.dart'), start(6, 3), ev({ type: 'error', testID: 6, error: 'segfault' }), done(6, 'error', true),
  ].join('\n');
  const report = parseReport(text);
  const files = ['test/pass_test.dart', 'test/fail_test.dart', 'test/crash_test.dart', 'test/load_error_test.dart', 'test/never_test.dart'];
  assert.deepEqual(unprovenFiles(files, report), [
    'test/fail_test.dart',
    'test/crash_test.dart',
    'test/load_error_test.dart',
    'test/never_test.dart',
  ]);
});

test('chunk splits evenly with a remainder', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('lcov merge sums hits and recomputes LF/LH', () => {
  const merged = new Map();
  parseLcov('SF:lib/a.dart\nDA:1,0\nDA:2,1\nLF:2\nLH:1\nend_of_record\n', merged);
  parseLcov('SF:lib/a.dart\nDA:1,3\nDA:3,0\nend_of_record\nSF:lib/b.dart\nDA:5,2\nend_of_record\n', merged);
  assert.equal(
    formatLcov(merged),
    'SF:lib/a.dart\nDA:1,3\nDA:2,1\nDA:3,0\nLF:3\nLH:2\nend_of_record\nSF:lib/b.dart\nDA:5,2\nLF:1\nLH:1\nend_of_record\n',
  );
});

test('planRun runs per-file roots alone and batches the rest', () => {
  const files = ['test/core/a_test.dart', 'test/features/auth/b_test.dart', 'test/features/sharing/c_test.dart', 'test/features/auth/d_test.dart'];
  assert.deepEqual(planRun(files, ['test/features/auth'], 10), {
    perFile: ['test/features/auth/b_test.dart', 'test/features/auth/d_test.dart'],
    batches: [['test/core/a_test.dart', 'test/features/sharing/c_test.dart']],
  });
  assert.deepEqual(planRun(['test/core/a_test.dart'], [], 10), { perFile: [], batches: [['test/core/a_test.dart']] });
});

// End to end on the real manifest, with a stand-in `flutter` that records its arguments.

const RUNNER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'flutter-shard-runner.mjs');

function runShard(shard, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shard-runner-'));
  const log = path.join(dir, 'calls.log');
  const fake = path.join(dir, 'flutter');
  // Logs one line per call; writes the --coverage-path file when asked, as flutter does.
  fs.writeFileSync(
    fake,
    `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "${log}"\nfor a in "$@"; do case "$a" in --coverage-path=*) printf 'SF:lib/a.dart\\nDA:1,1\\nend_of_record\\n' > "\${a#--coverage-path=}" ;; esac; done\nexit 0\n`,
    { mode: 0o755 },
  );
  // Keep the checkout's coverage/ and the CI step summary untouched.
  const childEnv = { ...process.env, FLUTTER_BIN: fake, FLUTTER_SHARD_COVERAGE_DIR: path.join(dir, 'coverage'), ...env };
  delete childEnv.GITHUB_STEP_SUMMARY;
  const res = spawnSync('node', [RUNNER, shard], { env: childEnv, encoding: 'utf8' });
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [];
  return { status: res.status, stdout: res.stdout, calls, covDir: path.join(dir, 'coverage') };
}

test('subprocess runs leave the checkout coverage/ alone', () => {
  const real = path.join(path.dirname(RUNNER), '..', '..', 'flutter_app', 'coverage', 'sentinel.txt');
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, 'keep\n');
  try {
    runShard('auth', {});
    assert.ok(fs.existsSync(real), 'flutter_app/coverage was not wiped');
  } finally {
    fs.rmSync(real, { force: true });
  }
});

test('coverage off: one batch per shard, no --coverage, per-file roots batched', () => {
  const r = runShard('auth', { FLUTTER_SHARD_COVERAGE: '0' });
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.calls.length, 1, 'auth (a per-file root) runs as a single batch');
  assert.doesNotMatch(r.calls[0], /--coverage/);
  assert.match(r.stdout, /coverage off/);
});

test('coverage on (CI default): auth files run one per process with --coverage', () => {
  const r = runShard('auth', {});
  assert.equal(r.status, 0, r.stdout);
  assert.ok(r.calls.length > 1, 'per-file isolation kept');
  assert.ok(r.calls.every((c) => c.includes('--coverage')));
  assert.ok(fs.existsSync(path.join(r.covDir, 'lcov.auth.info')), 'lcov written to the isolated dir');
});

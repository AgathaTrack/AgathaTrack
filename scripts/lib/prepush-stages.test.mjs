#!/usr/bin/env node
// Execution-level regression tests for scripts/pre-push.sh (staged, resumable runner).
// Each test builds a throwaway git repo with the REAL runner, lock library and stage definitions.
// Only the stage bodies are replaced (appended overrides), so list, prerequisites, locking,
// process groups, state and checkpoints all run for real. No real gate runs here.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COPY = [
  'scripts/pre-push.sh',
  'scripts/lib/prepush-lock.sh',
  'scripts/lib/prepush-stage-defs.sh',
  'scripts/lib/prepush-pass-stamp.sh',
  'scripts/flutter-sdk.sh',
];

// Stage bodies and prerequisites for the test repo. Behaviour is driven by flag files in the repo
// (created before a run, so they do not change the fingerprint during it):
//   fail-<stage>    the stage exits 1           slow-<stage>   the stage sleeps 3 s
//   spawn-<stage>   the stage leaves a child running (its pid goes to TEST_RUNS_LOG.child)
//   mutate-<stage>  the stage edits mutated.txt, which is a deliberate worktree change
//   envdump         the stage writes its PGPORT to TEST_RUNS_LOG.env
// Logs go outside the repository, so they do not count as worktree changes.
const OVERRIDES = `
run_stage_body() {
  local n="\${1//:/_}"
  echo "$1" >> "$TEST_RUNS_LOG"
  if [[ -f "spawn-$n" ]]; then (sleep 60 & echo $! > "$TEST_RUNS_LOG.child"; sleep 60); fi
  if [[ -f "slow-$n" ]]; then sleep 3; fi
  if [[ -f "mutate-$n" ]]; then echo "x" >> mutated.txt; fi
  if [[ -f "envdump" ]]; then echo "PGPORT=\${PGPORT-unset}" > "$TEST_RUNS_LOG.env"; fi
  if [[ -f "fail-$n" ]]; then return 1; fi
  return 0
}
stage_prereqs() {
  case "$1" in
    server) echo postgres ;;
    *) : ;;
  esac
}
`;

const SHARDS_STUB = `
import fs from 'node:fs';
if (fs.existsSync('shards-fail')) { console.error('manifest unreadable'); process.exit(3); }
if (fs.existsSync('shards-empty')) { process.exit(0); }
console.log('alpha');
console.log('beta');
`;

const CLEAN = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(PG|PREPUSH_)/.test(k)),
);

function git(cwd, args) {
  const r = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...CLEAN, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
  });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

const RUNS = new Map(); // repo -> log file outside the repo

function makeRepo() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-run-')));
  RUNS.set(dir, path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-logs-')), 'runs.log'));
  git(dir, ['init', '-q']);
  for (const rel of COPY) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, rel), path.join(dir, rel));
  }
  fs.mkdirSync(path.join(dir, 'scripts/ci'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts/ci/flutter-shards.mjs'), SHARDS_STUB);
  fs.appendFileSync(path.join(dir, 'scripts/lib/prepush-stage-defs.sh'), OVERRIDES);
  fs.writeFileSync(path.join(dir, 'README.md'), 'x\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'init']);
  return dir;
}

function runner(repo, args, env = {}) {
  return spawnSync('bash', ['scripts/pre-push.sh', ...args], {
    cwd: repo,
    encoding: 'utf8',
    timeout: 120_000,
    env: { ...CLEAN, TEST_RUNS_LOG: RUNS.get(repo), ...env },
  });
}

function stateFile(repo) {
  const r = runner(repo, ['--state-dir']);
  return path.join(r.stdout.trim(), 'last-run');
}

function markerFile(repo, stage) {
  const sha = git(repo, ['rev-parse', 'HEAD']).trim();
  const dir = path.join(runner(repo, ['--state-dir']).stdout.trim(), sha);
  return path.join(dir, `${stage.replace(/:/g, '__')}.pass`);
}

function runsLog(repo) {
  const f = RUNS.get(repo);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : [];
}

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function openPort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port, close: () => srv.close() }));
  });
}

async function waitFor(pred, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pred()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}


test('--list-stages prints the real stage order with one entry per Flutter shard', () => {
  const repo = makeRepo();
  const r = runner(repo, ['--list-stages']);
  assert.equal(r.status, 0, r.stderr);
  const names = r.stdout.trim().split('\n');
  assert.deepEqual(names.slice(0, 5), ['governance', 'server', 'pipeline', 'flutter-codegen', 'flutter-analyze']);
  assert.deepEqual(names.slice(5, 7), ['flutter-shard:alpha', 'flutter-shard:beta']);
  assert.equal(names.at(-1), 'format');
});

test('stage discovery fails closed: unreadable or empty shard manifest runs nothing', () => {
  for (const marker of ['shards-fail', 'shards-empty']) {
    const repo = makeRepo();
    fs.writeFileSync(path.join(repo, marker), '');
    const list = runner(repo, ['--list-stages']);
    assert.equal(list.status, 3, `${marker}: ${list.stderr}`);
    assert.equal(list.stdout.trim(), '', 'no partial stage list is printed');
    const full = runner(repo, []);
    assert.equal(full.status, 3, `${marker}: full run must refuse`);
    assert.deepEqual(runsLog(repo), [], 'no stage body ran');
    assert.equal(fs.existsSync(stateFile(repo)), false, 'no run record is written before the lock');
  }
});

test('regression: a failed rerun invalidates the older pass marker and is never skipped by --resume', () => {
  const repo = makeRepo();
  assert.equal(runner(repo, ['--stage', 'pipeline']).status, 0);
  assert.ok(fs.existsSync(markerFile(repo, 'pipeline')), 'pass marker written');
  fs.writeFileSync(path.join(repo, 'fail-pipeline'), '');
  const failed = runner(repo, ['--stage', 'pipeline']);
  assert.equal(failed.status, 1);
  assert.equal(fs.existsSync(markerFile(repo, 'pipeline')), false, 'the old marker is gone once the attempt starts');
  fs.rmSync(path.join(repo, 'fail-pipeline'));
  const resumed = runner(repo, ['--resume', '--stage', 'pipeline']);
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.doesNotMatch(resumed.stdout, /skip pipeline/);
  assert.deepEqual(runsLog(repo), ['pipeline', 'pipeline', 'pipeline'], 'the stage really ran three times');
});

test('regression: an interrupted rerun (runner SIGKILLed mid-stage) leaves no marker, the orphan keeps the lock, and status says ORPHAN then DIED', async () => {
  const repo = makeRepo();
  assert.equal(runner(repo, ['--stage', 'pipeline']).status, 0);
  fs.writeFileSync(path.join(repo, 'slow-pipeline'), '');
  const child = spawn('bash', ['scripts/pre-push.sh', '--stage', 'pipeline'], { cwd: repo, env: { ...CLEAN, TEST_RUNS_LOG: RUNS.get(repo) }, stdio: 'ignore' });
  assert.ok(await waitFor(() => fs.existsSync(stateFile(repo)) && /status=running/.test(fs.readFileSync(stateFile(repo), 'utf8'))));
  assert.equal(fs.existsSync(markerFile(repo, 'pipeline')), false, 'marker removed as the rerun began');
  const runnerPid = Number(/runner_pid=(\d+)/.exec(fs.readFileSync(stateFile(repo), 'utf8'))[1]);
  process.kill(runnerPid, 'SIGKILL');
  await new Promise((r) => child.on('exit', r));
  const orphanStatus = runner(repo, ['--status']).stdout;
  assert.match(orphanStatus, /ORPHAN: runner \d+ is gone/);
  assert.match(orphanStatus, /lock: held/);
  const blocked = runner(repo, ['--stage', 'pipeline'], { PREPUSH_LOCK_WAIT_SEC: '0' });
  assert.equal(blocked.status, 2, 'a second run is refused while the orphan holds the lock');
  assert.ok(await waitFor(() => /lock: free/.test(runner(repo, ['--status']).stdout), 20_000), 'orphan ends and frees the lock');
  assert.match(runner(repo, ['--status']).stdout, /DIED|RESULT/);
  assert.equal(fs.existsSync(markerFile(repo, 'pipeline')), false);
  const resumed = runner(repo, ['--resume', '--stage', 'pipeline']);
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.doesNotMatch(resumed.stdout, /skip pipeline/);
});

test('timeout: the stage process group, including its children, is ended and the run fails with 124', () => {
  const repo = makeRepo();
  fs.writeFileSync(path.join(repo, 'spawn-pipeline'), '');
  const started = Date.now();
  const r = runner(repo, ['--stage', 'pipeline'], { PREPUSH_STAGE_TIMEOUT: '2' });
  assert.equal(r.status, 124, r.stderr);
  assert.ok(Date.now() - started < 60_000, 'the run ended well before the stage would have finished');
  const childPid = Number(fs.readFileSync(`${RUNS.get(repo)}.child`, 'utf8').trim());
  const st = spawnSync('ps', ['-o', 'stat=', '-p', String(childPid)], { encoding: 'utf8' }).stdout.trim();
  assert.ok(st === '' || st.startsWith('Z'), `stage child ${childPid} must be gone or a zombie, state was "${st}"`);
  assert.match(fs.readFileSync(stateFile(repo), 'utf8'), /status=failed/);
});

test('timeout uses no external timeout binary (a fake one on PATH is never invoked)', () => {
  const repo = makeRepo();
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-bin-'));
  fs.writeFileSync(path.join(bin, 'timeout'), `#!/bin/sh\ntouch "${path.join(repo, 'used-timeout')}"\nexit 99\n`, { mode: 0o755 });
  const r = runner(repo, ['--stage', 'pipeline'], { PATH: `${bin}:${CLEAN.PATH}` });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(repo, 'used-timeout')), false);
});

test('a run record is trusted as RUNNING only when the recorded process is the same live process (PID reuse and zombies)', () => {
  const repo = makeRepo();
  const sd = runner(repo, ['--state-dir']).stdout.trim();
  fs.mkdirSync(sd, { recursive: true });
  const live = spawnSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8' }).stdout.trim();
  const write = (start) => fs.writeFileSync(path.join(sd, 'last-run'),
    `runner_pid=${process.pid}\nrunner_start=${start}\nsha=x\nfp=x\nsuite=single\nstatus=running\nstage=pipeline\nstage_pgid=\n`);
  write('Mon Jan  1 00:00:00 1990');
  assert.doesNotMatch(runner(repo, ['--status']).stdout, /RUNNING/, 'a reused pid is not our runner');
  assert.match(runner(repo, ['--status']).stdout, /DIED/);
  write(live);
  assert.match(runner(repo, ['--status']).stdout, /RUNNING: runner pid/);
});

test('mutating stage: its result is not checkpointed, a full run refuses to record full-suite success', async () => {
  const repo = makeRepo();
  const { port, close } = await openPort();
  try {
  fs.writeFileSync(path.join(repo, 'mutate-pipeline'), '');
  const single = runner(repo, ['--stage', 'pipeline']);
  assert.equal(single.status, 0, single.stderr);
  assert.match(single.stderr, /changed the worktree; it is not checkpointed/);
  assert.equal(fs.existsSync(markerFile(repo, 'pipeline')), false, 'no marker for a mutating stage');
  const full = runner(repo, [], { PGHOST: '127.0.0.1', PGPORT: String(port) });
  assert.equal(full.status, 4, full.stderr);
  assert.match(full.stderr, /full-suite NOT recorded/);
  assert.equal(fs.existsSync(path.join(path.dirname(markerFile(repo, 'pipeline')), 'full-suite.pass')), false);
  } finally {
    close();
  }
});

test('checkpoints follow HEAD, the diff and the environment; --dry-run takes no lock and writes nothing', () => {
  const repo = makeRepo();
  assert.equal(runner(repo, ['--stage', 'pipeline']).status, 0);
  assert.equal(runner(repo, ['--resume', '--dry-run']).stdout.includes('skip  pipeline'), true);
  fs.writeFileSync(path.join(repo, 'README.md'), 'changed\n');
  assert.match(runner(repo, ['--resume', '--dry-run', '--stage', 'pipeline']).stdout, /run   pipeline/, 'an edit invalidates the marker');
  fs.writeFileSync(path.join(repo, 'README.md'), 'x\n');
  assert.match(runner(repo, ['--resume', '--dry-run', '--stage', 'pipeline']).stdout, /skip  pipeline/);
  fs.mkdirSync(path.join(repo, 'server'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'server/.env'), 'PGPORT=5999\n');
  assert.match(runner(repo, ['--resume', '--dry-run', '--stage', 'pipeline']).stdout, /run   pipeline/, 'server/.env changes invalidate the marker');
  const before = fs.readFileSync(stateFile(repo), 'utf8');
  runner(repo, ['--resume', '--dry-run']);
  assert.equal(fs.readFileSync(stateFile(repo), 'utf8'), before, 'dry run wrote no run record');
});

test('full run records FULL-SUITE success only when every stage passed; --stage never does', async () => {
  const repo = makeRepo();
  const { port, close } = await openPort();
  try {
    // The PG environment is part of the fingerprint, so the single run must use the same one.
    const pgEnv = { PGHOST: '127.0.0.1', PGPORT: String(port) };
    const single = runner(repo, ['--stage', 'pipeline'], pgEnv);
    assert.match(single.stdout, /SINGLE-STAGE PASSED: pipeline/);
    assert.doesNotMatch(single.stdout, /FULL-SUITE/);
    const full = runner(repo, ['--resume'], pgEnv);
    assert.equal(full.status, 0, full.stderr);
    assert.match(full.stdout, /FULL-SUITE PASSED/);
    assert.match(full.stdout, /skip pipeline/, 'the checkpointed stage was skipped, not rerun');
    assert.ok(fs.existsSync(path.join(path.dirname(markerFile(repo, 'pipeline')), 'full-suite.pass')));
    assert.match(runner(repo, ['--status']).stdout, /full-suite: passed on /);
  } finally {
    close();
  }
});

test('PREPUSH_SCHEMA_CHECK is part of the tree fingerprint, so --resume never reuses a marker across it', () => {
  const repo = makeRepo();
  const plain = runner(repo, ['--print-fingerprint']).stdout.trim();
  const schema = runner(repo, ['--print-fingerprint'], { PREPUSH_SCHEMA_CHECK: '1' }).stdout.trim();
  assert.ok(plain && schema);
  assert.notEqual(plain, schema);
});

test('a full-suite pass also writes the changed-files pass record babysit+ reads (one record)', async () => {
  const repo = makeRepo();
  git(repo, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  const { port, close } = await openPort();
  try {
    const full = runner(repo, [], { PGHOST: '127.0.0.1', PGPORT: String(port) });
    assert.equal(full.status, 0, full.stderr);
    assert.match(full.stdout, /Recorded pass for /);
    const sha = git(repo, ['rev-parse', 'HEAD']).trim();
    const record = fs.readFileSync(path.join(repo, '.git', 'prepush-pass', sha), 'utf8');
    assert.match(record, new RegExp(`^merge_base=${sha}$`, 'm'));
  } finally {
    close();
  }
});

test('postgres precedence: process env beats server/.env, server/.env beats the default, and no PG* variable is exported', async () => {
  const repo = makeRepo();
  const { port, close } = await openPort();
  try {
    fs.mkdirSync(path.join(repo, 'server'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'server/.env'), `PGHOST=127.0.0.1\nPGPORT=${port}\n`);
    fs.writeFileSync(path.join(repo, 'envdump'), '');
    const fromFile = runner(repo, ['--stage', 'server'], {});
    assert.equal(fromFile.status, 0, fromFile.stderr);
    assert.equal(fs.readFileSync(`${RUNS.get(repo)}.env`, 'utf8').trim(), 'PGPORT=unset', 'the runner does not export PGPORT');
    const closed = await freePort();
    const envWins = runner(repo, ['--stage', 'server'], { PGHOST: '127.0.0.1', PGPORT: String(closed) });
    assert.equal(envWins.status, 3, 'the process env value is used, so the closed port fails the prerequisite');
    assert.match(envWins.stderr, new RegExp(`127.0.0.1:${closed}`));
    assert.match(fs.readFileSync(stateFile(repo), 'utf8'), /stage=preflight[\s\S]*status=failed|status=failed[\s\S]*stage=preflight/);
  } finally {
    close();
  }
});

test('--run-stage is internal: refused without the runner holding the lock', () => {
  const repo = makeRepo();
  const r = runner(repo, ['--run-stage', 'pipeline']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /internal/);
  assert.deepEqual(runsLog(repo), []);
});

test('a linked worktree gets its own run record and markers', () => {
  const repo = makeRepo();
  const wt = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-')), 'second');
  git(repo, ['worktree', 'add', '-q', '--detach', wt]);
  assert.notEqual(runner(repo, ['--state-dir']).stdout.trim(), runner(wt, ['--state-dir']).stdout.trim());
  assert.equal(runner(repo, ['--stage', 'pipeline']).status, 0);
  assert.match(runner(wt, ['--status']).stdout, /no run recorded/);
});

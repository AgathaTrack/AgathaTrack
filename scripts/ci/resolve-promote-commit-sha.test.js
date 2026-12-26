'use strict';
// UAT promotion hand-offs: Pre-UAT run → tested commit → promotable? → tag → deploy (AEC-D-019).
// Runs the real scripts against a stub `gh` and a throwaway git remote.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SHA = 'eec1971c46e485e72c772a8e9c009a17a6e8f1e2';
const OLD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uat-promote-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Runs a script; a stub `gh` applies the script's own --jq filter to `artifacts`. */
function run(t, script, { env = {}, artifacts = [], cwd = ROOT } = {}) {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'artifacts.json'), JSON.stringify({ artifacts }));
  fs.writeFileSync(path.join(dir, 'gh'), `#!/usr/bin/env bash\n[[ "$1" == api && "$3" == --jq ]] || exit 9\njq -r "$4" "${dir}/artifacts.json"\n`, { mode: 0o755 });
  // The deploy script's tag-job lookup calls the API through node: stub it as "not skipped".
  fs.writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const out = path.join(dir, 'output');
  fs.writeFileSync(out, '');
  const res = spawnSync('bash', [path.join(__dirname, script)], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 't',
      GITHUB_OUTPUT: out,
      ...env,
    },
  });
  const outputs = Object.fromEntries(fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1)];
  }));
  return { status: res.status, stderr: res.stderr, outputs };
}

const artifact = (name, created_at = '2026-12-26T14:00:00Z') => ({ name, created_at });

test('promote uses the tested commit recorded by the newest attempt', (t) => {
  const res = run(t, 'resolve-promote-commit-sha.sh', {
    env: { PRE_UAT_RUN_ID: '1' },
    artifacts: [
      artifact(`pre-uat-tested-${SHA}`, '2026-12-26T15:00:00Z'),
      artifact(`web-build-${OLD}`, '2026-12-26T16:00:00Z'),
      artifact(`pre-uat-tested-${OLD}`, '2026-12-26T14:00:00Z'),
    ],
  });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.outputs.commit_sha, SHA);
});

test('promote fails closed when the run recorded no tested commit', (t) => {
  const res = run(t, 'resolve-promote-commit-sha.sh', { env: { PRE_UAT_RUN_ID: '1' }, artifacts: [artifact(`web-build-${SHA}`)] });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /no pre-uat-tested/);
  assert.equal(res.outputs.commit_sha, undefined);
});

const deployEnv = { EVENT_NAME: 'workflow_run', WORKFLOW_RUN_ID: '2', WORKFLOW_RUN_CONCLUSION: 'success' };

test('deploy takes the tag from the promote run manifest', (t) => {
  const res = run(t, 'resolve-uat-deploy-trigger.sh', {
    env: { ...deployEnv },
    artifacts: [artifact('promotion-manifest-uat-261226-3216')],
  });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.outputs.proceed, 'true');
  assert.equal(res.outputs.deploy_ref, 'uat-261226-3216');
});

test('deploy fails loudly when a promote run has no manifest, and skips a promote that did not succeed', (t) => {
  assert.equal(run(t, 'resolve-uat-deploy-trigger.sh', { env: { ...deployEnv } }).status, 1);
  const skipped = run(t, 'resolve-uat-deploy-trigger.sh', { env: { ...deployEnv, WORKFLOW_RUN_CONCLUSION: 'skipped' } });
  assert.equal(skipped.status, 0);
  assert.equal(skipped.outputs.proceed, 'false');
});

/** Remote with main = c0..c3 and a side commit; returns a full clone and the SHAs. */
function repo(t) {
  const dir = tmp(t);
  const origin = path.join(dir, 'origin');
  const git = (...args) => execFileSync('git', ['-C', origin, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', origin]);
  const commits = [0, 1, 2, 3].map((n) => {
    git('commit', '-q', '--allow-empty', '-m', `c${n}`);
    return git('rev-parse', 'HEAD');
  });
  git('checkout', '-q', '-b', 'side', commits[0]);
  git('commit', '-q', '--allow-empty', '-m', 'side');
  const side = git('rev-parse', 'HEAD');
  git('checkout', '-q', 'main');
  const clone = path.join(dir, 'clone');
  execFileSync('git', ['clone', '-q', origin, clone]);
  const tag = (name, sha) => git('tag', '-a', name, '-m', name, sha);
  const check = (sha) => run(t, 'check-uat-promotable.sh', { cwd: clone, env: { TESTED_SHA: sha } });
  return { commits, side, tag, check, origin, dir };
}

test('a green commit is promotable after main moved on, when UAT is older', (t) => {
  const { commits, tag, check } = repo(t);
  tag('uat-261226-1', commits[0]);
  const res = check(commits[1]);
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(res.outputs, { promotion_status: 'ok', promotion_block_reason: '' });
  assert.equal(check(commits[3]).outputs.promotion_status, 'ok');
});

test('a commit older than a uat tag is blocked, even when the tag was pushed after the clone', (t) => {
  const { commits, tag, check } = repo(t);
  tag('uat-261226-2', commits[2]);
  assert.deepEqual(check(commits[1]).outputs, { promotion_status: 'blocked', promotion_block_reason: 'older_than_uat_tag' });
  // The tagged commit itself stays ok: promote-uat-tag.sh reports already_promoted.
  assert.equal(check(commits[2]).outputs.promotion_status, 'ok');
});

test('a commit that is not on main is blocked', (t) => {
  const { side, check } = repo(t);
  assert.equal(check(side).outputs.promotion_block_reason, 'commit_not_on_main');
  assert.equal(check(OLD).outputs.promotion_block_reason, 'commit_not_on_main');
});

test('a shallow checkout is refused instead of guessing', (t) => {
  const { origin, dir, commits } = repo(t);
  const shallow = path.join(dir, 'shallow');
  execFileSync('git', ['clone', '-q', '--depth=1', `file://${origin}`, shallow]);
  const res = run(t, 'check-uat-promotable.sh', { cwd: shallow, env: { TESTED_SHA: commits[3] } });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /full history/);
});

test('workflow contract: Pre-UAT records the tested commit, and promote and deploy never use head_sha', () => {
  const wf = (name) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', name), 'utf8');
  const gate = wf('pre-uat-e2e.yml').split('  gate-summary:')[1];
  assert.match(gate, /name: pre-uat-tested-\$\{\{ needs\.resolve-commit\.outputs\.test_sha \}\}/);
  assert.doesNotMatch(gate, /origin\/main/);
  const promote = wf('promote-uat.yml');
  assert.match(promote, /fetch-depth: 0[\s\S]*check-uat-promotable\.sh/);
  // The manual (workflow_dispatch) path must run the same guard, not just the workflow_run path.
  const manual = promote.split('  validate-inputs:')[1].split('  promote-tag:')[0];
  assert.match(manual, /fetch-depth: 0[\s\S]*check-uat-promotable\.sh/);
  assert.doesNotMatch(promote, /workflow_run\.head_sha/);
  assert.doesNotMatch(wf('deploy-uat.yml'), /workflow_run\.head_sha/);
});

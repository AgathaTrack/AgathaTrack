#!/usr/bin/env node
// Pass record for pre-push-changed.sh: one record per clean head SHA, read by universal_babysit.sh.
// Run: node --test scripts/lib/prepush-pass-stamp.test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HELPER = path.join(REPO_ROOT, 'scripts/lib/prepush-pass-stamp.sh');
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
};

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' }).trim();
}

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-pass-'));
  git(dir, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', 'a.txt');
  git(dir, 'commit', '-q', '-m', 'a');
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return dir;
}

function helper(cwd, fn) {
  const env = { ...GIT_ENV };
  delete env.PREPUSH_PASS_DIR;
  return spawnSync('bash', ['-c', `source "${HELPER}"; ${fn}`], { cwd, env, encoding: 'utf8' }).status;
}

// What pre-push-changed.sh does: record for the SHA it started on, with the merge-base it used.
const RECORD = 'prepush_pass_record "$(git rev-parse HEAD)" "$(prepush_pass_merge_base)"';

function commitFile(dir, file) {
  fs.writeFileSync(path.join(dir, file), `${file}\n`);
  git(dir, 'add', file);
  git(dir, 'commit', '-q', '-m', file);
}

test('no record: not valid', () => {
  const dir = makeRepo();
  assert.equal(helper(dir, 'prepush_pass_valid'), 1);
});

test('record on a clean tree is valid for the same SHA, stored under the git dir', () => {
  const dir = makeRepo();
  assert.equal(helper(dir, RECORD), 0);
  assert.equal(helper(dir, 'prepush_pass_valid'), 0);
  const sha = git(dir, 'rev-parse', 'HEAD');
  assert.ok(fs.existsSync(path.join(dir, '.git', 'prepush-pass', sha)));
  assert.equal(git(dir, 'status', '--porcelain'), '', 'record must not dirty the worktree');
});

test('a new commit invalidates the record', () => {
  const dir = makeRepo();
  assert.equal(helper(dir, RECORD), 0);
  commitFile(dir, 'b.txt');
  assert.equal(helper(dir, 'prepush_pass_valid'), 1);
});

test('HEAD moved during the run: the commit that landed is not recorded', () => {
  const dir = makeRepo();
  const started = git(dir, 'rev-parse', 'HEAD');
  commitFile(dir, 'b.txt');
  assert.equal(helper(dir, `prepush_pass_record ${started} "$(prepush_pass_merge_base)"`), 1);
  assert.equal(fs.existsSync(path.join(dir, '.git', 'prepush-pass')), false);
  assert.equal(helper(dir, 'prepush_pass_valid'), 1);
});

test('merge-base changed for the same HEAD: the record is not trusted', () => {
  const dir = makeRepo();
  commitFile(dir, 'b.txt');
  const head = git(dir, 'rev-parse', 'HEAD');
  assert.equal(helper(dir, RECORD), 0);
  assert.equal(helper(dir, 'prepush_pass_valid'), 0);
  // origin/main rewritten onto an unrelated history: same HEAD, different gate scope.
  git(dir, 'checkout', '-q', '--orphan', 'other');
  commitFile(dir, 'c.txt');
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(dir, 'checkout', '-q', head);
  assert.equal(helper(dir, 'prepush_pass_valid'), 1);
});

test('unstaged or staged changes: no record written and an existing record is not trusted', () => {
  const dir = makeRepo();
  assert.equal(helper(dir, RECORD), 0);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'changed\n');
  assert.equal(helper(dir, 'prepush_pass_valid'), 1, 'unstaged change');
  git(dir, 'add', 'a.txt');
  assert.equal(helper(dir, 'prepush_pass_valid'), 1, 'staged change');

  const fresh = makeRepo();
  fs.writeFileSync(path.join(fresh, 'a.txt'), 'dirty\n');
  assert.equal(helper(fresh, RECORD), 1);
  assert.equal(fs.existsSync(path.join(fresh, '.git', 'prepush-pass')), false);
});

test('untracked files are not gate input and do not block the record', () => {
  const dir = makeRepo();
  fs.writeFileSync(path.join(dir, 'scratch.log'), 'x\n');
  assert.equal(helper(dir, RECORD), 0);
  assert.equal(helper(dir, 'prepush_pass_valid'), 0);
});

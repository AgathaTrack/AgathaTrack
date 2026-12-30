'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkoutFreshness } = require('./pipeline_checkout_freshness');

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'freshness-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = (cwd) => (args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  const origin = path.join(dir, 'origin');
  const clone = path.join(dir, 'clone');
  fs.mkdirSync(origin);
  const git = at(origin);
  const commit = (file) => {
    fs.mkdirSync(path.dirname(path.join(origin, file)), { recursive: true });
    fs.appendFileSync(path.join(origin, file), 'x\n');
    git(['add', '.']);
    assert.equal(git(['commit', '-qm', file]).status, 0);
  };
  git(['init', '-q', '-b', 'main']);
  commit('scripts/a.js');
  assert.equal(at(dir)(['clone', '-q', origin, clone]).status, 0);
  return { origin, commit, git: at(clone) };
}

test('a checkout is stale only when main has newer pipeline scripts', (t) => {
  const { commit, git } = sandbox(t);
  assert.deepEqual(checkoutFreshness({ git }), { status: 'fresh', missing: 0 });
  commit('docs/a.md');
  assert.equal(checkoutFreshness({ git }).status, 'fresh');
  commit('scripts/a.js');
  assert.deepEqual(checkoutFreshness({ git }), { status: 'stale', missing: 1 });
  git(['checkout', '-q', '--detach', 'origin/main']);
  assert.equal(checkoutFreshness({ git }).status, 'fresh');
});

test('a failed fetch is unverified, but a known newer main is still stale', (t) => {
  const { origin, commit, git } = sandbox(t);
  commit('scripts/a.js');
  git(['fetch', '-q', 'origin']);
  fs.rmSync(origin, { recursive: true });
  assert.equal(checkoutFreshness({ git }).status, 'stale');
  git(['checkout', '-q', '--detach', 'origin/main']);
  assert.equal(checkoutFreshness({ git }).status, 'unverified');
  assert.equal(checkoutFreshness({ git: () => ({ status: null, stdout: '' }) }).status, 'unverified');
});

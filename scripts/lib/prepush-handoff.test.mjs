#!/usr/bin/env node
// pre-push-changed.sh full-scope hand-off: a FORCE_FULL diff execs pre-push.sh with the lock released,
// passes PREPUSH_SCHEMA_CHECK=1 for schema paths, and returns the delegate's exit status.
// The real pre-push-changed.sh and its libraries run in a throwaway repo; pre-push.sh and the Flutter
// SDK helper are stubs. Run: node --test scripts/lib/prepush-handoff.test.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COPY = [
  'scripts/pre-push-changed.sh',
  'scripts/ci/ci-scope-lib.sh',
  'scripts/ci/check-ci-loop-label.mjs',
  'scripts/lib/prepush-lock.sh',
  'scripts/lib/prepush-governance.sh',
  'scripts/db/lib/resolve-schema-merge-base.sh',
  'scripts/check_ui_touch_reminder.sh',
];
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
};

// The delegate records what it saw: whether the pre-push lock is free and the schema flag.
const STUB_PREPUSH = `#!/usr/bin/env bash
lock="$(git rev-parse --path-format=absolute --git-common-dir)/prepush.lock.d/flock"
if ( exec 8<>"$lock"; flock -n 8 ); then echo "lock=free" > "$HANDOFF_LOG"; else echo "lock=held" > "$HANDOFF_LOG"; fi
echo "schema=\${PREPUSH_SCHEMA_CHECK:-unset}" >> "$HANDOFF_LOG"
exit 7
`;

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function write(root, rel, text, mode) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text, mode ? { mode } : undefined);
}

/** A feature branch one commit ahead of origin/main, touching `changedPath`. */
function makeRepo(changedPath) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-handoff-'));
  const origin = path.join(root, 'origin.git');
  const work = path.join(root, 'work');
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main', work);
  git(work, 'remote', 'add', 'origin', origin);
  for (const rel of COPY) write(work, rel, fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'), 0o755);
  write(work, 'scripts/flutter-sdk.sh', 'agatha_flutter_use() { :; }\nagatha_flutter_verify() { :; }\n');
  write(work, 'scripts/pre-push.sh', STUB_PREPUSH, 0o755);
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'base');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'checkout', '-q', '-b', 'feature');
  write(work, changedPath, 'change\n');
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'change');
  const bin = path.join(root, 'bin');
  write(bin, 'gh', '#!/usr/bin/env bash\nexit 1\n', 0o755); // ci-loop guard is fail-open without gh
  return { work, bin, log: path.join(root, 'handoff.log') };
}

function runChanged(fx) {
  return spawnSync('bash', ['scripts/pre-push-changed.sh'], {
    cwd: fx.work,
    env: { ...GIT_ENV, PATH: `${fx.bin}:${process.env.PATH}`, HANDOFF_LOG: fx.log },
    encoding: 'utf8',
    timeout: 60_000,
  });
}

test('full-scope diff hands off to pre-push.sh with the lock released and returns its exit status', () => {
  const fx = makeRepo('.github/workflows/x.yml');
  const r = runChanged(fx);
  assert.match(r.stdout, /Full scope.*handing off to \.\/scripts\/pre-push\.sh/);
  assert.equal(r.status, 7, `the delegate's exit status is returned\n${r.stdout}\n${r.stderr}`);
  const log = fs.readFileSync(fx.log, 'utf8');
  assert.match(log, /^lock=free$/m, 'pre-push.sh can take the shared lock');
  assert.match(log, /^schema=unset$/m, 'no schema check without schema paths');
});

test('a schema path passes PREPUSH_SCHEMA_CHECK=1 to the delegate', () => {
  const fx = makeRepo('db/migrations/001_x.sql');
  const r = runChanged(fx);
  assert.equal(r.status, 7, `${r.stdout}\n${r.stderr}`);
  assert.match(fs.readFileSync(fx.log, 'utf8'), /^schema=1$/m);
});

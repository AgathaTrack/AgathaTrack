#!/usr/bin/env node
/**
 * GH-04a regression tests for scripts/universal_babysit.sh and scripts/babysit_sync_base.sh failure handling.
 *
 * The real scripts run against throwaway git repos (origin is a local bare repo) with a fake `gh` on PATH.
 * Run: node --test scripts/universal_babysit.test.js
 */

const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const SCRIPTS = __dirname;
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
};

/** Fake gh: pr view --json comments (bodies text, as `--jq` prints), pr view --jq (tsv), pr view (JSON), pr comment. */
const FAKE_GH = `#!/usr/bin/env bash
echo "gh $*" >> "$GH_LOG"
case "$*" in
  *"pr view"*"--json comments"*) cat "$GH_COMMENTS" ;;
  *"pr comment"*) n=$(ls "$GH_BODY_DIR" | wc -l); cat > "$GH_BODY_DIR/body-$n.md" ;;
  *"--jq"*) printf 'main\\tfeature\\n' ;;
  *"pr view"*) cat "$GH_PR_JSON" ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function writeCommit(cwd, file, text, message) {
  fs.writeFileSync(path.join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', message);
}

/**
 * Fixture: origin/main and origin/feature. feature is one commit behind main. With `scenario: 'conflict'`
 * both sides edit conflict.txt, so the sync rebase stops on a conflict.
 * The repo's scripts/ directory is git-excluded, so the copied scripts do not dirty the worktree.
 */
function makeRepo(scenario = 'clean') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'universal-babysit-'));
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  const origin = path.join(root, 'origin.git');
  const work = path.join(root, 'work');
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main', work);
  git(work, 'remote', 'add', 'origin', origin);

  writeCommit(work, 'base.txt', 'base\n', 'base');
  writeCommit(work, 'conflict.txt', 'base\n', 'conflict base');
  git(work, 'push', '-q', 'origin', 'main');

  git(work, 'checkout', '-q', '-b', 'feature');
  writeCommit(work, 'feature.txt', 'feature\n', 'feature work');
  if (scenario === 'conflict') writeCommit(work, 'conflict.txt', 'feature\n', 'feature edit');
  git(work, 'push', '-q', 'origin', 'feature');

  git(work, 'checkout', '-q', 'main');
  writeCommit(work, 'main2.txt', 'main\n', 'main moves');
  if (scenario === 'conflict') writeCommit(work, 'conflict.txt', 'main\n', 'main edit');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'checkout', '-q', 'feature');

  const scriptsDir = path.join(work, 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });
  for (const file of ['universal_babysit.sh', 'babysit_sync_base.sh']) {
    fs.copyFileSync(path.join(SCRIPTS, file), path.join(scriptsDir, file));
    fs.chmodSync(path.join(scriptsDir, file), 0o755);
  }
  // The model guard (cursor_fast_model_ban_lib) and its dependencies are loaded from scripts/lib.
  fs.cpSync(path.join(SCRIPTS, 'lib'), path.join(scriptsDir, 'lib'), { recursive: true });
  fs.appendFileSync(path.join(work, '.git', 'info', 'exclude'), 'scripts/\n');

  const headSha = git(work, 'rev-parse', 'HEAD');
  const prJson = path.join(root, 'pr.json');
  fs.writeFileSync(
    prJson,
    JSON.stringify({
      number: 2900,
      title: 'fixture',
      state: 'OPEN',
      isDraft: false,
      baseRefName: 'main',
      headRefName: 'feature',
      headRefOid: headSha,
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'BEHIND',
      labels: [],
      statusCheckRollup: [],
    }),
  );
  const fx = {
    root,
    work,
    bin,
    headSha,
    origin,
    prJson,
    ghLog: path.join(root, 'gh.log'),
    bodyDir: path.join(root, 'bodies'),
    comments: path.join(root, 'comments.txt'),
  };
  fs.mkdirSync(fx.bodyDir);
  fs.writeFileSync(fx.comments, '');
  return fx;
}

function withRepo(scenario, fn) {
  const fx = makeRepo(scenario);
  try {
    return fn(fx);
  } finally {
    fs.rmSync(fx.root, { recursive: true, force: true });
  }
}

function runUniversal(fx, args = []) {
  return spawnSync('bash', [path.join(fx.work, 'scripts', 'universal_babysit.sh'), '--pr', '2900', ...args], {
    cwd: fx.work,
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      ...process.env,
      ...GIT_ENV,
      PATH: `${fx.bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack',
      GH_LOG: fx.ghLog,
      GH_BODY_DIR: fx.bodyDir,
      GH_COMMENTS: fx.comments,
      GH_PR_JSON: fx.prJson,
      SYNC_RETRY_SLEEP: '0',
    },
  });
}

function readBodies(fx) {
  return fs.readdirSync(fx.bodyDir).map((name) => fs.readFileSync(path.join(fx.bodyDir, name), 'utf8'));
}

function count(text, needle) {
  return text.split(needle).length - 1;
}

test('dry-run is a read-only report: no sync, no rebase, no comment, no push', () =>
  withRepo('clean', (fx) => {
    const r = runUniversal(fx, ['--dry-run']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /BABYSIT_OUTCOME \{"outcome":"dry_run"/);
    assert.match(r.stdout, /mergeStateStatus=BEHIND/);
    assert.doesNotMatch(r.stdout, /Syncing with base/);
    assert.equal(git(fx.work, 'rev-parse', 'HEAD'), fx.headSha, 'dry-run must not rebase');
    assert.equal(fs.readFileSync(fx.ghLog, 'utf8').includes('pr comment'), false);
    assert.equal(readBodies(fx).length, 0);
  }));

test('dirty worktree: one terminal diagnostic, no ten-iteration loop, nothing discarded', () =>
  withRepo('clean', (fx) => {
    fs.writeFileSync(path.join(fx.work, 'scratch-notes.txt'), 'keep me\n');
    const r = runUniversal(fx);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(count(r.stdout, 'Syncing with base'), 1, 'one attempt, not one per iteration');
    assert.doesNotMatch(r.stdout, /Iteration 2/);
    assert.match(r.stdout, /BABYSIT_OUTCOME \{"outcome":"permanent_sync_failure","pr":2900,"sha":"[0-9a-f]+","class":"dirty_tree","attempts":1\}/);
    const bodies = readBodies(fx);
    assert.equal(bodies.length, 1);
    assert.match(bodies[0], /`dirty_tree`/);
    assert.equal(fs.readFileSync(path.join(fx.work, 'scratch-notes.txt'), 'utf8'), 'keep me\n');
  }));

test('transient infrastructure failure: bounded retries, then one terminal diagnostic', () =>
  withRepo('clean', (fx) => {
    git(fx.work, 'remote', 'set-url', 'origin', path.join(fx.root, 'missing.git'));
    const r = runUniversal(fx);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(count(r.stdout, 'Syncing with base'), 3, 'one attempt plus SYNC_RETRY_BUDGET (2) retries');
    assert.match(r.stdout, /"outcome":"transient_failure".*"class":"transient".*"attempts":3/);
    const bodies = readBodies(fx);
    assert.equal(bodies.length, 1);
    assert.match(bodies[0], /`transient`/);
  }));

test('unresolved rebase conflict: stops at once, leaves the rebase for a person, one actionable comment', () =>
  withRepo('conflict', (fx) => {
    const r = runUniversal(fx);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(count(r.stdout, 'Syncing with base'), 1);
    assert.match(r.stdout, /"outcome":"permanent_sync_failure".*"class":"rebase_conflict"/);
    const gitDir = path.join(fx.work, '.git');
    assert.ok(
      fs.existsSync(path.join(gitDir, 'rebase-merge')) || fs.existsSync(path.join(gitDir, 'rebase-apply')),
      'the conflicted rebase is left in progress, not aborted',
    );
    const bodies = readBodies(fx);
    assert.equal(bodies.length, 1);
    assert.match(bodies[0], /git rebase --continue/);
  }));

test('merge-lease held by another PR: wait without rebasing (exit 0, outcome merge_lease_wait)', () =>
  withRepo('clean', (fx) => {
    fs.writeFileSync(path.join(fx.work, 'scripts', 'babysit_merge_preflight.sh'), '#!/usr/bin/env bash\nexit 2\n', { mode: 0o755 });
    // Any sync attempt would fail visibly (missing origin), so an attempted rebase cannot pass unnoticed.
    git(fx.work, 'remote', 'set-url', 'origin', path.join(fx.root, 'missing.git'));
    const r = runUniversal(fx);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /"outcome":"merge_lease_wait"/);
    assert.doesNotMatch(r.stdout, /Syncing with base/);
    assert.equal(git(fx.work, 'rev-parse', 'HEAD'), fx.headSha);
    assert.equal(readBodies(fx).length, 0);
  }));

test('identical stop for the same revision and class is not posted again', () =>
  withRepo('clean', (fx) => {
    fs.writeFileSync(path.join(fx.work, 'scratch-notes.txt'), 'x\n');
    fs.writeFileSync(fx.comments, `<!-- universal-babysit:stop class=dirty_tree sha=${fx.headSha} -->\n`);
    const r = runUniversal(fx);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /not posting again/);
    assert.equal(readBodies(fx).length, 0);
  }));

test('babysit_sync_base.sh: each failure carries a failure_class token and a distinct exit code', () =>
  withRepo('clean', (fx) => {
    const sync = path.join(fx.work, 'scripts', 'babysit_sync_base.sh');
    const runSync = (args) =>
      spawnSync('bash', [sync, ...args], { cwd: fx.work, encoding: 'utf8', env: { ...process.env, ...GIT_ENV, PATH: `${fx.bin}:${process.env.PATH}`, GH_LOG: fx.ghLog, GH_BODY_DIR: fx.bodyDir, GH_COMMENTS: fx.comments, GH_PR_JSON: fx.prJson } });

    fs.writeFileSync(path.join(fx.work, 'untracked.txt'), 'x');
    let r = runSync(['--pr', '2900', '--push']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /failure_class=dirty_tree/);
    fs.rmSync(path.join(fx.work, 'untracked.txt'));

    git(fx.work, 'remote', 'set-url', 'origin', path.join(fx.root, 'missing.git'));
    r = runSync(['--pr', '2900', '--push']);
    assert.equal(r.status, 4);
    assert.match(r.stderr, /failure_class=transient/);
  }));

test('merge preflight evaluation error (exit 3): no sync attempted, stops with merge_preflight_stop', () =>
  withRepo('clean', (fx) => {
    fs.writeFileSync(path.join(fx.work, 'scripts', 'babysit_merge_preflight.sh'), '#!/usr/bin/env bash\nexit 3\n', { mode: 0o755 });
    // A sync attempt would fail as transient (missing origin), so an attempted rebase would show as retries.
    git(fx.work, 'remote', 'set-url', 'origin', path.join(fx.root, 'missing.git'));
    const r = runUniversal(fx);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /Merge preflight returned exit 3; not syncing/);
    assert.match(r.stdout, /"outcome":"permanent_sync_failure".*"class":"merge_preflight_stop"/);
    assert.doesNotMatch(r.stdout, /Transient sync failure/);
    assert.equal(git(fx.work, 'rev-parse', 'HEAD'), fx.headSha);
  }));

function writeFakeReviewsNode(fx, realNode) {
  const gateCount = path.join(fx.root, 'reviews-gate.count');
  const collectCount = path.join(fx.root, 'reviews-collect.count');
  fs.writeFileSync(gateCount, '0');
  fs.writeFileSync(collectCount, '0');
  const script = `#!/usr/bin/env bash
REAL_NODE="${realNode}"
GATE_COUNT="${gateCount}"
COLLECT_COUNT="${collectCount}"
if [[ "$1" == *babysit_pr_reviews.js* ]]; then
  case "$2" in
    gate)
      n=$(cat "$GATE_COUNT" 2>/dev/null || echo 0)
      if [[ "$n" == "0" ]]; then
        echo '{"summary":{"unresolvedCount":0,"copilotCount":0},"copilotQuiescence":{"active":true},"threads":[]}'
        echo 1 > "$GATE_COUNT"
        exit 6
      fi
      echo '{"summary":{"unresolvedCount":0},"threads":[]}'
      exit 0
      ;;
    collect)
      c=$(cat "$COLLECT_COUNT" 2>/dev/null || echo 0)
      if [[ "$c" == "0" ]]; then
        echo '{"summary":{"unresolvedCount":0},"copilotQuiescence":{"active":true}}'
        echo 1 > "$COLLECT_COUNT"
        exit 0
      fi
      echo '{"summary":{"unresolvedCount":0},"copilotQuiescence":{"active":false}}'
      exit 0
      ;;
  esac
fi
exec "$REAL_NODE" "$@"
`;
  fs.writeFileSync(path.join(fx.bin, 'node'), script, { mode: 0o755 });
}

test('Copilot quiescence with zero threads waits without triage comment or remediation', () =>
  withRepo('clean', (fx) => {
    writeFakeReviewsNode(fx, process.execPath);
    fs.writeFileSync(
      path.join(fx.work, 'scripts', 'babysit_sync_base.sh'),
      '#!/usr/bin/env bash\necho "stub sync ok"\nexit 0\n',
      { mode: 0o755 },
    );
  fs.copyFileSync(path.join(SCRIPTS, 'babysit_pr_reviews.js'), path.join(fx.work, 'scripts', 'babysit_pr_reviews.js'));
    const pr = JSON.parse(fs.readFileSync(fx.prJson, 'utf8'));
    pr.statusCheckRollup = { nodes: [{ state: 'COMPLETED', conclusion: 'SUCCESS' }] };
    fs.writeFileSync(fx.prJson, JSON.stringify(pr));

    const r = spawnSync(
      'bash',
      [path.join(fx.work, 'scripts', 'universal_babysit.sh'), '--pr', '2900', '--iterations', '1'],
      {
        cwd: fx.work,
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          ...GIT_ENV,
          PATH: `${fx.bin}:${process.env.PATH}`,
          GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack',
          GH_LOG: fx.ghLog,
          GH_BODY_DIR: fx.bodyDir,
          GH_COMMENTS: fx.comments,
          GH_PR_JSON: fx.prJson,
          QUIESCENCE_POLL_SEC: '0',
        },
      },
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /Copilot quiescence — waiting for publication window/);
    assert.doesNotMatch(r.stdout, /Babysit Triage Summary/);
    assert.match(r.stdout, /READY FOR MERGE/);
    assert.equal(readBodies(fx).length, 0);
  }));

/**
 * Fake node: `gate` exits 6 (quiescence, no unresolved threads) on the first call, then `exitCode` on the
 * second. `collect` reports quiescence already clear, so the wait returns at once without sleeping.
 */
function writeFakeGateAfterQuiescence(fx, realNode, exitCode) {
  const gateCount = path.join(fx.bin, 'gate-count');
  fs.writeFileSync(gateCount, '0');
  const script = `#!/usr/bin/env bash
REAL_NODE="${realNode}"
GATE_COUNT="${gateCount}"
if [[ "$1" == *babysit_pr_reviews.js* ]]; then
  case "$2" in
    gate)
      n=$(cat "$GATE_COUNT" 2>/dev/null || echo 0)
      if [[ "$n" == "0" ]]; then
        echo '{"summary":{"unresolvedCount":0,"copilotCount":0},"copilotQuiescence":{"active":true},"threads":[]}'
        echo 1 > "$GATE_COUNT"
        exit 6
      fi
      echo '{"summary":{"unresolvedCount":0},"threads":[]}'
      exit ${exitCode}
      ;;
    collect)
      echo '{"summary":{"unresolvedCount":0},"copilotQuiescence":{"active":false}}'
      exit 0
      ;;
  esac
fi
exec "$REAL_NODE" "$@"
`;
  fs.writeFileSync(path.join(fx.bin, 'node'), script, { mode: 0o755 });
}

for (const exitCode of [4, 7]) {
  test(`ordinary remediation: gate exit 6 then ${exitCode} after quiescence wait is a remediation continuation, not a hard failure`, () =>
    withRepo('clean', (fx) => {
      writeFakeGateAfterQuiescence(fx, process.execPath, exitCode);
      fs.writeFileSync(
        path.join(fx.work, 'scripts', 'babysit_sync_base.sh'),
        '#!/usr/bin/env bash\necho "stub sync ok"\nexit 0\n',
        { mode: 0o755 },
      );
      fs.copyFileSync(path.join(SCRIPTS, 'babysit_pr_reviews.js'), path.join(fx.work, 'scripts', 'babysit_pr_reviews.js'));
      const pr = JSON.parse(fs.readFileSync(fx.prJson, 'utf8'));
      pr.statusCheckRollup = { nodes: [{ state: 'COMPLETED', conclusion: 'SUCCESS' }] };
      fs.writeFileSync(fx.prJson, JSON.stringify(pr));

      const r = spawnSync(
        'bash',
        [path.join(fx.work, 'scripts', 'universal_babysit.sh'), '--pr', '2900', '--iterations', '2'],
        {
          cwd: fx.work,
          encoding: 'utf8',
          timeout: 60_000,
          env: {
            ...process.env,
            ...GIT_ENV,
            PATH: `${fx.bin}:${process.env.PATH}`,
            GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack',
            GH_LOG: fx.ghLog,
            GH_BODY_DIR: fx.bodyDir,
            GH_COMMENTS: fx.comments,
            GH_PR_JSON: fx.prJson,
            QUIESCENCE_POLL_SEC: '0',
          },
        },
      );
      if (exitCode === 7) {
        assert.match(r.stdout, /returned exit 7 — recovery dispatched; waiting/, r.stdout + r.stderr);
      } else {
        assert.match(r.stdout, /Secondary review pending after quiescence — proceeding to validation and CI/);
      }
      assert.doesNotMatch(r.stdout, /Review gate failed after quiescence wait/);
      assert.match(r.stdout, /=== Iteration 2\/2 ===/, 'the loop must continue into the next iteration');
    }));
}

test('babysit_sync_base.sh: a missing remote head branch is wrong_branch (exit 2), not a retried transient failure', () =>
  withRepo('clean', (fx) => {
    const sync = path.join(fx.work, 'scripts', 'babysit_sync_base.sh');
    git(fx.work, 'push', path.join(fx.root, 'origin.git'), '--delete', 'feature');
    const r = spawnSync('bash', [sync, '--pr', '2900', '--push'], { cwd: fx.work, encoding: 'utf8', env: { ...process.env, ...GIT_ENV, PATH: `${fx.bin}:${process.env.PATH}`, GH_LOG: fx.ghLog, GH_BODY_DIR: fx.bodyDir, GH_COMMENTS: fx.comments, GH_PR_JSON: fx.prJson } });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /failure_class=wrong_branch/);
    assert.doesNotMatch(r.stderr, /failure_class=transient/);
  }));

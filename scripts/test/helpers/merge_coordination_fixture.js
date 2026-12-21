/**
 * Fixture for the GH-04b merge-coordination tests: a real bare origin, a PR checkout with the
 * scripts under test copied in (git-excluded), and the stateful fake `gh` on PATH.
 *
 * Only the scripts the merge path uses are copied. scripts/pre-push-changed.sh and
 * scripts/validate_docs.sh are deliberately absent so the ordinary loop skips them.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const SCRIPTS = path.resolve(__dirname, '..', '..');
const FAKE_GH = path.join(__dirname, 'merge_coordination_gh_fake.js');
const GIT_ENV = {
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
};

function git(cwd, ...gitArgs) {
  return execFileSync('git', gitArgs, {
    cwd,
    env: { ...process.env, ...GIT_ENV },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function commit(cwd, file, text, message) {
  fs.writeFileSync(path.join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', message);
}

/** A PR object for state.prs, with defaults that describe a clean, green, mergeable PR. */
function pr(number, overrides = {}) {
  return {
    number,
    state: 'OPEN',
    isDraft: false,
    baseRefName: 'main',
    headRefName: 'feature',
    mergeable: 'MERGEABLE',
    labels: [],
    statusCheckRollup: [
      { __typename: 'CheckRun', name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ],
    ...overrides,
  };
}

/**
 * @param {object} options
 * @param {number} [options.behind=0] base commits the PR head lacks (0 = up to date)
 * @param {string} [options.headBranch='feature']
 * @param {object} [options.prs] extra state.prs entries keyed by PR number (the subject PR is `prNumber`)
 * @param {number} [options.prNumber=900]
 */
function makeFixture({ behind = 0, headBranch = 'feature', prNumber = 900, prs = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-coordination-'));
  const origin = path.join(root, 'origin.git');
  const work = path.join(root, 'work');
  const bin = path.join(root, 'bin');
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'init', '-q', '-b', 'main', work);
  git(work, 'remote', 'add', 'origin', origin);
  commit(work, 'base.txt', 'base\n', 'base');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'checkout', '-q', '-b', headBranch);
  commit(work, 'feature.txt', 'feature\n', 'feature work');
  git(work, 'push', '-q', 'origin', headBranch);
  git(work, 'checkout', '-q', 'main');
  for (let i = 1; i <= behind; i += 1) {
    commit(work, `main-${i}.txt`, `main ${i}\n`, `main moves ${i}`);
  }
  if (behind) git(work, 'push', '-q', 'origin', 'main');
  git(work, 'checkout', '-q', headBranch);

  const scriptsDir = path.join(work, 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });
  for (const file of [
    'universal_babysit.sh',
    'babysit_sync_base.sh',
    'babysit_merge_preflight.sh',
    'babysit_merge_preflight.mjs',
    'babysit_pr_reviews.js',
  ]) {
    fs.copyFileSync(path.join(SCRIPTS, file), path.join(scriptsDir, file));
    fs.chmodSync(path.join(scriptsDir, file), 0o755);
  }
  fs.cpSync(path.join(SCRIPTS, 'lib'), path.join(scriptsDir, 'lib'), { recursive: true });
  // babysit_pr_reviews.js reaches lib/execute_plan_project.js, which loads this file from ../../.github.
  const githubScripts = path.join(work, '.github', 'scripts');
  fs.mkdirSync(githubScripts, { recursive: true });
  fs.copyFileSync(
    path.resolve(SCRIPTS, '..', '.github', 'scripts', 'github-project-lib.js'),
    path.join(githubScripts, 'github-project-lib.js'),
  );
  fs.appendFileSync(path.join(work, '.git', 'info', 'exclude'), 'scripts/\n.github/\n');

  fs.mkdirSync(bin);
  fs.writeFileSync(
    path.join(bin, 'gh'),
    `#!/bin/sh\nexec '${process.execPath}' '${FAKE_GH}' "$@"\n`,
    { mode: 0o755 },
  );

  const statePath = path.join(root, 'gh-state.json');
  const logPath = path.join(root, 'gh.log');
  const state = {
    gitDir: origin,
    baseTipDate: '2020-01-01T00:00:00Z',
    faults: {},
    threads: [],
    comments: [],
    prs: { [String(prNumber)]: pr(prNumber, { headRefName: headBranch }), ...prs },
  };
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
  fs.writeFileSync(logPath, '');

  const fixture = {
    root,
    work,
    origin,
    bin,
    statePath,
    logPath,
    prNumber,
    scriptPath: (name) => path.join(work, 'scripts', name),
    readState: () => JSON.parse(fs.readFileSync(statePath, 'utf8')),
    writeState(mutator) {
      const next = fixture.readState();
      mutator(next);
      fs.writeFileSync(statePath, JSON.stringify(next, null, 2));
    },
    /** Every fake-gh invocation so far, one string per call. */
    calls: () => fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean),
    /** Calls that mutate GitHub: label POST/DELETE, merge PUT, comments, ready. */
    mutations: () =>
      fixture
        .calls()
        .filter((line) => /--method (POST|DELETE|PUT)|^pr (comment|ready)/.test(line)),
    head: (ref = 'HEAD') => git(work, 'rev-parse', ref),
    env(extra = {}) {
      return {
        ...process.env,
        ...GIT_ENV,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        GH_FAKE_STATE: statePath,
        GH_FAKE_LOG: logPath,
        GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack',
        // These scenarios isolate lease and merge coordination from provider review.
        SECONDARY_REVIEW_MODE: 'off',
        MERGE_CI_TIMEOUT_MIN: '0',
        MERGE_CI_INTERVAL_SEC: '0',
        MERGE_PREFLIGHT_CONFIRM_DELAY_MS: '0',
        MERGE_PREFLIGHT_CONFIRM_ATTEMPTS: '2',
        MERGE_OBSERVE_SLEEP: '0',
        SYNC_RETRY_SLEEP: '0',
        MAX_ITERATIONS: '1',
        ...extra,
      };
    },
    /** Run the production entry point: universal_babysit.sh, from the PR checkout. */
    runUniversal(flags = [], extraEnv = {}) {
      return spawnSync(
        fixture.scriptPath('universal_babysit.sh'),
        ['--pr', String(prNumber), ...flags],
        { cwd: work, env: fixture.env(extraEnv), encoding: 'utf8', timeout: 120000 },
      );
    },
    /** Run babysit_merge_preflight.sh directly, from the PR checkout. */
    runPreflight(flags = [], extraEnv = {}) {
      return spawnSync(
        fixture.scriptPath('babysit_merge_preflight.sh'),
        ['--pr', String(prNumber), ...flags],
        { cwd: work, env: fixture.env(extraEnv), encoding: 'utf8', timeout: 120000 },
      );
    },
    cleanup() {
      const numbers = Object.keys(fixture.readState().prs);
      fs.rmSync(root, { recursive: true, force: true });
      for (const number of numbers) {
        fs.rmSync(`/tmp/review_threads_${number}.json`, { force: true });
        fs.rmSync(`/tmp/pr_data_${number}.json`, { force: true });
      }
    },
  };
  return fixture;
}

/** Outcome lines emitted by universal_babysit.sh (BABYSIT_OUTCOME {...}). */
function outcomes(stdout) {
  return [...String(stdout || '').matchAll(/^BABYSIT_OUTCOME (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
}

module.exports = { makeFixture, outcomes, pr };

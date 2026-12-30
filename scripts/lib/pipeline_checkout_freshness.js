'use strict';

/**
 * Close-out must run the pipeline scripts that are on `main` (GITHUB-ISSUE-WORKFLOW-R-012). A programme
 * branch is not updated from `main`, so its checkout can hold close-out rules that were since replaced.
 */

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const PIPELINE_PATHS = ['scripts', '.github/scripts', '.github/pipeline-agents.json'];
const REMEDY = 'git fetch origin main && git checkout --detach origin/main';

function runGit(args) {
  return spawnSync('git', args, {
    cwd: path.resolve(__dirname, '../..'),
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

/**
 * `stale` when `main` has pipeline commits this checkout lacks. Other commits on `main` do not matter.
 * `unverified` when git cannot answer; the last known `origin/main` still counts after a failed fetch.
 * @returns {{ status: 'fresh'|'stale'|'unverified', missing: number }}
 */
function checkoutFreshness({ git = runGit } = {}) {
  const fetched = git(['fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main']).status === 0;
  const behind = git(['rev-list', '--count', 'HEAD..refs/remotes/origin/main', '--', ...PIPELINE_PATHS]);
  const missing = behind.status === 0 ? Number(String(behind.stdout).trim()) : NaN;
  if (!Number.isInteger(missing)) return { status: 'unverified', missing: 0 };
  if (missing > 0) return { status: 'stale', missing };
  return { status: fetched ? 'fresh' : 'unverified', missing: 0 };
}

module.exports = { PIPELINE_PATHS, REMEDY, checkoutFreshness };

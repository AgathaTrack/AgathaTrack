/**
 * Pipeline test manifest (S11 R1). The issue-pipeline v2 runner runs every file these
 * globs match, in CI (`_reusable-test.yml` governance job) and in pre-push
 * (`run_governance`, gate `issue-pipeline-v2-tests`), so adding a pipeline test needs no
 * hand-written list.
 *
 * Glob rules: `*` matches within one path segment; `**` is not supported, and wildcards
 * are allowed only in the last segment so discovery reads one directory per glob.
 * A glob with no `*` names one literal file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

/** @type {readonly string[]} */
export const PIPELINE_TEST_GLOBS = Object.freeze([
  'scripts/issue_pipeline*.test.js',
  'scripts/pipeline_*.test.js',
  'scripts/ensure_pipeline_v2_scope.test.js',
  'scripts/pipeline_runners/*.test.js',
  'scripts/github_issue_workflow*.test.js',
  'scripts/issue_busy_watchdog*.test.js',
  'scripts/cursor_archive_idle_agents*.test.js',
  'scripts/check_delivery_issue_skill*.test.js',
  'scripts/lib/pipeline_*.test.js',
  'scripts/lib/issue_*.test.js',
  'scripts/lib/pr_delivery_*.test.js',
  'scripts/lib/github_issue_workflow*.test.js',
  'scripts/lib/check_duplicate_open_pr*.test.js',
  'scripts/lib/deferred_debt_*.test.js',
  'scripts/lib/execute_plan_*.test.js',
  'scripts/test/deploy_prod_*.test.js',
  '.github/scripts/*.test.js',
  'scripts/test/script-test-reachability.test.js',
  'scripts/check_cursor_fast_model_ban.test.js',
  'scripts/ci/run-issue-pipeline-v2-tests.test.mjs',
]);

/**
 * @param {string} glob
 * @returns {RegExp} matches a single file name (the last segment of a glob)
 */
export function segmentGlobToRegExp(glob) {
  const escaped = glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${escaped}$`);
}

/**
 * Discover the test files a manifest names. Relative paths, POSIX separators, deduped
 * and sorted. A glob whose directory is missing contributes nothing; callers that need
 * a file to exist check for it themselves.
 *
 * @param {{ root?: string, globs?: readonly string[] }} [options]
 * @returns {string[]}
 */
export function discoverPipelineTests({ root = REPO_ROOT, globs = PIPELINE_TEST_GLOBS } = {}) {
  const found = new Set();
  for (const glob of globs) {
    const dir = path.posix.dirname(glob);
    const pattern = path.posix.basename(glob);
    if (dir.includes('*')) {
      throw new Error(`pipeline test glob has a wildcard directory (unsupported): ${glob}`);
    }
    const absDir = path.join(root, dir);
    if (!fs.existsSync(absDir)) continue;
    const re = segmentGlobToRegExp(pattern);
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.isFile() && re.test(entry.name)) found.add(`${dir}/${entry.name}`);
    }
  }
  return [...found].sort();
}

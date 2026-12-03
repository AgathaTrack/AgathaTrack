#!/usr/bin/env node
/**
 * Issue pipeline test suite. Files come from the shared manifest
 * (`scripts/ci/pipeline-test-manifest.mjs`), not a list kept here.
 *
 *   node scripts/ci/run-issue-pipeline-v2-tests.mjs          # run the suite
 *   node scripts/ci/run-issue-pipeline-v2-tests.mjs --list   # print discovered files
 *
 * Prints one summary line (suite, files, tests, pass/fail, exit) and exits non-zero
 * when the suite fails, when no test file exists, or when no tests ran.
 */
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { PIPELINE_TEST_GLOBS, REPO_ROOT, discoverPipelineTests } from './pipeline-test-manifest.mjs';

export { REPO_ROOT };
export const SUITE_NAME = 'issue-pipeline-v2';

/**
 * @param {{ root?: string, globs?: readonly string[] }} [options]
 * @returns {string[]} repo-relative POSIX paths from the manifest
 */
export function discoverIssuePipelineV2Tests(options = {}) {
  return discoverPipelineTests(options);
}

/**
 * Read the `# tests N` style totals from node --test TAP output.
 * Missing keys are null so a parse failure cannot look like a pass.
 * @param {string} tap
 */
export function parseTapTotals(tap) {
  const read = (key) => {
    const match = tap.match(new RegExp(`^# ${key} (\\d+)\\s*$`, 'm'));
    return match ? Number(match[1]) : null;
  };
  return {
    tests: read('tests'),
    pass: read('pass'),
    fail: read('fail'),
    cancelled: read('cancelled'),
    skipped: read('skipped'),
    todo: read('todo'),
  };
}

/**
 * Run the suite and return the exit status plus parsed totals.
 * @param {{ files?: string[] }} [options] repo-relative paths; default is the manifest
 */
export function runIssuePipelineV2Suite({ files = discoverIssuePipelineV2Tests() } = {}) {
  if (files.length === 0) {
    console.error(`${SUITE_NAME}: no test files matched the manifest (${PIPELINE_TEST_GLOBS.join(', ')})`);
    return { status: 1, files: 0, totals: null };
  }
  const run = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', ...files],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: process.env },
  );
  if (run.error) {
    console.error(`${SUITE_NAME}: failed to start node --test: ${run.error.message}`);
    return { status: 1, files: files.length, totals: null };
  }
  const stdout = run.stdout ?? '';
  process.stdout.write(stdout);
  process.stderr.write(run.stderr ?? '');

  const totals = parseTapTotals(stdout);
  const exit = run.status ?? 1;
  const noTests = totals.tests === null || totals.tests === 0;
  const status = exit !== 0 ? exit : noTests ? 1 : 0;
  const result = status === 0 ? 'PASS' : 'FAIL';
  console.log(
    `suite=${SUITE_NAME} files=${files.length} tests=${totals.tests ?? 'unparsed'} ` +
      `pass=${totals.pass ?? 'unparsed'} fail=${totals.fail ?? 'unparsed'} ` +
      `skipped=${totals.skipped ?? 'unparsed'} exit=${status} result=${result}`,
  );
  return { status, files: files.length, totals };
}

/**
 * CLI entry. Sets `process.exitCode` instead of calling `process.exit()`: exit() drops
 * buffered piped stdout beyond the 64 KiB pipe buffer, which truncated the failing
 * assertion out of the Governance job log.
 * @param {{ argv?: string[], files?: string[] }} [options]
 * @returns {number} exit status
 */
export function main({ argv = process.argv.slice(2), files } = {}) {
  if (argv.includes('--list')) {
    for (const file of discoverIssuePipelineV2Tests()) console.log(file);
    return 0;
  }
  const status = files === undefined ? runIssuePipelineV2Suite().status : runIssuePipelineV2Suite({ files }).status;
  process.exitCode = status;
  return status;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();

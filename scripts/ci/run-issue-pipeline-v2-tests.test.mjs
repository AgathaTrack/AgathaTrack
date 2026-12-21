import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  REPO_ROOT,
  discoverPipelineTests,
} from './pipeline-test-manifest.mjs';
import {
  discoverIssuePipelineV2Tests,
  main,
  parseTapTotals,
} from './run-issue-pipeline-v2-tests.mjs';

function tempRepoWith(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-manifest-'));
  fs.mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
  for (const rel of files) fs.writeFileSync(path.join(root, rel), '');
  return root;
}

test('manifest globs match by convention, one directory per glob', () => {
  const root = tempRepoWith([
    'scripts/issue_pipeline_v2.test.js',
    'scripts/issue_pipeline_v2_brand_new.test.js',
    'scripts/issue_pipeline_v2.js',
    'scripts/issue_pipeline_legacy.test.js',
    'scripts/other_issue_pipeline_v2.test.js',
    'scripts/lib/pipeline_busy_activity.test.js',
    'scripts/lib/pipeline_busy_activity.js',
  ]);
  try {
    const found = discoverPipelineTests({
      root,
      globs: ['scripts/issue_pipeline*.test.js', 'scripts/lib/pipeline_*.test.js'],
    });
    assert.deepEqual(found, [
      'scripts/issue_pipeline_legacy.test.js',
      'scripts/issue_pipeline_v2.test.js',
      'scripts/issue_pipeline_v2_brand_new.test.js',
      'scripts/lib/pipeline_busy_activity.test.js',
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('overlapping globs dedupe and a wildcard directory is refused', () => {
  const root = tempRepoWith(['scripts/issue_pipeline_v2.test.js']);
  try {
    const found = discoverPipelineTests({
      root,
      globs: ['scripts/issue_pipeline*.test.js', 'scripts/issue_pipeline_v2.test.js'],
    });
    assert.deepEqual(found, ['scripts/issue_pipeline_v2.test.js']);
    assert.throws(
      () => discoverPipelineTests({ root, globs: ['scripts/*/x.test.js'] }),
      /wildcard directory/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the real manifest includes the pipeline-adjacent suites that used to run only in pre-push', () => {
  const found = discoverIssuePipelineV2Tests();
  for (const expected of [
    'scripts/issue_pipeline_v2.test.js',
    'scripts/issue_busy_watchdog.test.js',
    'scripts/lib/pipeline_busy_activity.test.js',
    'scripts/test/deploy_prod_sparse_checkout.test.js',
    'scripts/github_issue_workflow.test.js',
    'scripts/pipeline_runners/claude.test.js',
    '.github/scripts/pipeline-v2-owner.test.js',
    'scripts/test/script-test-reachability.test.js',
    'scripts/check_cursor_fast_model_ban.test.js',
  ]) {
    assert.ok(found.includes(expected), `manifest must include ${expected}`);
  }
  for (const file of found) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, file)), `manifest names a missing file: ${file}`);
  }
  assert.deepEqual(found, [...found].sort(), 'discovery is sorted');
});

test('parseTapTotals reads node --test summary lines', () => {
  const tap = [
    'ok 1 - a',
    '1..18',
    '# tests 248',
    '# suites 0',
    '# pass 246',
    '# fail 1',
    '# cancelled 0',
    '# skipped 1',
    '# todo 0',
  ].join('\n');
  assert.deepEqual(parseTapTotals(tap), {
    tests: 248,
    pass: 246,
    fail: 1,
    cancelled: 0,
    skipped: 1,
    todo: 0,
  });
});

test('parseTapTotals returns null for missing totals so a parse failure is not a pass', () => {
  const totals = parseTapTotals('ok 1 - only a subtest');
  assert.equal(totals.tests, null);
  assert.equal(totals.fail, null);
});

test('CI and pre-push run the manifest runner and no hand-written v2 test list', () => {
  const ci = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/_reusable-test.yml'), 'utf8');
  // pre-push-changed.sh and pre-push.sh run the shared governance list in scripts/lib/prepush-governance.sh.
  const prepush = ['scripts/pre-push-changed.sh', 'scripts/lib/prepush-governance.sh']
    .map((f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8'))
    .join('\n');
  assert.match(ci, /node scripts\/ci\/run-issue-pipeline-v2-tests\.mjs/);
  assert.match(prepush, /run_prepush_gate issue-pipeline-v2-tests/);
  for (const [label, text] of [['_reusable-test.yml', ci], ['pre-push-changed.sh', prepush]]) {
    assert.doesNotMatch(
      text,
      /node --test [^\n]*scripts\/issue_pipeline_v2/,
      `${label} must not hand-list v2 test files`,
    );
  }
});

test('a failing suite keeps its full piped output and exits non-zero (no process.exit truncation)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-exit-'));
  try {
    // node's TAP reporter cuts any one error message at 10,000 characters, so the bulk is
    // spread over many failures. Total stdout then passes the 64 KiB pipe buffer, and the
    // last failure plus the summary line sit at the tail that process.exit() would drop.
    const fixture = path.join(dir, 'fails.test.mjs');
    const cases = Array.from({ length: 30 }, (_, i) =>
      `test('failure ${i}', () => { assert.fail('${'x'.repeat(5000)} MARK-${i}'); });`,
    );
    fs.writeFileSync(
      fixture,
      ["import assert from 'node:assert/strict';", "import test from 'node:test';", ...cases, ''].join('\n'),
    );
    const runnerUrl = pathToFileURL(path.join(REPO_ROOT, 'scripts/ci/run-issue-pipeline-v2-tests.mjs')).href;
    const wrapper = path.join(dir, 'run.mjs');
    fs.writeFileSync(
      wrapper,
      `import { main } from ${JSON.stringify(runnerUrl)};\nmain({ argv: [], files: [${JSON.stringify(fixture)}] });\n`,
    );
    // Under `node --test`, NODE_TEST_CONTEXT makes child node processes emit a non-TAP format,
    // so drop it: the child must produce the same TAP output CI produces.
    const { NODE_TEST_CONTEXT: _testContext, ...env } = process.env;
    const run = spawnSync(process.execPath, [wrapper], { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
    assert.notEqual(run.status, 0, 'a failing suite must exit non-zero');
    assert.match(run.stdout, /result=FAIL/, 'summary line must reach the pipe');
    assert.match(run.stdout, /MARK-29\b/, 'the last failing assertion must reach the pipe');
    assert.ok(run.stdout.length > 65536, `fixture output must exceed the 64 KiB pipe buffer (got ${run.stdout.length})`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

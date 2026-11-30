import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  REPO_ROOT,
  discoverPipelineTests,
} from './pipeline-test-manifest.mjs';
import {
  discoverIssuePipelineV2Tests,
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
  const prepush = fs.readFileSync(path.join(REPO_ROOT, 'scripts/pre-push-changed.sh'), 'utf8');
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

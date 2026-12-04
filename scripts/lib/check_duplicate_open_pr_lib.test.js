'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateDuplicateOpenPr,
  jaccardSimilarity,
  normalizeTitleTokens,
} = require('./check_duplicate_open_pr_lib');

const ISSUE = 2419;

test('jaccard similarity for near-identical titles', () => {
  const left = normalizeTitleTokens('Claim check before work and duplicate open PR guard');
  const right = normalizeTitleTokens('Claim check before work and duplicate open-PR guard');
  assert.ok(jaccardSimilarity(left, right) >= 0.6);
});

test('warns same-base Refs overlap without task id in branch or title', () => {
  const openPrs = [
    {
      number: 100,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/other-branch',
      title: 'Unrelated title',
      body: 'Refs #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'New work',
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.level, 'warn');
  assert.match(result.messages.join('\n'), /refs issue #2419/);
});

test('blocks same task id on same base (leading #n in title)', () => {
  const openPrs = [
    {
      number: 106,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/unrelated-branch',
      title: '#2419 Claim check follow-up',
      body: 'Refs #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'New work',
  });
  assert.equal(result.exitCode, 2);
  assert.equal(result.level, 'block');
});

test('blocks same task id on same base (issue in branch name)', () => {
  const openPrs = [
    {
      number: 100,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/issue-2419-duplicate-guard',
      title: 'Unrelated title',
      body: 'Refs #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'New work',
  });
  assert.equal(result.exitCode, 2);
  assert.equal(result.level, 'block');
});

test('warns same task id on different base (light-plan release allowed)', () => {
  const openPrs = [
    {
      number: 101,
      state: 'open',
      baseRefName: 'cursor/foo-integration-ab12',
      headRefName: 'cursor/foo-dev',
      title: 'Phase work',
      body: 'Refs #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/foo-integration-ab12',
    baseBranch: 'main',
    proposedTitle: 'Release integration to main',
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.level, 'warn');
});

test('phase PR on integration does not block release PR on main for same issue', () => {
  const openPrs = [
    {
      number: 102,
      state: 'open',
      baseRefName: 'cursor/plan-integration-ab12',
      headRefName: 'cursor/plan-dev',
      title: 'P2 — outcome',
      body: 'Refs #2419',
    },
  ];
  const release = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/plan-integration-ab12',
    baseBranch: 'main',
    proposedTitle: 'Release plan to main',
    integrationBranch: 'cursor/plan-integration-ab12',
  });
  assert.equal(release.exitCode, 0);
  assert.equal(release.level, 'warn');
});

test('exempts caller integration branch head from comparison', () => {
  const openPrs = [
    {
      number: 103,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/plan-integration-ab12',
      title: 'Plan integration branch',
      body: 'Refs #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/plan-dev',
    baseBranch: 'main',
    proposedTitle: 'Release',
    integrationBranch: 'cursor/plan-integration-ab12',
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.level, 'ok');
});

test('blocks similar title on same base', () => {
  const openPrs = [
    {
      number: 104,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/a',
      title: 'Claim check before work and duplicate open PR guard',
      body: 'Refs #9999',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/b',
    baseBranch: 'main',
    proposedTitle: 'Claim check before work and duplicate open PR guard fix',
  });
  assert.equal(result.exitCode, 2);
  assert.match(result.messages[0], /Jaccard/);
});

test('--force skips block on shared task id', () => {
  const openPrs = [
    {
      number: 105,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/issue-2419-fix',
      title: 'x',
      body: 'Refs #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/b',
    baseBranch: 'main',
    proposedTitle: 'y',
    force: true,
  });
  assert.equal(result.exitCode, 0);
});
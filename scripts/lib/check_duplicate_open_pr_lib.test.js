'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertOpenPrListComplete,
  closingKeywordIssueNumbers,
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

test('blocks same-base PR that closes the task with a closing keyword (unrelated branch and title)', () => {
  const openPrs = [
    {
      number: 120,
      state: 'open',
      baseRefName: 'main',
      headRefName: 'cursor/unrelated-branch',
      title: 'Tidy the notifier',
      body: 'Closes #2419',
    },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'Unrelated new work',
  });
  assert.equal(result.exitCode, 2);
  assert.equal(result.level, 'block');
  assert.equal(result.match.reason, 'closing-keyword-same-base');
});

test('--force skips the closing keyword block on the same base', () => {
  const openPrs = [
    { number: 121, state: 'open', baseRefName: 'main', headRefName: 'cursor/x', title: 'X', body: 'Fixes #2419' },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'Unrelated new work',
    force: true,
  });
  assert.equal(result.exitCode, 0);
  assert.notEqual(result.level, 'block');
});

test('closing keyword on a different base warns and does not block (light-plan release)', () => {
  const openPrs = [
    { number: 122, state: 'open', baseRefName: 'cursor/x-integration-ab12', headRefName: 'cursor/x-dev', title: 'Phase', body: 'Resolves #2419' },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'Release',
  });
  assert.equal(result.exitCode, 0);
  assert.notEqual(result.level, 'block');
  assert.match(result.messages.join('\n'), /closes task #2419 into cursor\/x-integration-ab12/);
  assert.doesNotMatch(result.messages.join('\n'), /refs issue/);
});

test('two titles with no words after stop-word removal do not block as similar', () => {
  const openPrs = [
    { number: 123, state: 'open', baseRefName: 'main', headRefName: 'cursor/y', title: 'the a', body: '' },
  ];
  const result = evaluateDuplicateOpenPr({
    openPrs,
    taskId: ISSUE,
    headBranch: 'cursor/new-branch',
    baseBranch: 'main',
    proposedTitle: 'and or',
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.level, 'ok');
});

test('closingKeywordIssueNumbers reads closing keywords only, not Refs', () => {
  const pr = { title: 'Fixes #5', body: 'Closes #7 and Refs #9, resolves #11' };
  assert.deepEqual([...closingKeywordIssueNumbers(pr)].sort((a, b) => a - b), [5, 7, 11]);
});

test('assertOpenPrListComplete refuses a list at the limit and passes below it', () => {
  assert.doesNotThrow(() => assertOpenPrListComplete(new Array(999).fill({}), 1000));
  assert.throws(() => assertOpenPrListComplete(new Array(1000).fill({}), 1000), /cannot see all open PRs/);
});


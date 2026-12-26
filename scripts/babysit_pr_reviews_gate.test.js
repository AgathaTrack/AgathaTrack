'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildCollectReport, primaryReviewHold } = require('./lib/babysit_pr_reviews_lib');
const { evaluateSecondaryGate } = require('./lib/secondary_review_eval');
const {
  resolveBabysitGateExit,
  EXIT_UNRESOLVED,
  EXIT_COPILOT_UNAVAILABLE,
  EXIT_SECONDARY_PENDING,
  EXIT_SECONDARY_BLOCKED,
  EXIT_PRIMARY_LIFECYCLE,
} = require('./lib/babysit_pr_reviews_gate');

const HEAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function baseReport(overrides = {}) {
  return buildCollectReport({
    prNumber: 1,
    copilot: { state: 'complete', reason: 'review_submitted', inlineCommentCount: 0 },
    threads: [],
    ...overrides,
  });
}

function attachSecondary(report, pull, opts = {}) {
  const decision = evaluateSecondaryGate({
    pull,
    reviews: opts.reviews || [],
    issueComments: opts.issueComments || [],
    effectiveMode: opts.effectiveMode || 'all',
  });
  report.secondary = decision.secondary;
  report.secondaryGate = { pass: decision.pass, exitCode: decision.exitCode };
  return report;
}

test('gate matrix: primary complete, secondary required pending => exit 4', () => {
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: HEAD },
  };
  const report = attachSecondary(baseReport(), pull);
  assert.equal(resolveBabysitGateExit(report), EXIT_SECONDARY_PENDING);
});

test('gate matrix: primary unavailable, secondary required pending => exit 4 (never 3)', () => {
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: HEAD },
  };
  const report = attachSecondary(
    baseReport({
      copilot: { state: 'pending', reason: 'review_requested', inlineCommentCount: 0 },
      timedOut: true,
    }),
    pull,
  );
  assert.equal(report.copilotUnavailable, true);
  assert.equal(report.mergeReady, false);
  assert.equal(resolveBabysitGateExit(report), EXIT_SECONDARY_PENDING);
});

test('gate matrix: primary unavailable, secondary not required => exit 3', () => {
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: HEAD },
  };
  const report = attachSecondary(
    baseReport({
      copilot: { state: 'pending', reason: 'review_requested', inlineCommentCount: 0 },
      timedOut: true,
    }),
    pull,
    { effectiveMode: 'off' },
  );
  assert.equal(resolveBabysitGateExit(report), EXIT_COPILOT_UNAVAILABLE);
});

test('gate matrix: unresolved conversations => exit 2 regardless of secondary', () => {
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: HEAD },
  };
  const report = attachSecondary(
    baseReport({
      copilot: { state: 'pending', reason: 'review_requested', inlineCommentCount: 0 },
      timedOut: true,
      threads: [{ isResolved: false, reviewer: 'copilot', author: 'copilot', path: 'a', line: 1, body: 'x', url: '', commentCount: 1 }],
    }),
    pull,
  );
  assert.equal(resolveBabysitGateExit(report), EXIT_UNRESOLVED);
});

test('gate matrix: secondary blocked => exit 5', () => {
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: 'not-a-sha' },
  };
  const report = attachSecondary(baseReport(), pull);
  assert.equal(resolveBabysitGateExit(report), EXIT_SECONDARY_BLOCKED);
});

test('gate matrix: primary complete, secondary satisfied => exit 0', () => {
  const fs = require('fs');
  const path = require('path');
  const fixtureDir = path.join(__dirname, 'fixtures/secondary_review/pr-2994');
  const reviews = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_reviews.json'), 'utf8'));
  const issueComments = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_issue_comments.json'), 'utf8'));
  const sha = '4f22333ccc794529e5b564a484686c86f86c0f70';
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha },
  };
  const report = attachSecondary(baseReport(), pull, { reviews, issueComments });
  assert.equal(resolveBabysitGateExit(report), 0);
});

test('gate matrix: primary lifecycle exit 7 beats stale secondary exit 4', () => {
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: HEAD },
  };
  const report = attachSecondary(baseReport({
    primaryLifecycle: {
      required: true,
      mergeAllowed: false,
      phase: 'missing',
      reason: 'primary_lifecycle_missing',
    },
    primaryLifecycleBlocksMerge: true,
  }), pull);
  assert.equal(resolveBabysitGateExit(report), EXIT_PRIMARY_LIFECYCLE);
});

test('gate matrix: primary unavailable with secondary satisfied => exit 3', () => {
  const fs = require('fs');
  const path = require('path');
  const fixtureDir = path.join(__dirname, 'fixtures/secondary_review/pr-2994');
  const reviews = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_reviews.json'), 'utf8'));
  const issueComments = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_issue_comments.json'), 'utf8'));
  const sha = '4f22333ccc794529e5b564a484686c86f86c0f70';
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha },
  };
  const report = attachSecondary(
    baseReport({
      copilot: { state: 'pending', reason: 'review_requested', inlineCommentCount: 0 },
      timedOut: true,
    }),
    pull,
    { reviews, issueComments },
  );
  assert.equal(resolveBabysitGateExit(report), EXIT_COPILOT_UNAVAILABLE);
});

test('primaryReviewHold: the Copilot timeout never overrides a pending Cursor fallback', () => {
  const pending = { state: 'pending', reason: 'review_requested', inlineCommentCount: 0 };
  const cursor = { ...pending, reviewerLogin: null, supersedesCopilot: false };
  assert.equal(primaryReviewHold(baseReport()), null);
  assert.equal(primaryReviewHold(baseReport({ copilot: pending }), { copilotWaitExpired: true }), null);
  assert.equal(
    primaryReviewHold(baseReport({ copilot: pending, cursor }), { copilotWaitExpired: true }),
    'primary_review_pending',
  );
});

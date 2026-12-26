'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildReviewCollectReport } = require('./lib/babysit_pr_reviews_lib');
const { buildStateCommentBody, STATES } = require('./lib/pr_review_request_lib');
const { evaluateSecondaryGate } = require('./lib/secondary_review_eval');
const {
  resolveBabysitGateExit,
  resolveBabysitWaitExit,
  EXIT_PRIMARY_LIFECYCLE,
  EXIT_COPILOT_UNAVAILABLE,
} = require('./lib/babysit_pr_reviews_gate');

const HEAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function agentPull() {
  return {
    state: 'open',
    draft: false,
    user: { login: 'pawpet-bot' },
    base: { ref: 'main', repo: { full_name: 'o/r' } },
    head: { ref: 'cursor/x', sha: HEAD, repo: { full_name: 'o/r' } },
    created_at: '2026-12-14T20:00:00Z',
    requested_reviewers: [],
  };
}

function gateReport(overrides = {}) {
  const pull = agentPull();
  const report = buildReviewCollectReport({
    prNumber: 7,
    pull,
    reviews: [],
    reviewComments: [],
    issueComments: overrides.issueComments || [],
    threads: [],
    timedOut: Boolean(overrides.timedOut),
    now: Date.parse('2026-12-14T21:00:00Z'),
  });
  const decision = evaluateSecondaryGate({ pull, reviews: [], issueComments: [], effectiveMode: 'off' });
  report.secondaryGate = { pass: decision.pass, exitCode: decision.exitCode };
  return report;
}

test('gate exit 7 when eligible agent PR has no primary lifecycle marker', () => {
  const report = gateReport();
  assert.equal(report.primaryLifecycle.phase, 'missing');
  assert.equal(resolveBabysitGateExit(report), EXIT_PRIMARY_LIFECYCLE);
  assert.equal(resolveBabysitWaitExit(report), EXIT_PRIMARY_LIFECYCLE);
});

test('gate exit 7 when configuration blocked (missing owner Copilot token)', () => {
  const comment = {
    id: 1,
    user: { login: 'github-actions[bot]' },
    body: buildStateCommentBody({ state: STATES.UNAVAILABLE, reason: 'missing_owner_copilot_token' }),
  };
  const report = gateReport({ issueComments: [comment] });
  assert.equal(resolveBabysitGateExit(report), EXIT_PRIMARY_LIFECYCLE);
});

test('gate exit 7 when a failed Copilot request is not a confirmed exception', () => {
  const comment = {
    id: 1,
    user: { login: 'github-actions[bot]' },
    body: buildStateCommentBody({ state: STATES.UNAVAILABLE, reason: 'copilot_request_failed' }),
  };
  const report = gateReport({ issueComments: [comment] });
  assert.equal(report.primaryLifecycle.mergeAllowed, false);
  assert.equal(resolveBabysitGateExit(report), EXIT_PRIMARY_LIFECYCLE);
});

test('gate exit 3 still allowed when lifecycle exception path recorded', () => {
  const comment = {
    id: 1,
    user: { login: 'github-actions[bot]' },
    body: buildStateCommentBody({ state: STATES.UNAVAILABLE, reason: 'primary_providers_unavailable' }),
  };
  const report = gateReport({ issueComments: [comment] });
  assert.equal(report.primaryLifecycle.mergeAllowed, true);
  assert.equal(resolveBabysitGateExit(report), EXIT_COPILOT_UNAVAILABLE);
});
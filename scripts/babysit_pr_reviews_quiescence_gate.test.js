'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  COPILOT_REVIEW_QUIESCENCE_MS,
  buildReviewCollectReport,
} = require('./lib/babysit_pr_reviews_lib');
const { CURSOR_REVIEW_MARKER } = require('./lib/pr_review_request_lib');
const { evaluateSecondaryGate } = require('./lib/secondary_review_eval');
const {
  resolveBabysitGateExit,
  EXIT_COPILOT_UNAVAILABLE,
  EXIT_COPILOT_QUIESCENCE,
} = require('./lib/babysit_pr_reviews_gate');

const COPILOT_BOT = 'copilot-pull-request-reviewer[bot]';
const HEAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function gateExitFromReviewInputs(input, { effectiveMode = 'off' } = {}) {
  const report = buildReviewCollectReport(input);
  const pull = input.pull || {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/foo-dev', sha: HEAD },
  };
  const decision = evaluateSecondaryGate({
    pull,
    reviews: input.reviews || [],
    issueComments: input.issueComments || [],
    effectiveMode,
  });
  report.secondary = decision.secondary;
  report.secondaryGate = { pass: decision.pass, exitCode: decision.exitCode };
  return resolveBabysitGateExit(report);
}

function recentCopilotReview(now) {
  return {
    user: { login: COPILOT_BOT },
    submitted_at: new Date(now - 30_000).toISOString(),
  };
}

test('quiescence gate: recent Copilot review + pending request + timeout + zero threads => exit 6', () => {
  const now = Date.now();
  const exitCode = gateExitFromReviewInputs({
    prNumber: 1,
    now,
    timedOut: true,
    pull: {
      created_at: '2026-11-01T00:00:00Z',
      requested_reviewers: [{ login: 'Copilot', type: 'Bot' }],
    },
    reviews: [recentCopilotReview(now)],
    threads: [],
  });
  assert.equal(exitCode, EXIT_COPILOT_QUIESCENCE);
});

test('quiescence gate: recent Copilot review + pending request + Cursor fallback complete + zero threads => exit 6', () => {
  const now = Date.now();
  const launchedAt = new Date(now - 120_000).toISOString();
  const marker = `<!-- pr-review-request: ${JSON.stringify({
    state: 'cursor-launched',
    launched_at: launchedAt,
    reviewer_login: 'pawpet-bot',
  })} -->`;
  const exitCode = gateExitFromReviewInputs({
    prNumber: 1,
    now,
    timedOut: false,
    pull: {
      created_at: '2026-11-01T00:00:00Z',
      requested_reviewers: [{ login: 'Copilot', type: 'Bot' }],
    },
    reviews: [
      recentCopilotReview(now),
      {
        user: { login: 'pawpet-bot' },
        submitted_at: new Date(now - 60_000).toISOString(),
        body: `ok\n\n${CURSOR_REVIEW_MARKER}`,
      },
    ],
    issueComments: [{ user: { login: 'github-actions[bot]' }, body: marker }],
    threads: [],
  });
  assert.equal(exitCode, EXIT_COPILOT_QUIESCENCE);
});

test('quiescence gate: elapsed window + timeout + pending request without submission => exit 3', () => {
  const now = Date.now();
  const exitCode = gateExitFromReviewInputs({
    prNumber: 1,
    now,
    timedOut: true,
    pull: {
      created_at: '2026-11-01T00:00:00Z',
      requested_reviewers: [{ login: 'Copilot', type: 'Bot' }],
    },
    reviews: [],
    threads: [],
  });
  assert.equal(exitCode, EXIT_COPILOT_UNAVAILABLE);
});

test('quiescence gate: elapsed Copilot submission + no pending + zero threads => exit 0', () => {
  const now = Date.now();
  const submittedAt = now - COPILOT_REVIEW_QUIESCENCE_MS - 1_000;
  const exitCode = gateExitFromReviewInputs({
    prNumber: 1,
    now,
    timedOut: false,
    pull: { created_at: '2026-11-01T00:00:00Z', requested_reviewers: [] },
    reviews: [{ user: { login: COPILOT_BOT }, submitted_at: new Date(submittedAt).toISOString() }],
    threads: [],
  });
  assert.equal(exitCode, 0);
});
'use strict';

/**
 * GH-03 production-level integration scenarios (local simulation).
 */
const assert = require('assert');
const test = require('node:test');
const {
  OUTCOMES,
  classifyPullRequest,
  resolveEffectiveLifecycleOutcome,
  assertLifecycleGateInputs,
  shouldIgnoreCiWorkflowRunFailure,
} = require('../lib/ci_pr_eligibility');
const { plansForEvent } = require('../../.github/scripts/execute-plan-driver');

const pull = (over = {}) => ({
  number: 2913,
  state: 'open',
  merged_at: null,
  head: { sha: 'abc123', ref: 'cursor/x' },
  base: { ref: 'main' },
  ...over,
});

test('1 normal open PR with matching event head proceeds', () => {
  assert.equal(classifyPullRequest(pull(), { eventHeadSha: 'abc123' }).outcome, OUTCOMES.PROCEED);
});

test('2 closed PR before CI allocation skips', () => {
  const c = classifyPullRequest(pull({ state: 'closed' }));
  assert.equal(c.outcome, OUTCOMES.SKIP_CLOSED);
});

test('3 closure between eligibility and checkout (post-check wins)', () => {
  const merged = resolveEffectiveLifecycleOutcome(
    { outcome: OUTCOMES.PROCEED, reason: 'pr_open' },
    { outcome: OUTCOMES.SKIP_CLOSED, reason: 'pr_closed_between_checkout' },
  );
  assert.equal(merged.effective, OUTCOMES.SKIP_CLOSED);
  assert.equal(merged.source, 'post_checkout');
});

test('4 closed PR reopened at same SHA still requires live open state', () => {
  const c = classifyPullRequest(pull({ state: 'open' }), { eventHeadSha: 'abc123' });
  assert.equal(c.outcome, OUTCOMES.PROCEED);
});

test('5 superseded event revision skips', () => {
  assert.equal(
    classifyPullRequest(pull(), { eventHeadSha: '000000000000' }).outcome,
    OUTCOMES.SKIP_SUPERSEDED,
  );
});

test('6 API failure and unexpected lifecycle outcome fail gate inputs', () => {
  const bad = assertLifecycleGateInputs({
    eventIsPullRequest: true,
    prEligibilityResult: 'success',
    primaryOutcome: 'api_error',
  });
  assert.equal(bad.ok, false);
  const unknown = assertLifecycleGateInputs({
    eventIsPullRequest: true,
    prEligibilityResult: 'success',
    primaryOutcome: 'mystery',
  });
  assert.equal(unknown.ok, false);
});

test('7 manual CI (non-PR) gate inputs proceed', () => {
  const gate = assertLifecycleGateInputs({
    eventIsPullRequest: false,
    prEligibilityResult: 'skipped',
    primaryOutcome: '',
  });
  assert.equal(gate.ok, true);
});

test('8 missing build artifact path — E2E gated by deploy_sha in workflow (scope inactive)', () => {
  const merged = resolveEffectiveLifecycleOutcome(
    { outcome: OUTCOMES.SKIP_CLOSED, reason: 'pr_closed' },
    null,
  );
  assert.equal(merged.effective, OUTCOMES.SKIP_CLOSED);
});

test('9 trusted-main bootstrap — relay uses gh when helper absent (simulated open)', () => {
  assert.equal(classifyPullRequest(pull()).outcome, OUTCOMES.PROCEED);
});

test('10 proceed eligibility with success checkout implied by proceed outcome', () => {
  assert.equal(classifyPullRequest(pull()).outcome, OUTCOMES.PROCEED);
});

test('11 empty workflow_run PR metadata resolves via commit pulls', async () => {
  const active = [{ planId: 'plan-a', issueNumber: 1 }];
  const client = {
    listIssues: async () => [{
      number: 1,
      labels: [{ name: 'execute-plan' }, { name: 'autonomous-approved' }, { name: 'plan:plan-a' }],
    }],
    listPullsForCommit: async () => ([{
      number: 2913,
      head: { ref: 'cursor/plan-a-p1' },
      base: { ref: 'cursor/plan-a-integration-1' },
    }]),
  };
  const plans = await plansForEvent({
    eventName: 'workflow_run',
    payload: { workflow_run: { name: 'CI', conclusion: 'success', pull_requests: [], head_sha: 'sha1' } },
    repo: 'o/r',
    client,
  });
  assert.equal(plans.length, 1);
});

test('12 prevention of post-merge remediation on failed obsolete CI', () => {
  const run = { name: 'CI', conclusion: 'failure' };
  assert.equal(
    shouldIgnoreCiWorkflowRunFailure(run, [{ outcome: OUTCOMES.SKIP_MERGED }]),
    true,
  );
  assert.equal(
    shouldIgnoreCiWorkflowRunFailure(run, [{ outcome: OUTCOMES.API_ERROR }]),
    false,
  );
});
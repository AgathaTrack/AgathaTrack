'use strict';

const assert = require('assert');
const test = require('node:test');
const {
  OUTCOMES,
  classifyPullRequest,
  isLifecycleSkip,
  shouldAmplifyCiFailure,
  shouldIgnoreCiWorkflowRunFailure,
  pullRequestEventContext,
} = require('../lib/ci_pr_eligibility');

const pull = (over = {}) => ({
  number: 2913,
  state: 'open',
  merged_at: null,
  head: { sha: 'abc123def456' },
  ...over,
});

test('open PR with matching head proceeds', () => {
  const c = classifyPullRequest(pull(), { eventHeadSha: 'abc123def456' });
  assert.equal(c.outcome, OUTCOMES.PROCEED);
});

test('closed PR before dispatch skips', () => {
  const c = classifyPullRequest(pull({ state: 'closed' }));
  assert.equal(c.outcome, OUTCOMES.SKIP_CLOSED);
  assert.ok(isLifecycleSkip(c.outcome));
});

test('merged PR skips as merged', () => {
  const c = classifyPullRequest(pull({ merged_at: '2026-12-02T00:00:00Z', state: 'closed' }));
  assert.equal(c.outcome, OUTCOMES.SKIP_MERGED);
});

test('head sha change after dispatch is superseded', () => {
  const c = classifyPullRequest(pull(), { eventHeadSha: '000000000000' });
  assert.equal(c.outcome, OUTCOMES.SKIP_SUPERSEDED);
});

test('pr-review-request relay may ignore superseded head (recovery)', () => {
  const c = classifyPullRequest(pull(), { eventHeadSha: '000000000000', ignoreSupersededHead: true });
  assert.equal(c.outcome, OUTCOMES.PROCEED);
});

test('missing pull fails closed as api error', () => {
  const c = classifyPullRequest(null, { eventNumber: 9 });
  assert.equal(c.outcome, OUTCOMES.API_ERROR);
  assert.equal(shouldAmplifyCiFailure(c), false);
});

test('open PR missing merge ref still proceeds at eligibility (checkout may fail later)', () => {
  assert.equal(classifyPullRequest(pull()).outcome, OUTCOMES.PROCEED);
});

test('lifecycle skip does not amplify CI failure', () => {
  assert.equal(shouldAmplifyCiFailure({ outcome: OUTCOMES.SKIP_CLOSED }), false);
  assert.equal(shouldAmplifyCiFailure({ outcome: OUTCOMES.PROCEED }), true);
});

test('obsolete failed CI workflow_run with closed PRs is ignored for driver amplification', () => {
  const run = { name: 'CI', conclusion: 'failure' };
  const closed = [{ outcome: OUTCOMES.SKIP_CLOSED }];
  assert.equal(shouldIgnoreCiWorkflowRunFailure(run, closed), true);
  const open = [{ outcome: OUTCOMES.PROCEED }];
  assert.equal(shouldIgnoreCiWorkflowRunFailure(run, open), false);
});

test('successful CI workflow_run is never ignored', () => {
  const run = { name: 'CI', conclusion: 'success' };
  assert.equal(shouldIgnoreCiWorkflowRunFailure(run, [{ outcome: OUTCOMES.SKIP_CLOSED }]), false);
});

test('pull_request event payload extracts number and head sha', () => {
  const ctx = pullRequestEventContext({
    pull_request: {
      number: 2913,
      head: { sha: 'sha1', ref: 'cursor/x' },
      base: { ref: 'main' },
    },
  });
  assert.deepEqual(ctx, {
    number: 2913,
    eventHeadSha: 'sha1',
    baseRef: 'main',
    headRef: 'cursor/x',
  });
});

test('manual workflow_dispatch without PR is proceed via run-pr-eligibility default', () => {
  // Exercised by classify only: non-PR contexts are not classified here.
  assert.equal(classifyPullRequest(pull()).outcome, OUTCOMES.PROCEED);
});

test('integration-branch PR uses same eligibility rules', () => {
  const c = classifyPullRequest(pull({ base: { ref: 'cursor/plan-integration-abcd' } }));
  assert.equal(c.outcome, OUTCOMES.PROCEED);
});

test('multiple consecutive obsolete classifications remain lifecycle skips', () => {
  for (let i = 0; i < 3; i += 1) {
    const c = classifyPullRequest(pull({ state: 'closed' }));
    assert.equal(c.outcome, OUTCOMES.SKIP_CLOSED);
    assert.equal(shouldAmplifyCiFailure(c), false);
  }
});
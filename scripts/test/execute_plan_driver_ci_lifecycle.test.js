'use strict';

const assert = require('assert');
const test = require('node:test');
const { plansForEvent } = require('../../.github/scripts/execute-plan-driver');
const { OUTCOMES } = require('../lib/ci_pr_eligibility');

const active = [
  { planId: 'plan-aaa', issueNumber: 1 },
  { planId: 'plan-bbb', issueNumber: 2 },
];

test('failed CI on closed PR does not allocate driver plans', async () => {
  const client = {
    listIssues: async ({ labels }) => (labels.includes('autonomous-approved')
      ? active.map((p) => ({
        number: p.issueNumber,
        labels: [{ name: 'execute-plan' }, { name: 'autonomous-approved' }, { name: `plan:${p.planId}` }],
      }))
      : []),
  };
  const resolvePull = async (n) => ({ number: n, state: 'closed', head: { sha: 'deadbeef' } });
  const payload = {
    workflow_run: {
      name: 'CI',
      conclusion: 'failure',
      pull_requests: [{ number: 99, head: { ref: 'cursor/plan-bbb-p2' }, base: { ref: 'cursor/plan-bbb-integration-1234' } }],
    },
  };
  const plans = await plansForEvent({
    eventName: 'workflow_run',
    payload,
    repo: 'o/r',
    client,
    resolvePull,
  });
  assert.deepEqual(plans, []);
});

test('failed CI on open PR still resolves plan', async () => {
  const client = {
    listIssues: async ({ labels }) => (labels.includes('autonomous-approved')
      ? active.map((p) => ({
        number: p.issueNumber,
        labels: [{ name: 'execute-plan' }, { name: 'autonomous-approved' }, { name: `plan:${p.planId}` }],
      }))
      : []),
  };
  const resolvePull = async () => ({ number: 1, state: 'open', head: { sha: 'cafebabe' } });
  const payload = {
    workflow_run: {
      name: 'CI',
      conclusion: 'failure',
      pull_requests: [{ number: 1, head: { ref: 'cursor/plan-bbb-p2' }, base: { ref: 'cursor/plan-bbb-integration-1234' } }],
    },
  };
  const plans = await plansForEvent({
    eventName: 'workflow_run',
    payload,
    repo: 'o/r',
    client,
    resolvePull,
  });
  assert.deepEqual(plans, [active[1]]);
});

test('merged skip outcome blocks remediation amplification', () => {
  const { shouldAmplifyCiFailure } = require('../lib/ci_pr_eligibility');
  assert.equal(shouldAmplifyCiFailure({ outcome: OUTCOMES.SKIP_MERGED }), false);
});

test('failed CI with empty pull_requests stays conservative on API error', async () => {
  const active = [{ planId: 'plan-a', issueNumber: 1 }];
  const client = {
    listIssues: async ({ labels }) => (labels.includes('autonomous-approved')
      ? active.map((p) => ({
        number: p.issueNumber,
        labels: [{ name: 'execute-plan' }, { name: 'autonomous-approved' }, { name: `plan:${p.planId}` }],
      }))
      : []),
    listPullsForCommit: async () => {
      throw new Error('rate limit');
    },
  };
  const plans = await plansForEvent({
    eventName: 'workflow_run',
    payload: { workflow_run: { name: 'CI', conclusion: 'failure', pull_requests: [], head_sha: 'abc' } },
    repo: 'o/r',
    client,
    resolvePull: async () => ({ number: 1, state: 'open', head: { sha: 'abc' } }),
  });
  assert.deepEqual(plans, active);
});
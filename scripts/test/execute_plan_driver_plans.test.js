'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { plansForEvent } = require('../../.github/scripts/execute-plan-driver');

const active = [{ planId: 'plan-aaa', issueNumber: 1 }, { planId: 'plan-bbb', issueNumber: 2 }];
const client = {
  listIssues: async ({ labels }) => (labels.includes('autonomous-approved')
    ? active.map((p) => ({
        number: p.issueNumber,
        labels: [
          { name: 'execute-plan' },
          { name: 'autonomous-approved' },
          { name: `plan:${p.planId}` },
        ],
      }))
    : [{ number: 2, labels: [] }]),
};

const dispatch = (overrides = {}) => plansForEvent({
  eventName: 'workflow_dispatch',
  payload: {},
  inputPlanId: '',
  inputHeadRef: '',
  inputBaseRef: '',
  repo: 'o/r',
  client,
  ...overrides,
});

test('workflow_dispatch with matching head_ref and base_ref resolves that plan only', async () => {
  assert.deepEqual(
    await dispatch({
      inputHeadRef: 'cursor/plan-aaa-p1',
      inputBaseRef: 'cursor/plan-aaa-integration-1234',
    }),
    [active[0]],
  );
});

test('workflow_dispatch with non-matching refs returns no plans', async () => {
  assert.deepEqual(await dispatch({ inputHeadRef: 'feature/x', inputBaseRef: 'main' }), []);
});

test('workflow_dispatch with empty or missing both refs returns all active plans', async () => {
  assert.deepEqual(await dispatch({}), active);
  assert.deepEqual(await dispatch({ inputHeadRef: '  ', inputBaseRef: '' }), active);
});

test('workflow_dispatch plan_id takes precedence over head_ref and base_ref', async () => {
  assert.deepEqual(
    await dispatch({
      inputPlanId: 'plan-bbb',
      inputHeadRef: 'cursor/plan-aaa-p1',
      inputBaseRef: 'cursor/plan-aaa-integration-1234',
    }),
    [{ planId: 'plan-bbb', issueNumber: 2 }],
  );
});

test('workflow_dispatch with only one non-empty ref uses fromRefs (not all active)', async () => {
  assert.deepEqual(
    await dispatch({ inputHeadRef: 'cursor/plan-bbb-p2', inputBaseRef: '' }),
    [active[1]],
  );
});

test('workflow_run CI with incomplete PR metadata reconciles to all active plans', async () => {
  assert.deepEqual(
    await plansForEvent({
      eventName: 'workflow_run',
      payload: {
        workflow_run: {
          name: 'CI',
          pull_requests: [{ head: { ref: 'cursor/plan-aaa-p1' } }],
        },
      },
      repo: 'o/r',
      client,
    }),
    active,
  );
});
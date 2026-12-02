'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { GitHubError } = require('../lib/execute_plan_github');
const {
  killSwitchAllocatesRunner,
  killSwitchDispatchesDriver,
  issueEventAllocatesDriver,
  workflowRunAllocatesDriver,
  eventAllocatesDriver,
} = require('../lib/execute_plan_driver_trigger');
const {
  dispatchExecutePlanDriver,
  isWorkflowUiDisabled,
  isUiDisabledDispatchError,
} = require('../lib/execute_plan_driver_dispatch');
const { normalizeKillSwitch } = require('../lib/execute_plan_kill_switch');

test('kill switch fail-safe: only on and dry-run allocate', () => {
  assert.equal(killSwitchAllocatesRunner('on'), true);
  assert.equal(killSwitchAllocatesRunner('dry-run'), true);
  assert.equal(killSwitchAllocatesRunner('off'), false);
  assert.equal(killSwitchDispatchesDriver('typo'), false);
  assert.equal(normalizeKillSwitch('yes'), 'off');
});

test('workflowRunAllocatesDriver reconciles incomplete CI metadata', () => {
  assert.equal(workflowRunAllocatesDriver({
    workflow_run: {
      name: 'CI',
      pull_requests: [{ head: { ref: 'cursor/plan-a-p1' } }],
    },
  }), true);
  assert.equal(workflowRunAllocatesDriver({
    workflow_run: {
      name: 'CI',
      pull_requests: [{ head: { ref: 'cursor/docs-only-0f99' }, base: { ref: 'main' } }],
    },
  }), false);
  assert.equal(workflowRunAllocatesDriver({ workflow_run: { name: 'CI', pull_requests: [] } }), true);
});

test('issue and dispatch filtering', async () => {
  assert.equal(issueEventAllocatesDriver({
    label: { name: 'bug' },
    issue: { labels: [{ name: 'execute-plan' }, { name: 'plan:foo' }] },
  }), false);

  const off = await dispatchExecutePlanDriver({}, { killSwitch: 'off' });
  assert.equal(off.reason, 'kill-switch-off');

  const nonPlan = await dispatchExecutePlanDriver({}, {
    head_ref: 'feature/docs',
    base_ref: 'main',
    killSwitch: 'on',
  });
  assert.equal(nonPlan.reason, 'non-plan-pr');
});

test('disabled workflow states and strict 422 skip', () => {
  assert.equal(isWorkflowUiDisabled('disabled'), true);
  assert.equal(isWorkflowUiDisabled('disabled_manually'), true);
  assert.equal(isWorkflowUiDisabled('active'), false);

  const disabled422 = new GitHubError(422, "Cannot trigger a 'workflow_dispatch' on a disabled workflow");
  const other422 = new GitHubError(422, 'Some other validation error');
  assert.equal(isUiDisabledDispatchError(disabled422), true);
  assert.equal(isUiDisabledDispatchError(other422), false);
  assert.equal(isUiDisabledDispatchError(new GitHubError(403, 'Forbidden')), false);
});

test('dispatch throws on preflight API failure; skips on disabled_manually', async () => {
  await assert.rejects(
    () => dispatchExecutePlanDriver({
      getWorkflow: async () => { throw new GitHubError(503, 'unavailable'); },
      dispatchWorkflow: async () => {},
    }, { plan_id: 'x', killSwitch: 'on' }),
    (e) => e instanceof GitHubError && e.status === 503,
  );

  await assert.rejects(
    () => dispatchExecutePlanDriver({
      getWorkflow: async () => { throw new GitHubError(404, 'Not Found'); },
      dispatchWorkflow: async () => {},
    }, { plan_id: 'x', killSwitch: 'on' }),
    (e) => e instanceof GitHubError && e.status === 404,
  );

  const client = {
    getWorkflow: async () => ({ state: 'disabled_manually' }),
    dispatchWorkflow: async () => { throw new Error('should not run'); },
  };
  const res = await dispatchExecutePlanDriver(client, { plan_id: 'plan-a', killSwitch: 'on' });
  assert.equal(res.reason, 'workflow-disabled');
});

test('eventAllocatesDriver schedule and manual all-active', () => {
  assert.equal(eventAllocatesDriver({ eventName: 'schedule', payload: {} }), true);
  assert.equal(eventAllocatesDriver({
    eventName: 'workflow_dispatch',
    payload: {},
    inputHeadRef: 'feature/x',
    inputBaseRef: 'main',
  }), false);
});
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { GitHubError } = require('../lib/execute_plan_github');
const {
  killSwitchAllocatesRunner,
  killSwitchDispatchesDriver,
  refsConcernExecutePlan,
  issueLabelAffectsDriver,
  issueEventAllocatesDriver,
  workflowRunAllocatesDriver,
  eventAllocatesDriver,
  isControlledWorkflowSkip,
} = require('../lib/execute_plan_driver_trigger');
const { dispatchExecutePlanDriver } = require('../lib/execute_plan_driver_dispatch');

test('kill switch fail-safe: only on and dry-run allocate', () => {
  assert.equal(killSwitchAllocatesRunner('on'), true);
  assert.equal(killSwitchAllocatesRunner('dry-run'), true);
  assert.equal(killSwitchAllocatesRunner('off'), false);
  assert.equal(killSwitchAllocatesRunner(''), false);
  assert.equal(killSwitchAllocatesRunner(undefined), false);
  assert.equal(killSwitchDispatchesDriver('typo'), false);
});

test('refsConcernExecutePlan uses planIdFromRefs shapes', () => {
  assert.equal(refsConcernExecutePlan({
    head_ref: 'cursor/plan-aaa-p1',
    base_ref: 'cursor/plan-aaa-integration-1234',
  }), true);
  assert.equal(refsConcernExecutePlan({ head_ref: 'docs/fix-readme', base_ref: 'main' }), false);
});

test('issue label filtering ignores unrelated labels on control issues', () => {
  assert.equal(issueLabelAffectsDriver('bug'), false);
  assert.equal(issueLabelAffectsDriver('autonomous-revoked'), true);
  assert.equal(issueEventAllocatesDriver({
    label: { name: 'bug' },
    issue: { labels: [{ name: 'execute-plan' }, { name: 'plan:foo' }] },
  }), false);
  assert.equal(issueEventAllocatesDriver({
    label: { name: 'autonomous-revoked' },
    issue: { labels: [{ name: 'execute-plan' }, { name: 'plan:foo' }] },
  }), true);
});

test('workflow_run CI filters non-plan PRs but reconciles empty PR list', () => {
  assert.equal(workflowRunAllocatesDriver({
    workflow_run: {
      name: 'CI',
      pull_requests: [{ head: { ref: 'cursor/docs-only-0f99' }, base: { ref: 'main' } }],
    },
  }), false);
  assert.equal(workflowRunAllocatesDriver({ workflow_run: { name: 'CI', pull_requests: [] } }), true);
  assert.equal(workflowRunAllocatesDriver({
    workflow_run: {
      name: 'CI',
      pull_requests: [{ head: { ref: 'cursor/plan-x-p1' }, base: { ref: 'cursor/plan-x-integration-abcd' } }],
    },
  }), true);
  assert.equal(workflowRunAllocatesDriver({ workflow_run: { name: 'Pre-UAT E2E', pull_requests: [] } }), true);
});

test('eventAllocatesDriver schedule and manual all-active always proceed', () => {
  assert.equal(eventAllocatesDriver({ eventName: 'schedule', payload: {} }), true);
  assert.equal(eventAllocatesDriver({
    eventName: 'workflow_dispatch',
    payload: {},
    inputPlanId: '',
    inputHeadRef: '',
    inputBaseRef: '',
  }), true);
});

test('eventAllocatesDriver workflow_dispatch with non-plan refs skips', () => {
  assert.equal(eventAllocatesDriver({
    eventName: 'workflow_dispatch',
    payload: {},
    inputHeadRef: 'feature/x',
    inputBaseRef: 'main',
  }), false);
});

test('isControlledWorkflowSkip recognises disabled workflow 422', () => {
  const err = new GitHubError(422, "Cannot trigger a 'workflow_dispatch' on a disabled workflow");
  assert.equal(isControlledWorkflowSkip(err), true);
  assert.equal(isControlledWorkflowSkip(new GitHubError(500, 'nope')), false);
});

test('dispatchExecutePlanDriver skips off, non-plan PR, and disabled workflow', async () => {
  const logs = [];
  const off = await dispatchExecutePlanDriver({}, { killSwitch: 'off', log: (s) => logs.push(s) });
  assert.equal(off.skipped, true);
  assert.equal(off.reason, 'kill-switch-off');

  const nonPlan = await dispatchExecutePlanDriver({}, {
    head_ref: 'cursor/docs-only',
    base_ref: 'main',
    killSwitch: 'on',
    log: () => {},
  });
  assert.equal(nonPlan.skipped, true);
  assert.equal(nonPlan.reason, 'non-plan-pr');

  let dispatched = false;
  const client = {
    getWorkflow: async () => ({ state: 'disabled' }),
    dispatchWorkflow: async () => { dispatched = true; },
  };
  const disabled = await dispatchExecutePlanDriver(client, {
    plan_id: 'plan-aaa',
    killSwitch: 'on',
    log: () => {},
  });
  assert.equal(disabled.skipped, true);
  assert.equal(disabled.reason, 'workflow-disabled');
  assert.equal(dispatched, false);

  const client2 = {
    getWorkflow: async () => ({ state: 'active' }),
    dispatchWorkflow: async (file, ref, inputs) => {
      assert.equal(file, 'execute-plan-driver.yml');
      assert.deepEqual(inputs, { plan_id: 'plan-aaa' });
      dispatched = true;
    },
  };
  const ok = await dispatchExecutePlanDriver(client2, { plan_id: 'plan-aaa', killSwitch: 'on' });
  assert.equal(ok.dispatched, true);
});
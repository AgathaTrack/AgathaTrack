'use strict';

/**
 * Canonical dispatch of execute-plan-driver.yml (relay, approve, internal).
 * GH-02: plan ref filter, kill switch, UI-disabled controlled skip, strict 422 handling.
 */

const { GitHubError } = require('./execute_plan_github');
const { killSwitchAllocatesRunner } = require('./execute_plan_kill_switch');
const { refsConcernExecutePlan } = require('./execute_plan_driver_trigger');

const DRIVER_WORKFLOW = 'execute-plan-driver.yml';
const DISPATCH_REF = 'main';

function isWorkflowUiDisabled(state) {
  return state === 'disabled' || state === 'disabled_manually';
}

/** Controlled skip only for GitHub's documented disabled-workflow dispatch refusal. */
function isUiDisabledDispatchError(err) {
  return (
    err instanceof GitHubError
    && err.status === 422
    && /cannot trigger a ['"]workflow_dispatch['"] on a disabled workflow/i.test(err.message)
  );
}

/**
 * @param {object} client — getWorkflow + dispatchWorkflow
 * @param {{ head_ref?: string, base_ref?: string, plan_id?: string, killSwitch?: string, log?: (s:string)=>void }} opts
 */
async function dispatchExecutePlanDriver(client, {
  head_ref = '',
  base_ref = '',
  plan_id = '',
  killSwitch = 'on',
  log = () => {},
} = {}) {
  if (!killSwitchAllocatesRunner(killSwitch)) {
    log('Driver dispatch skipped: EXECUTE_PLAN_DRIVER is off');
    return { skipped: true, reason: 'kill-switch-off', dispatched: false };
  }

  const inputs = {};
  const planId = String(plan_id || '').trim();
  if (planId) {
    inputs.plan_id = planId;
  } else {
    const head = String(head_ref || '').trim();
    const base = String(base_ref || '').trim();
    if (head || base) {
      if (!refsConcernExecutePlan({ head_ref: head, base_ref: base })) {
        log('Driver dispatch skipped: PR refs do not match an execute-plan branch shape');
        return { skipped: true, reason: 'non-plan-pr', dispatched: false };
      }
      if (head) inputs.head_ref = head;
      if (base) inputs.base_ref = base;
    }
  }

  let workflowState = 'active';
  if (client.getWorkflow) {
    try {
      const wf = await client.getWorkflow(DRIVER_WORKFLOW);
      workflowState = (wf && wf.state) || 'active';
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404) {
        log(`${DRIVER_WORKFLOW} not found; treating as UI-disabled`);
        workflowState = 'disabled';
      } else {
        throw e;
      }
    }
  }

  if (isWorkflowUiDisabled(workflowState)) {
    log('Driver dispatch skipped: workflow UI-disabled (controlled skip)');
    return { skipped: true, reason: 'workflow-disabled', dispatched: false };
  }

  try {
    await client.dispatchWorkflow(DRIVER_WORKFLOW, DISPATCH_REF, inputs);
    return { skipped: false, dispatched: true, reason: null };
  } catch (e) {
    if (isUiDisabledDispatchError(e)) {
      log('Driver dispatch skipped: workflow disabled (HTTP 422 race)');
      return { skipped: true, reason: 'workflow-disabled', dispatched: false };
    }
    throw e;
  }
}

module.exports = {
  dispatchExecutePlanDriver,
  DRIVER_WORKFLOW,
  DISPATCH_REF,
  isWorkflowUiDisabled,
  isUiDisabledDispatchError,
};
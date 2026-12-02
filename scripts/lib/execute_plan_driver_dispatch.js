'use strict';

/**
 * Dispatch execute-plan-driver.yml with GH-02 filtering and controlled skip on UI-disabled workflows.
 */

const {
  killSwitchDispatchesDriver,
  refsConcernExecutePlan,
  isControlledWorkflowSkip,
} = require('./execute_plan_driver_trigger');

const DRIVER_WORKFLOW = 'execute-plan-driver.yml';

/**
 * @param {object} client — GitHub client (read token); optional getWorkflow
 * @param {{ head_ref?: string, base_ref?: string, plan_id?: string, killSwitch?: string, log?: (s:string)=>void }} opts
 */
async function dispatchExecutePlanDriver(client, {
  head_ref = '',
  base_ref = '',
  plan_id = '',
  killSwitch = 'on',
  log = () => {},
} = {}) {
  if (!killSwitchDispatchesDriver(killSwitch)) {
    log('Driver dispatch skipped: EXECUTE_PLAN_DRIVER is off');
    return { skipped: true, reason: 'kill-switch-off' };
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
        return { skipped: true, reason: 'non-plan-pr' };
      }
      if (head) inputs.head_ref = head;
      if (base) inputs.base_ref = base;
    }
  }
  if (client.getWorkflow) {
    try {
      const wf = await client.getWorkflow(DRIVER_WORKFLOW);
      if (wf && wf.state === 'disabled') {
        log('Driver dispatch skipped: workflow is UI-disabled (controlled skip)');
        return { skipped: true, reason: 'workflow-disabled' };
      }
    } catch (e) {
      log(`Driver workflow state lookup failed (${e.message}); attempting dispatch`);
    }
  }
  try {
    await client.dispatchWorkflow(DRIVER_WORKFLOW, 'main', inputs);
    return { skipped: false, dispatched: true };
  } catch (e) {
    if (isControlledWorkflowSkip(e)) {
      log(`Driver dispatch skipped: ${e.message}`);
      return { skipped: true, reason: 'workflow-disabled' };
    }
    throw e;
  }
}

module.exports = { dispatchExecutePlanDriver, DRIVER_WORKFLOW };
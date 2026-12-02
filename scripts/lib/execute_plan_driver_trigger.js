'use strict';

/**
 * Execute-plan driver: when to allocate runners and when to dispatch workflow_dispatch.
 * Branch shapes come from planIdFromRefs only (no divergent naming rules).
 * Spec: GH-02 — trigger filtering and relay hardening.
 */

const { planIdFromRefs } = require('./execute_plan_plans');
const { normalizeKillSwitch } = require('./execute_plan_driver_actions');

const DRIVER_ISSUE_WAKE_LABELS = new Set([
  'execute-plan',
  'autonomous-approved',
  'autonomous-revoked',
  'plan:complete',
  'execute-plan-hold',
  'needs-owner',
]);

const UAT_DRIVER_WORKFLOWS = new Set([
  'CI',
  'Pre-UAT E2E',
  'Promote UAT (tag on merge to main)',
  'Deploy UAT (uat.agathatrack.com)',
]);

const DISPATCH_DISABLED_RE = /Cannot trigger a 'workflow_dispatch' on a disabled workflow/i;

/** `on` and `dry-run` allocate a runner; `off`, unset, and invalid values do not (fail-safe). */
function killSwitchAllocatesRunner(raw) {
  return normalizeKillSwitch(raw) !== 'off';
}

/** Skip relay/approve dispatch when off — avoids workflow_run records that only no-op. */
function killSwitchDispatchesDriver(raw) {
  return killSwitchAllocatesRunner(raw);
}

function refsConcernExecutePlan({ head_ref, base_ref }) {
  return Boolean(planIdFromRefs({ head_ref: head_ref || '', base_ref: base_ref || '' }));
}

function issueLabelAffectsDriver(labelName) {
  if (!labelName) return false;
  if (DRIVER_ISSUE_WAKE_LABELS.has(labelName)) return true;
  return labelName.startsWith('plan:');
}

/**
 * @param {{ label?: { name?: string }, issue?: { labels?: Array<{ name: string }|string> } }} payload
 */
function issueEventAllocatesDriver(payload) {
  if (!payload || !payload.issue) return false;
  const labelName = payload.label && payload.label.name;
  if (!issueLabelAffectsDriver(labelName)) return false;
  const labels = (payload.issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  return labels.includes('execute-plan');
}

/**
 * @param {{ workflow_run?: { name?: string, pull_requests?: Array<{ head?: { ref?: string }, base?: { ref?: string } }> } }} payload
 */
function workflowRunAllocatesDriver(payload) {
  const run = (payload && payload.workflow_run) || {};
  const name = run.name || '';
  if (!UAT_DRIVER_WORKFLOWS.has(name)) return false;
  if (name !== 'CI') return true;
  const prs = run.pull_requests || [];
  if (prs.length === 0) return true;
  return prs.some((pr) => refsConcernExecutePlan({
    head_ref: pr.head && pr.head.ref,
    base_ref: pr.base && pr.base.ref,
  }));
}

/**
 * @param {{ eventName: string, payload: object, inputPlanId?: string, inputHeadRef?: string, inputBaseRef?: string }} opts
 */
function eventAllocatesDriver(opts) {
  const {
    eventName,
    payload,
    inputPlanId = '',
    inputHeadRef = '',
    inputBaseRef = '',
  } = opts;
  if (eventName === 'schedule') return true;
  if (eventName === 'workflow_dispatch') {
    if (String(inputPlanId).trim()) return true;
    const head = String(inputHeadRef).trim();
    const base = String(inputBaseRef).trim();
    if (head || base) return refsConcernExecutePlan({ head_ref: head, base_ref: base });
    return true;
  }
  if (eventName === 'issues') return issueEventAllocatesDriver(payload);
  if (eventName === 'workflow_run') return workflowRunAllocatesDriver(payload);
  if (eventName === 'pull_request' || eventName === 'pull_request_target' || eventName === 'pull_request_review') {
    const pr = payload.pull_request;
    if (!pr) return false;
    return refsConcernExecutePlan({ head_ref: pr.head && pr.head.ref, base_ref: pr.base && pr.base.ref });
  }
  return true;
}

function isControlledWorkflowSkip(error) {
  if (!error) return false;
  const msg = String(error.message || error);
  if (DISPATCH_DISABLED_RE.test(msg)) return true;
  if (error.status === 422 && /disabled workflow/i.test(msg)) return true;
  return false;
}

module.exports = {
  killSwitchAllocatesRunner,
  killSwitchDispatchesDriver,
  refsConcernExecutePlan,
  issueLabelAffectsDriver,
  issueEventAllocatesDriver,
  workflowRunAllocatesDriver,
  eventAllocatesDriver,
  isControlledWorkflowSkip,
  UAT_DRIVER_WORKFLOWS,
  DRIVER_ISSUE_WAKE_LABELS,
};
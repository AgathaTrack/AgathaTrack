'use strict';

/**
 * `ISSUE_PIPELINE_V2_LABEL` (`go`) gates agent launches only; finishing writes run for every
 * engine-owned issue when pipeline v2 is live.
 */
const { pipelineV2Mode, pipelineV2ScopeLabel } = require('../../.github/scripts/pipeline-v2-owner');

/** @param {{ labels?: string[], env?: object }} input */
function launchAllowedByGoLabel({ labels = [], env = process.env } = {}) {
  if (pipelineV2Mode(env) !== 'on') {
    return false;
  }
  const scope = pipelineV2ScopeLabel(env);
  if (!scope) {
    return true;
  }
  return (labels || []).includes(scope);
}

/** Agent ring / launch / resume / doorbell actions need `go` when a scope label is configured. */
function actionRequiresLaunchScope(action) {
  if (!action || action.type === 'none') {
    return false;
  }
  if (action.agent) {
    return true;
  }
  switch (action.type) {
    case 'launch':
    case 'closeout-launch':
    case 'resume':
    case 'reassign':
    case 'request-spec':
    case 'spec-request':
    case 'review-request':
    case 'request-intent-review':
    case 'doorbell':
    case 'wake':
      return true;
    default:
      return false;
  }
}

/**
 * @param {{ action: object, labels?: string[], env?: object, live?: boolean }} input
 * @returns {boolean} when true, applyAction must not mutate GitHub (planned only).
 */
function shouldDryRunAction({ action, labels = [], env = process.env, live = true }) {
  if (!live) {
    return true;
  }
  if (actionRequiresLaunchScope(action) && !launchAllowedByGoLabel({ labels, env })) {
    return true;
  }
  return false;
}

/** Scope label from tick IO or env, for launch gating (`go`). */
function buildTickScopeEnv(io, processEnv = process.env) {
  const scopeLabel = io.scopeLabel !== undefined ? io.scopeLabel : String(processEnv.ISSUE_PIPELINE_V2_LABEL || '');
  return { scopeEnv: { ...processEnv, ISSUE_PIPELINE_V2_LABEL: scopeLabel } };
}

function prepareTickAction({ action, labels, env, live }) {
  const dryRun = shouldDryRunAction({ action, labels, env, live });
  return { dryRun, writesLive: live && !dryRun };
}

module.exports = {
  launchAllowedByGoLabel,
  actionRequiresLaunchScope,
  shouldDryRunAction,
  buildTickScopeEnv,
  prepareTickAction,
};
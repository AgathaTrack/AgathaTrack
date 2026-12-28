'use strict';

/**
 * Cooperative delivery Stage / actor guard (PR A). Fails closed for v2-owned issues.
 */

const { canonicalStage } = require('../issue_pipeline_v2_decide');
const { resolveOwnershipFromConfig } = require('./pipeline_authoritative_v2_config');
const {
  findWorkerAuthority,
  findPendingWorkerLaunch,
  findIssuePendingLaunch,
} = require('./pipeline_delivery_worker_evidence');
const { classifyMergeCloseoutEligibility } = require('./pipeline_delivery_closeout_evidence');
const { hasOwnerMergeApproval } = require('./pipeline_owner_merge_approval');
const { linksIssue } = require('./list_linked_prs');
const { isIntegrationBase } = require('./pr_delivery_title_rule');

const OPERATIONS = Object.freeze([
  'analyse',
  'request-delivery',
  'implement',
  'maintain-pr',
  'merge',
  'closeout',
  'handoff',
]);

/** @type {Readonly<Record<string, number>>} */
const EXIT = Object.freeze({
  allowed: 0,
  refused: 2,
  park: 4,
  launch_pending: 5,
});

const ORCHESTRATOR_ROLES = new Set(['ship-orchestrator', 'delivery-orchestrator']);
const WORKER_ROLES = new Set(['delivery-worker', 'babysit-worker', 'plan-driver', 'recovery-worker']);

const ANALYSIS_STAGES = new Set(['Backlog', 'To do', 'In analysis']);
const POST_MAIN = new Set(['In Main', 'In UAT', 'Done']);

function stageAllows(operation, stage) {
  if (operation === 'handoff') {
    return true;
  }
  if (ANALYSIS_STAGES.has(stage)) {
    return operation === 'analyse';
  }
  if (stage === 'Ready') {
    return operation === 'request-delivery' || ['implement', 'maintain-pr', 'merge', 'closeout'].includes(operation);
  }
  if (stage === 'In progress') {
    return operation === 'request-delivery' || ['implement', 'maintain-pr', 'merge', 'closeout'].includes(operation);
  }
  if (stage === 'In Main') {
    if (operation === 'implement' || operation === 'maintain-pr' || operation === 'merge') {
      return 'aat-only';
    }
    return operation === 'closeout';
  }
  if (POST_MAIN.has(stage) && stage !== 'In Main') {
    return operation === 'closeout';
  }
  return false;
}

function hasBlockingHold({ labels, blocked, manualOnly, factsUnreadable, configUnreadable }) {
  if (configUnreadable) {
    return { blocked: true, reason: 'config-unreadable', row: 'delivery.guard.config-unreadable' };
  }
  if (factsUnreadable) {
    return { blocked: true, reason: 'issue-unreadable', row: 'delivery.guard.issue-unreadable' };
  }
  if (manualOnly || labels.includes('manual-only')) {
    return { blocked: true, reason: 'manual-only', row: 'delivery.guard.manual-only' };
  }
  const hold = String(blocked || '').trim();
  if (hold) {
    return { blocked: true, reason: `blocked-${hold}`, row: 'delivery.guard.blocked' };
  }
  if (labels.some((name) => String(name).toLowerCase() === 'blocked-by')) {
    return { blocked: true, reason: 'blocked-by', row: 'delivery.guard.blocked-by' };
  }
  return { blocked: false };
}

function orchestratorForbidden(operation, role) {
  if (!ORCHESTRATOR_ROLES.has(role)) {
    return false;
  }
  return operation === 'implement' || operation === 'maintain-pr' || operation === 'merge' || operation === 'closeout';
}

function requiresWorkerEvidence(operation, role) {
  if (
    operation === 'handoff' ||
    operation === 'analyse' ||
    operation === 'request-delivery' ||
    operation === 'closeout'
  ) {
    return false;
  }
  if (ORCHESTRATOR_ROLES.has(role)) {
    return ['implement', 'maintain-pr', 'merge'].includes(operation);
  }
  if (!role || (!WORKER_ROLES.has(role) && role !== 'unidentified')) {
    return ['implement', 'maintain-pr', 'merge'].includes(operation);
  }
  if (role === 'unidentified') {
    return ['implement', 'maintain-pr', 'merge'].includes(operation);
  }
  return ['implement', 'maintain-pr', 'merge'].includes(operation);
}

/** Hand-driven programme (light-plan / execute-plan): babysit opens PRs without engine launch markers. */
function handDrivenProgrammeDelivery(input) {
  const labels = input.labels || [];
  return labels.includes('light-plan') || labels.includes('execute-plan');
}

/** Light-plan / execute-plan phase PRs into integration: babysit+ merge without engine launch markers. */
function programmePhaseIntegrationMerge(input) {
  const operation = String(input.operation || '');
  if (operation !== 'merge' && operation !== 'maintain-pr') {
    return false;
  }
  const baseRef = input.pull?.base?.ref || input.pull?.baseRefName || '';
  if (!isIntegrationBase(baseRef)) {
    return false;
  }
  const labels = input.labels || [];
  return labels.includes('light-plan') || labels.includes('execute-plan');
}

function deliveryLinkageFromPr(pr, issueNumber) {
  if (!pr) {
    return { linked: false, ambiguous: true };
  }
  const body = `${pr.body || ''}\n${pr.title || ''}`;
  if (!linksIssue(body, issueNumber)) {
    return { linked: false, ambiguous: false };
  }
  return { linked: true, ambiguous: false };
}

/**
 * @param {object} input
 * @returns {object} structured decision
 */
function evaluateDeliveryEligibility(input) {
  const operation = String(input.operation || '').trim();
  if (!OPERATIONS.includes(operation)) {
    return {
      allowed: false,
      exitCode: EXIT.refused,
      reason: 'unknown-operation',
      row: 'delivery.guard.unknown-operation',
      operation,
    };
  }

  const role = input.role ? String(input.role) : 'unidentified';
  const labels = input.labels || [];
  const explicitV2Session =
    labels.includes('ship-issue') || labels.includes('delivery-issue') || Boolean(input.explicitV2Session);

  const ownership = resolveOwnershipFromConfig({
    env: input.env,
    authoritativeMode: input.authoritativeMode,
    authoritativeModeReadable: input.authoritativeModeReadable !== false,
    scopeLabel: input.scopeLabel,
    scopeReadable: input.scopeReadable !== false,
    issueLabels: labels,
    explicitV2Session,
  });

  const stageRaw = input.stage;
  const ownerApprovedMerge =
    operation === 'merge' &&
    hasOwnerMergeApproval({
      pullComments: input.pullComments,
      owner: input.approvalOwner,
      pullNumber: input.pull?.number,
    });
  // An approved merge does not need the pipeline mode: the checks below then run as if v2 were live.
  const configUnreadable = ownership.ownership === 'unknown' && !ownerApprovedMerge;
  const factsUnreadable = input.issueReadable === false || configUnreadable;
  const stage = factsUnreadable ? null : canonicalStage(stageRaw);
  if (!factsUnreadable && !stage) {
    return {
      allowed: false,
      exitCode: EXIT.park,
      reason: 'unknown-stage',
      row: 'delivery.guard.unknown-stage',
      operation,
      ownership: ownership.ownership,
      stage: stageRaw,
    };
  }

  const stageName = stage || 'Backlog';

  if (ownership.ownership === 'confirmed-legacy' || ownership.ownership === 'confirmed-dry-run') {
    return {
      allowed: true,
      exitCode: EXIT.allowed,
      reason: 'legacy-path',
      row: `delivery.guard.${ownership.ownership}`,
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  if (ownership.ownership === 'pending-enrollment') {
    return {
      allowed: false,
      exitCode: EXIT.refused,
      reason: 'pending-enrollment',
      row: 'delivery.guard.pending-enrollment',
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  const hold = hasBlockingHold({
    labels,
    blocked: input.blocked,
    manualOnly: input.manualOnly,
    factsUnreadable,
    configUnreadable: configUnreadable && input.issueReadable !== false,
  });
  if (hold.blocked && operation !== 'handoff') {
    return {
      allowed: false,
      exitCode: operation === 'handoff' ? EXIT.allowed : EXIT.refused,
      reason: hold.reason,
      row: hold.row,
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  if (operation === 'handoff') {
    return {
      allowed: true,
      exitCode: EXIT.allowed,
      reason: 'handoff',
      row: 'delivery.guard.handoff',
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  if (input.missionDeliverPremature) {
    return {
      allowed: false,
      exitCode: EXIT.refused,
      reason: 'mission-deliver-premature',
      row: 'mission.deliver.premature',
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  if (orchestratorForbidden(operation, role)) {
    return {
      allowed: false,
      exitCode: EXIT.refused,
      reason: 'orchestrator-forbidden',
      row: 'PIPE-V2-D-CLOSE-003',
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  // A blank Stage reads as Backlog, but hand-started issues never get one: the owner may approve those.
  const stageGate = ownerApprovedMerge && input.stageUnset === true ? true : stageAllows(operation, stageName);
  if (stageGate === false) {
    return {
      allowed: false,
      exitCode: EXIT.refused,
      reason: 'stage-ineligible',
      row: operation === 'request-delivery' ? 'mission.deliver.premature' : 'delivery.guard.stage-ineligible',
      operation,
      ownership: ownership.ownership,
      stage: stageName,
    };
  }

  // Exclusive aat-remediation scan uses purposeAllow ['aat-remediation'] in the `aat-only` stage gate.
  // Implementation-stage runs may also bind via v2:aat-relaunch when purposeAllow includes the default launch purpose.
  const { DEFAULT_LAUNCH_PURPOSE } = require('./pipeline_launch_default_purpose');
  const purposeAllow =
    role === 'babysit-worker'
      ? ['babysit', 'closeout']
      : [DEFAULT_LAUNCH_PURPOSE, 'babysit', 'closeout', 'resume'].filter(Boolean);

  // Approval skips the launch-evidence check, so it must wait for a pending launch of any purpose.
  const pendingPurposes =
    role === 'babysit-worker' && !ownerApprovedMerge ? ['babysit', 'closeout'] : [DEFAULT_LAUNCH_PURPOSE, 'closeout'].filter(Boolean);
  if (ownerApprovedMerge) pendingPurposes.push('babysit');
  const needsWorkerEvidence =
    requiresWorkerEvidence(operation, role) &&
    !programmePhaseIntegrationMerge(input) &&
    !(handDrivenProgrammeDelivery(input) && ['implement', 'maintain-pr', 'merge'].includes(operation));
  if (ownerApprovedMerge || (needsWorkerEvidence && ['implement', 'maintain-pr', 'merge'].includes(operation))) {
    const pending = findPendingWorkerLaunch({
      comments: input.comments,
      engineLogins: input.engineLogins,
      pipelineAgentId: input.pipelineAgentId,
      purposes: pendingPurposes,
    });
    const issuePending = findIssuePendingLaunch({
      comments: input.comments,
      engineLogins: input.engineLogins,
      purposes: pendingPurposes,
    });
    if (pending || ((ownerApprovedMerge || !WORKER_ROLES.has(role)) && issuePending)) {
      return {
        allowed: false,
        exitCode: EXIT.launch_pending,
        reason: 'launch-pending',
        row: 'delivery.guard.launch-pending',
        operation,
        ownership: ownership.ownership,
        stage: stageName,
      };
    }
  }

  if (stageGate === 'aat-only') {
    const aat = findWorkerAuthority({
      comments: input.comments,
      engineLogins: input.engineLogins,
      pipelineAgentId: input.pipelineAgentId,
      purposeAllow: ['aat-remediation'],
    });
    if (!aat) {
      return {
        allowed: false,
        exitCode: EXIT.refused,
        reason: 'in-main-without-remediation',
        row: 'PIPE-AAT-D-021',
        operation,
        ownership: ownership.ownership,
        stage: stageName,
      };
    }
  }

  if (needsWorkerEvidence && !ownerApprovedMerge) {
    if (!WORKER_ROLES.has(role) || !input.pipelineAgentId) {
      return {
        allowed: false,
        exitCode: EXIT.refused,
        reason: 'no-worker-authority',
        row: 'delivery.guard.no-worker-authority',
        operation,
        ownership: ownership.ownership,
        stage: stageName,
      };
    }
    const authority = findWorkerAuthority({
      comments: input.comments,
      engineLogins: input.engineLogins,
      pipelineAgentId: input.pipelineAgentId,
      purposeAllow,
    });
    if (!authority || authority.record?.purpose === 'closeout') {
      return {
        allowed: false,
        exitCode: EXIT.refused,
        reason: 'no-worker-authority',
        row: 'delivery.guard.no-worker-authority',
        operation,
        ownership: ownership.ownership,
        stage: stageName,
      };
    }
  }

  if (operation === 'closeout' && input.pull) {
    const linkage = deliveryLinkageFromPr(input.pull, input.issueNumber);
    if (linkage.ambiguous && input.issueNumber) {
      return {
        allowed: false,
        exitCode: EXIT.refused,
        reason: 'ambiguous-linkage',
        row: 'delivery.guard.ambiguous-linkage',
        operation,
        ownership: ownership.ownership,
        stage: stageName,
      };
    }
    if (input.pull.merged_at || input.mergedAt) {
      const classification = classifyMergeCloseoutEligibility({
        comments: input.comments,
        engineLogins: input.engineLogins,
        mergedAt: input.pull.merged_at || input.mergedAt,
        pullNumber: input.pull.number,
        mergeSha: input.pull.merge_commit_sha,
        pull: input.pull,
        issueNumber: input.issueNumber,
        labels: input.labels,
        ownerAssignee: input.ownerAssignee,
      });
      if (classification === 'confirmed-premature') {
        return {
          allowed: false,
          exitCode: EXIT.refused,
          reason: 'premature-merge',
          row: 'delivery.guard.premature-merge',
          operation,
          ownership: ownership.ownership,
          stage: stageName,
          mergeClass: classification,
        };
      }
      if (classification === 'unknown') {
        return {
          allowed: false,
          exitCode: EXIT.refused,
          reason: 'closeout-unknown',
          row: 'delivery.guard.closeout-unknown',
          operation,
          ownership: ownership.ownership,
          stage: stageName,
          mergeClass: classification,
        };
      }
    }
  }

  if (input.callerIssueNumber && input.issueNumber && input.callerIssueNumber !== input.issueNumber) {
    const pr = input.pull;
    if (pr && !linksIssue(`${pr.body}\n${pr.title}`, input.issueNumber)) {
      return {
        allowed: false,
        exitCode: EXIT.refused,
        reason: 'caller-issue-mismatch',
        row: 'delivery.guard.caller-issue-mismatch',
        operation,
        ownership: ownership.ownership,
        stage: stageName,
      };
    }
  }

  return {
    allowed: true,
    exitCode: EXIT.allowed,
    reason: 'clear',
    row: 'delivery.guard.clear',
    operation,
    ownership: ownership.ownership,
    stage: stageName,
  };
}

module.exports = {
  OPERATIONS,
  EXIT,
  evaluateDeliveryEligibility,
  deliveryLinkageFromPr,
  stageAllows,
};
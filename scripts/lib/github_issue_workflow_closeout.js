'use strict';

const { unassignPoolAgents } = require('../issue_pipeline_v2_apply');
const { applyOwnerAssigneeOverride, loadConfig } = require('../issue_pipeline_v2_config');
const { deliveryMethod } = require('../issue_pipeline_v2_launch');
const { dodComplete, untickedDeliveryDoDRows } = require('./delivery_dod');
const { prLinksIssue } = require('./list_linked_prs');
const { findOpenLinkedPrsStrict, LinkedPrVerificationError } = require('./strict_open_linked_prs');
const { editIssueLabels } = require('./github_issue_workflow_labels');
const {
  buildForceOverrideComment,
  callerContextFromEnv,
  evaluateCloseOutClaim,
} = require('./github_issue_workflow_claim');
const { loadIssueWorkflowFacts } = require('./github_issue_workflow_issue_facts');
const {
  buildDeliveredComment,
  buildNoWorkComment,
  buildMergedUnfinishedComment,
  findDeliveredMarkerForPr,
  listActiveNoWorkMarkers,
  DELIVERY_RECORDED_LABEL,
} = require('./github_issue_workflow_markers');
const { refusal } = require('./github_issue_workflow_strict_cli');
const { isDeliveryRecordAuthor } = require('./github_issue_workflow_delivery_recorded');
const { isLightPlanIssue } = require('./pipeline_light_plan_start');
const { evaluateDeliveryEligibility } = require('./pipeline_delivery_eligibility');
const {
  readAuthoritativePipelineConfig,
  resolveOwnershipFromConfig,
} = require('./pipeline_authoritative_v2_config');

/** Launch label when `ISSUE_PIPELINE_V2_LABEL` cannot be read (some agent sessions get 403 on repo variables). */
const DEFAULT_LAUNCH_LABEL = 'go';

/**
 * Label that lets the engine launch acceptance (GITHUB-ISSUE-WORKFLOW-R-013), or null when none is needed.
 * Only light-plans: starting one approves its acceptance run too.
 */
function acceptanceLaunchLabel({ facts, auth }) {
  const { labels } = facts;
  if (!isLightPlanIssue({ labels, issue: facts })) return null;
  const label = auth.scopeReadable ? String(auth.scopeLabel || '').trim() : DEFAULT_LAUNCH_LABEL;
  return label && !labels.includes(label) ? label : null;
}

const SHIM_STAGES = new Set(['To do', 'In analysis']);
const DELIVERY_STAGES = new Set(['In progress', 'In Main', 'In UAT']);
/** Stages at or past In Main need no Stage move after delivery is recorded. */
const DELIVERED_STAGES = new Set(['In Main', 'In UAT', 'Done']);

function isAnalysisShim(stage) {
  return SHIM_STAGES.has(String(stage || '').trim());
}

function isDeliveryCloseoutStage(stage) {
  return DELIVERY_STAGES.has(String(stage || '').trim());
}

function evaluateIssueGate(facts) {
  if (facts.manualOnly) {
    return refusal('finish-work-refused', 'finish-work refused: issue is manual-only');
  }
  if (facts.humanHold) {
    return refusal(
      'finish-work-refused',
      `finish-work refused: human hold Blocked=${facts.blocked || 'paused'}`,
    );
  }
  return { ok: true };
}

async function validateDeliveryPr({ client, issueNumber, prNumber }) {
  let pull;
  try {
    pull = await client.getPull(prNumber);
  } catch {
    return refusal('finish-work-refused', `finish-work refused: PR #${prNumber} not found`);
  }
  if (!prLinksIssue(pull, issueNumber)) {
    return refusal(
      'finish-work-refused',
      `finish-work refused: PR #${prNumber} does not link issue #${issueNumber}`,
    );
  }
  if (!pull.merged) {
    return refusal('finish-work-refused', `finish-work refused: PR #${prNumber} is not merged`);
  }
  const base = pull.base?.ref || pull.base?.label?.split(':').pop();
  if (base !== 'main') {
    return refusal(
      'finish-work-refused',
      `finish-work refused: PR #${prNumber} merged into ${base}, not main`,
    );
  }
  return { ok: true, pull };
}

async function validateNoOpenLinkedPrs(client, issueNumber) {
  try {
    const open = await findOpenLinkedPrsStrict(client, issueNumber);
    if (open.length > 0) {
      return refusal(
        'finish-work-refused',
        `finish-work refused: open linked PR(s) #${open.map((pr) => pr.number).join(', #')}`,
        { openLinkedPrs: open.map((pr) => pr.number) },
      );
    }
    return { ok: true };
  } catch (err) {
    const reason = err instanceof LinkedPrVerificationError ? err.reason : 'linked-pr-verification-failed';
    return refusal('finish-work-refused', 'finish-work refused: could not verify open linked PRs', {
      detail: reason,
      message: err?.message,
    });
  }
}

/** C6: trusted delivered marker for this PR already on the issue. */
function idempotentDelivered(comments, config, prNumber, trustedLogin) {
  const existing = findDeliveredMarkerForPr(comments, prNumber);
  if (!existing) {
    return null;
  }
  if (!isDeliveryRecordAuthor(existing.author, config)) {
    return refusal(
      'finish-work-refused',
      `finish-work refused: v2:delivered for PR #${prNumber} already exists from untrusted author`,
    );
  }
  return { ok: true, idempotent: 'delivered-marker', existing };
}

/** C7: busy already clear with no new delivery action requested. */
function idempotentBusyClear(facts, { prNumber, noWork }) {
  if (facts.busy || prNumber != null || noWork) {
    return null;
  }
  return { ok: true, idempotent: 'busy-already-clear' };
}

async function finishWorkCore({
  issueNumber,
  client,
  config,
  prNumber,
  noWork = false,
  reason,
  body: prose,
  by,
  dryRun = false,
  force = false,
  postComment,
  listComments,
  factsLoader = loadIssueWorkflowFacts,
  now = Date.now(),
  caller = callerContextFromEnv(),
}) {
  if (force && !String(reason || '').trim()) {
    return refusal('finish-work-refused', 'finish-work refused: --force requires --reason');
  }
  const workflowConfig = applyOwnerAssigneeOverride(config || loadConfig(), process.env.AGENT_ASSIGNEE);
  const facts = await factsLoader({ client, issueNumber, config: workflowConfig });
  const gate = evaluateIssueGate(facts);
  if (!gate.ok) {
    return gate;
  }

  const comments =
    typeof listComments === 'function'
      ? await listComments(issueNumber)
      : await client.listIssueComments(issueNumber);

  const me = await client.getAuthenticatedUser();
  const actor = by || me.login;
  const method = deliveryMethod(facts.body);
  const stage = String(facts.stage || '').trim();

  // Merged work (`--pr`) and `--no-work` are accepted at every Stage; only a bare call is steered.
  if (prNumber == null && !noWork) {
    if (isAnalysisShim(stage)) {
      return refusal(
        'finish-work-refused',
        'finish-work refused: pass --pr <merged PR> if the work is merged, otherwise use release-work --issue <n>',
      );
    }
    if (isDeliveryCloseoutStage(stage) || (facts.busy && (stage === 'Ready' || !stage))) {
      return refusal(
        'finish-work-refused',
        'finish-work refused: delivery close-out requires --pr <merged PR> or --no-work --reason',
      );
    }
  }
  if (noWork && stage === 'Done') {
    return refusal('finish-work-refused', 'finish-work refused: Stage Done is delivered work; --no-work does not apply');
  }

  if (noWork && listActiveNoWorkMarkers(comments, workflowConfig.engine?.logins || []).length > 0) {
    return refusal('finish-work-refused', 'finish-work refused: v2:no-work already recorded');
  }

  const claim = evaluateCloseOutClaim({
    comments,
    now,
    config: workflowConfig,
    issueBody: facts.body,
    labels: facts.labels,
    stage: facts.stage,
    engineLogins: workflowConfig.engine?.logins || [],
    limits: workflowConfig.limits,
    caller,
    leaseId: null,
    force,
    method,
  });
  if (!claim.ok) {
    return refusal('finish-work-refused', claim.reason, { holder: claim.holder });
  }

  const idle = idempotentBusyClear(facts, { prNumber, noWork });
  if (idle) {
    if (dryRun) {
      return { ...idle, dryRun: true, issueNumber, stage: facts.stage };
    }
    return idle;
  }

  let commentPlan = null;
  let markerKind = null;
  let skipComment = false;
  let launchLabel = null;

  if (prNumber != null) {
    const auth = await readAuthoritativePipelineConfig({
      fetchVariable: client.getActionsVariable
        ? (name) => client.getActionsVariable(name).then((d) => d?.value ?? '')
        : undefined,
    });
    const ownership = resolveOwnershipFromConfig({
      authoritativeMode: auth.authoritativeMode,
      authoritativeModeReadable: auth.authoritativeModeReadable,
      scopeLabel: auth.scopeLabel,
      scopeReadable: auth.scopeReadable,
      issueLabels: facts.labels,
      env: process.env,
    });
    if (ownership.ownership === 'live-v2') {
      const prForGuard = await client.getPull(prNumber).catch(() => null);
      const closeDecision = evaluateDeliveryEligibility({
        operation: 'closeout',
        role: caller.pipelineAgentId ? 'delivery-worker' : 'unidentified',
        stage: facts.stage,
        labels: facts.labels,
        blocked: facts.blocked,
        manualOnly: facts.manualOnly,
        comments,
        engineLogins: workflowConfig.engine?.logins || [],
        pipelineAgentId: caller.pipelineAgentId,
        issueNumber,
        pull: prForGuard,
        authoritativeMode: auth.authoritativeMode,
        authoritativeModeReadable: auth.authoritativeModeReadable,
        scopeLabel: auth.scopeLabel,
        scopeReadable: auth.scopeReadable,
        env: process.env,
      });
      if (!closeDecision.allowed) {
        return refusal('finish-work-refused', `finish-work refused: ${closeDecision.reason}`, {
          row: closeDecision.row,
        });
      }
    }

    launchLabel = stage === 'Done' ? null : acceptanceLaunchLabel({ facts, auth });

    const dup = idempotentDelivered(comments, workflowConfig, prNumber, actor);
    if (dup && !dup.ok) {
      return dup;
    }
    if (dup?.idempotent) {
      markerKind = 'delivered';
      skipComment = true;
    } else {
      const prCheck = await validateDeliveryPr({ client, issueNumber, prNumber });
      if (!prCheck.ok) {
        return prCheck;
      }
      const openCheck = await validateNoOpenLinkedPrs(client, issueNumber);
      if (!openCheck.ok) {
        return openCheck;
      }
      if (!dodComplete(facts.body)) {
        const sample = untickedDeliveryDoDRows(facts.body);
        return refusal('finish-work-refused', 'finish-work refused: delivery Definition of Done incomplete', {
          missing: sample,
          hint: buildMergedUnfinishedComment(prNumber),
        });
      }
      commentPlan = buildDeliveredComment(prNumber, prose);
      markerKind = 'delivered';
    }
  } else if (noWork) {
    commentPlan = buildNoWorkComment({ reason, by: actor, prose });
    markerKind = 'no-work';
  }

  // The override marker is posted only once every check has passed, and never on a dry run (#3046 review).
  const forceComment = force ? buildForceOverrideComment(reason) : null;
  const plan = {
    ok: true,
    dryRun,
    issueNumber,
    stage: facts.stage,
    markerKind,
    wouldPostForceComment: forceComment,
    wouldPostComment: commentPlan,
    wouldAddLabels: [
      ...(prNumber != null && !DELIVERED_STAGES.has(stage) ? [DELIVERY_RECORDED_LABEL] : []),
      ...(launchLabel ? [launchLabel] : []),
    ],
    wouldRemoveLabels: ['busy', 'queued'],
    wouldUnassignCaller: facts.assignees.includes(me.login),
    wouldCloseNotPlanned: Boolean(noWork),
  };

  if (dryRun) {
    return plan;
  }

  const forceResult = forceComment ? await postComment(issueNumber, forceComment) : { skipped: true };

  // Label first: the delivery comment wakes the engine, which must already see the request.
  if (plan.wouldAddLabels.includes(DELIVERY_RECORDED_LABEL)) {
    await editIssueLabels(client, issueNumber, { add: [DELIVERY_RECORDED_LABEL] });
  }

  let commentResult = { skipped: true };
  if (commentPlan && !skipComment) {
    commentResult = await postComment(issueNumber, commentPlan);
  } else if (skipComment) {
    commentResult = { skipped: true, idempotent: 'delivered-marker' };
  }

  // Last, and while `busy` still holds the issue: at Ready the label alone would launch a second delivery.
  if (launchLabel) {
    await editIssueLabels(client, issueNumber, { add: [launchLabel] });
  }

  const labelResult = await editIssueLabels(client, issueNumber, { remove: ['busy', 'queued'] });
  const assignees = unassignPoolAgents(facts.assignees, workflowConfig);
  const next = assignees.filter((login) => login !== me.login);
  const assignResult =
    next.length !== facts.assignees.length
      ? await client.updateIssue(issueNumber, { assignees: next })
      : { skipped: true };

  let closeResult = { skipped: true };
  if (noWork) {
    closeResult = await client.updateIssue(issueNumber, {
      state: 'closed',
      state_reason: 'not_planned',
    });
  }

  return {
    ok: true,
    markerKind,
    launchLabel,
    forceComment: forceResult,
    comment: commentResult,
    labels: labelResult,
    assignees: assignResult,
    close: closeResult,
  };
}

module.exports = {
  SHIM_STAGES,
  DELIVERY_STAGES,
  isAnalysisShim,
  isDeliveryCloseoutStage,
  evaluateIssueGate,
  validateDeliveryPr,
  finishWork: finishWorkCore,
  finishWorkCore,
};
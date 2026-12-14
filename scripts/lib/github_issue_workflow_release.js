'use strict';

const { unassignPoolAgents } = require('../issue_pipeline_v2_apply');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { editIssueLabels } = require('./github_issue_workflow_labels');
const {
  callerContextFromEnv,
  evaluateStartWorkClaim,
} = require('./github_issue_workflow_claim');
const { loadIssueWorkflowFacts } = require('./github_issue_workflow_issue_facts');
const { refusal } = require('./github_issue_workflow_strict_cli');

/**
 * release-work A3: never posts delivery markers; clears `busy` / `queued` when allowed.
 */
/** A3 release-work allow table (behaviour doc §Close-out CLI). */
function evaluateReleaseWorkGate(facts) {
  if (facts.manualOnly) {
    return refusal('release-not-permitted', 'release-work refused: issue is manual-only', {
      reason: 'release-not-permitted',
    });
  }
  if (facts.humanHold) {
    return refusal(
      'release-not-permitted',
      `release-work refused: human hold Blocked=${facts.blocked || 'paused'}`,
      { reason: 'release-not-permitted' },
    );
  }
  if (!facts.stage && facts.stage !== '') {
    return refusal('state-unreadable', 'release-work refused: Stage unreadable', {
      reason: 'state-unreadable',
    });
  }
  const stage = String(facts.stage || '').trim();
  if (stage === 'Done') {
    return refusal('release-not-permitted', 'release-work refused: Stage is Done', {
      reason: 'release-not-permitted',
    });
  }
  const nonDeliveryStages = new Set(['To do', 'In analysis', 'In Main', 'In UAT']);
  if (nonDeliveryStages.has(stage)) {
    return { ok: true };
  }
  const blocked = String(facts.blocked || '').trim().toLowerCase();
  const deliveryBlocked = new Set(['stalled', 'launch-failed', 'question']);
  if ((stage === 'In progress' || stage === 'Ready') && deliveryBlocked.has(blocked)) {
    return { ok: true };
  }
  if (stage === 'In progress' || stage === 'Ready') {
    return refusal(
      'release-not-permitted',
      'release-work refused: use finish-work --issue <n> --pr <merged PR> for delivery close-out (or --no-work when validated)',
      { reason: 'release-not-permitted' },
    );
  }
  if (stage === '') {
    return { ok: true };
  }
  return refusal('release-not-permitted', `release-work refused: Stage ${stage}`, {
    reason: 'release-not-permitted',
  });
}

async function releaseWork({
  issueNumber,
  client,
  config,
  body: prose,
  reason = null,
  by,
  dryRun = false,
  postComment,
  listComments,
  now = Date.now(),
  caller = callerContextFromEnv(),
}) {
  const workflowConfig = config || loadConfig();
  const facts = await loadIssueWorkflowFacts({ client, issueNumber, config: workflowConfig });
  const gate = evaluateReleaseWorkGate(facts);
  if (!gate.ok) {
    return gate;
  }

  const comments =
    typeof listComments === 'function'
      ? await listComments(issueNumber)
      : await client.listIssueComments(issueNumber);

  const claim = evaluateStartWorkClaim({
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
    force: false,
  });
  if (!claim.ok) {
    return refusal('release-work-refused', claim.reason, { holder: claim.holder });
  }

  const me = await client.getAuthenticatedUser();
  const actor = by || me.login;
  const releaseBody =
    prose ||
    [
      'Work released on this issue (busy cleared; no delivery marker).',
      reason ? `Reason: ${reason}` : null,
    ]
      .filter(Boolean)
      .join('\n');

  const plan = {
    ok: true,
    dryRun,
    issueNumber,
    by: actor,
    stage: facts.stage,
    wouldPostComment: Boolean(releaseBody),
    wouldRemoveLabels: ['busy', 'queued'],
    wouldUnassignCaller: facts.assignees.includes(me.login),
  };

  if (dryRun) {
    return plan;
  }

  const posts = [];
  if (releaseBody) {
    posts.push(await postComment(issueNumber, releaseBody));
  }
  const labelResult = await editIssueLabels(client, issueNumber, { remove: ['busy', 'queued'] });
  const assignees = unassignPoolAgents(facts.assignees, workflowConfig);
  const next = assignees.filter((login) => login !== me.login);
  const assignResult =
    next.length !== facts.assignees.length
      ? await client.updateIssue(issueNumber, { assignees: next })
      : { skipped: true };

  return {
    ok: true,
    comment: posts.at(-1) || { skipped: true },
    labels: labelResult,
    assignees: assignResult,
  };
}

module.exports = {
  evaluateReleaseWorkGate,
  releaseWork,
};
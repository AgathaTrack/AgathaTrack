#!/usr/bin/env node
'use strict';

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const { parseArgs } = require('node:util');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { canonicalStage } = require('./issue_pipeline_v2_decide');
const { deliveryMethod, deriveLaunchFacts, listLaunchRecords } = require('./issue_pipeline_v2_launch');
const { findShipLeaseComment, releaseShipLeaseBody, shipLeaseWakeGuard } = require('./issue_pipeline_v2_ship_lease');
const { createGitHubClient, resolveToken } = require('./lib/execute_plan_github');
const { resolveRepository } = require('./lib/execute_plan_project');
const { loadIssueWorkflowFacts } = require('./lib/github_issue_workflow_issue_facts');
const { readAuthoritativePipelineConfig, resolveOwnershipFromConfig } = require('./lib/pipeline_authoritative_v2_config');
const { findWorkerAuthority } = require('./lib/pipeline_delivery_worker_evidence');

const ANALYSIS_STAGES = new Set(['Backlog', 'To do', 'In analysis']);

function currentDeliveryWorker({ comments, engineLogins, labels }) {
  const launch = deriveLaunchFacts({ comments, engineLogins, labels });
  if (!launch.confirmedDeliveryLaunch) return null;

  const records = listLaunchRecords({ comments, engineLogins })
    .filter(({ purpose }) => ['delivery', 'babysit', 'closeout', 'resume'].includes(purpose));
  const latest = records.at(-1);
  if (latest?.purpose !== 'delivery' || !['launch', 'launch-acked'].includes(latest.kind) || !latest.runId) return null;

  const worker = records.findLast((record) =>
    record.kind === 'launch' && record.purpose === 'delivery' && record.runId === latest.runId,
  );
  if (!worker || launch.deliveryAgentId !== worker.agent) return null;

  // A recovery marker may supersede this launch without issuing another v2:launch record.
  const recovery = comments.some((comment) =>
    engineLogins.includes(comment.user?.login) &&
    (Date.parse(comment.created_at) > worker.at ||
      (Date.parse(comment.created_at) === worker.at && comment.id > worker.comment.id)) &&
    /<!--\s*v2:(?:resume|aat-relaunch)\b/.test(comment.body || ''),
  );
  if (recovery) return null;

  const authority = findWorkerAuthority({ comments, engineLogins, pipelineAgentId: worker.agent, purposeAllow: ['delivery'] });
  return authority?.record?.runId === worker.runId ? worker : null;
}

function buildShipStatus({ facts, auth, comments, engineLogins, leaseId }) {
  const { labels } = facts;
  const ownership = resolveOwnershipFromConfig({ ...auth, issueLabels: labels }).ownership;
  const method = deliveryMethod(facts.body);
  const stage = canonicalStage(facts.stage);
  const status = { stage: stage || facts.stage, blocked: facts.blocked || null, labels, method, ownership };

  if (leaseId) {
    const lease = shipLeaseWakeGuard({ comments, lease: leaseId });
    if (!lease.ok) return { ...status, action: 'stop-wake', reason: lease.reason };
  }

  if (facts.state !== 'open' || facts.blocked || facts.manualOnly || labels.includes('blocked-by')) {
    return { ...status, action: 'route' };
  }
  if (ownership === 'unknown' || !stage) {
    return { ...status, action: 'park', reason: !stage ? 'unknown-stage' : 'pipeline-config-unreadable' };
  }
  if (ANALYSIS_STAGES.has(stage)) {
    return { ...status, action: 'analyse' };
  }
  if (
    ownership !== 'live-v2' || stage !== 'In progress' ||
    !labels.includes('ship-issue') || !['PR', 'light-plan'].includes(method)
  ) {
    return { ...status, action: 'route' };
  }

  const worker = currentDeliveryWorker({ comments, engineLogins, labels });
  if (!worker) return { ...status, action: 'route' };

  return {
    ...status,
    action: 'engine-handoff',
    delivery: { runId: worker.runId, agent: worker.agent, commentId: worker.comment.id },
  };
}

async function shipIssueStatus({ issueNumber, leaseId, retire, client, config, readFacts, readConfig }) {
  if (retire && !leaseId) throw new Error('lease id required to retire a ship lease');
  const [facts, auth, comments] = await Promise.all([
    readFacts({ client, issueNumber, config }),
    readConfig({ fetchVariable: async (name) => (await client.getActionsVariable(name))?.value ?? '' }),
    client.listIssueComments(issueNumber),
  ]);
  const status = buildShipStatus({ facts, auth, comments, engineLogins: config.engine.logins, leaseId });
  if (!retire || status.action !== 'engine-handoff') return status;

  const freshComments = await client.listIssueComments(issueNumber);
  const wake = shipLeaseWakeGuard({ comments: freshComments, lease: leaseId });
  if (!wake.ok) {
    return buildShipStatus({
      facts, auth, comments: freshComments, engineLogins: config.engine.logins, leaseId,
    });
  }
  const handoff = buildShipStatus({
    facts, auth, comments: freshComments, engineLogins: config.engine.logins, leaseId,
  });
  if (handoff.action !== 'engine-handoff') return handoff;

  const leaseRef = findShipLeaseComment({ comments: freshComments, lease: leaseId });
  if (!leaseRef) throw new Error(`ship lease comment not found for ${leaseId}`);
  const [comment, actor] = await Promise.all([
    client.getIssueComment(leaseRef.commentId),
    client.getAuthenticatedUser(),
  ]);
  if (comment.user?.login !== actor.login) throw new Error('ship lease must be retired by its author');
  const result = releaseShipLeaseBody(comment.body, {
    lease: leaseId,
    handoff: `Engine delivery ${handoff.delivery.runId} owns #${issueNumber} (In progress).`,
  });
  if (result.changed) await client.updateComment(leaseRef.commentId, result.body);
  return { ...handoff, leaseRetired: true };
}

async function main() {
  const { values } = parseArgs({ options: {
    issue: { type: 'string' },
    'lease-id': { type: 'string' },
    retire: { type: 'boolean' },
  } });
  const issueNumber = Number(values.issue);
  const leaseId = values['lease-id']?.trim();
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0 || ((values.retire || values['lease-id'] !== undefined) && !leaseId)) {
    throw new Error('usage: node scripts/issue_pipeline_v2_ship_status.js --issue <n> [--lease-id <id> [--retire]]');
  }
  const token = resolveToken();
  if (!token) throw new Error('GitHub token required');
  const { owner, repo } = resolveRepository();
  const client = createGitHubClient({ repo: `${owner}/${repo}`, token });
  const result = await shipIssueStatus({
    issueNumber, leaseId, retire: values.retire, client, config: loadConfig(),
    readFacts: loadIssueWorkflowFacts, readConfig: readAuthoritativePipelineConfig,
  });
  console.log(JSON.stringify(result));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`issue_pipeline_v2_ship_status: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { buildShipStatus, currentDeliveryWorker, shipIssueStatus };

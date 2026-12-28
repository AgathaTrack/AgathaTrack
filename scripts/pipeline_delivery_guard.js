#!/usr/bin/env node
'use strict';

/**
 * CLI guard for pipeline delivery mutations (PR A).
 *
 *   node scripts/pipeline_delivery_guard.js --operation <op> --issue <n> --role <role>
 *     [--pr <n>] [--json] [--wait-launch]
 */

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { evaluateDeliveryEligibility, EXIT, OPERATIONS } = require('./lib/pipeline_delivery_eligibility');
const { readAuthoritativePipelineConfig } = require('./lib/pipeline_authoritative_v2_config');
const { applyOwnerAssigneeOverride, loadConfig } = require('./issue_pipeline_v2_config');
const { resolveRepository } = require('./lib/execute_plan_project');
const { createGitHubClient, resolveToken } = require('./lib/execute_plan_github');
const { loadIssueWorkflowFacts } = require('./lib/github_issue_workflow_issue_facts');
const { callerContextFromEnv } = require('./lib/github_issue_workflow_claim');
const { listIssueComments } = require('./issue_pipeline_v2_comments');

const LAUNCH_WAIT_MS = 20 * 2 * 1000 + 30_000;

function usage() {
  console.error(`Usage:
  node scripts/pipeline_delivery_guard.js --operation ${OPERATIONS.join('|')} --issue <n> --role <role>
    [--pr <n>] [--json] [--wait-launch] [--mission-deliver-premature]`);
  process.exit(1);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadContext(flags) {
  const issueNumber = Number(flags.issue);
  const token = resolveToken();
  if (!token) {
    throw new Error('GitHub token required');
  }
  const { owner, repo } = resolveRepository();
  const client = createGitHubClient({ repo: `${owner}/${repo}`, token });
  const committedConfig = loadConfig();
  // Merge approval trusts the committed owner only: local env must never grant authority (D-006).
  const approvalOwner = committedConfig.limits?.ownerAssignee;
  const config = applyOwnerAssigneeOverride(committedConfig, process.env.AGENT_ASSIGNEE);
  const auth = await readAuthoritativePipelineConfig({
    fetchVariable: (name) => client.getActionsVariable(name).then((d) => d?.value ?? ''),
  });
  const facts = await loadIssueWorkflowFacts({ client, issueNumber, config });
  const comments = await listIssueComments({
    owner,
    repo,
    issueNumber,
    token,
  });
  const caller = callerContextFromEnv();
  let pull = null;
  let mergedAt = null;
  let pullComments = [];
  if (flags.pr) {
    pull = await client.getPull(Number(flags.pr));
    mergedAt = pull.merged_at;
    if (flags.operation === 'merge') {
      try {
        pullComments = await listIssueComments({ owner, repo, issueNumber: Number(flags.pr), token });
      } catch (err) {
        // No readable comments means no approval; engine-launched merges do not depend on them.
        console.error(`pipeline_delivery_guard: PR comments unreadable, owner approval not checked: ${err.message}`);
      }
    }
  }
  return {
    issueNumber,
    facts,
    comments,
    config,
    auth,
    caller,
    pull,
    mergedAt,
    pullComments,
    approvalOwner,
  };
}

function buildEvalInput(ctx, flags) {
  const { facts, comments, config, auth, caller, pull, mergedAt, issueNumber } = ctx;
  return {
    operation: flags.operation,
    role: flags.role,
    stage: facts.stage,
    // Only when the payload carried its field values: a missing list is unreadable, not unset.
    stageUnset: Array.isArray(facts.issue?.issue_field_values) && !facts.stage,
    labels: facts.labels,
    blocked: facts.blocked,
    manualOnly: facts.manualOnly,
    issueReadable: true,
    comments,
    engineLogins: config.engine?.logins || [],
    pipelineAgentId: caller.pipelineAgentId,
    issueNumber,
    pull,
    mergedAt,
    pullComments: ctx.pullComments,
    approvalOwner: ctx.approvalOwner,
    callerIssueNumber: flags['caller-issue'] ? Number(flags['caller-issue']) : issueNumber,
    missionDeliverPremature: Boolean(flags['mission-deliver-premature']),
    authoritativeMode: auth.authoritativeMode,
    authoritativeModeReadable: auth.authoritativeModeReadable,
    scopeLabel: auth.scopeLabel,
    scopeReadable: auth.scopeReadable,
    env: process.env,
    ownerAssignee: config.limits?.ownerAssignee,
  };
}

async function evaluateOnce(flags, ctx) {
  return evaluateDeliveryEligibility(buildEvalInput(ctx, flags));
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  if (!flags.operation || !flags.issue || !flags.role) {
    usage();
  }
  if (!OPERATIONS.includes(flags.operation)) {
    usage();
  }
  const ctx = await loadContext(flags);
  const deadline = Date.now() + LAUNCH_WAIT_MS;
  let decision = await evaluateOnce(flags, ctx);
  while (
    flags['wait-launch'] &&
    decision.exitCode === EXIT.launch_pending &&
    Date.now() < deadline
  ) {
    await sleep(2000);
    const refreshed = await loadContext(flags);
    Object.assign(ctx, refreshed);
    decision = await evaluateOnce(flags, ctx);
    if (decision.allowed) {
      break;
    }
    if (decision.reason !== 'launch-pending') {
      break;
    }
  }

  if (flags.json) {
    console.log(JSON.stringify(decision, null, 2));
  } else {
  console.log(
      `${decision.allowed ? 'allowed' : 'refused'}: ${decision.reason} (${decision.row}) issue=#${ctx.issueNumber} stage=${decision.stage} op=${decision.operation}`,
    );
  }
  process.exit(decision.exitCode === undefined ? (decision.allowed ? 0 : 2) : decision.exitCode);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`pipeline_delivery_guard: ${err.message}`);
    process.exit(3);
  });
}

module.exports = { buildEvalInput, evaluateOnce, loadContext, LAUNCH_WAIT_MS };
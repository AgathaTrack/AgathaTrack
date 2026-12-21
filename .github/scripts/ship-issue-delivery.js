'use strict';

const { loadConfig } = require('../../scripts/issue_pipeline_v2_config');
const { resolvePipelineMode } = require('../../scripts/issue_pipeline_v2_mode');
const { createGitHubClient } = require('../../scripts/lib/execute_plan_github');
const { referencedIssueNumbers } = require('../../scripts/lib/babysit_pipeline_delivery_guard_lib');
const { normalizeLabels } = require('../../scripts/lib/github_issue_workflow_issue_facts');
const { findWorkerAuthority } = require('../../scripts/lib/pipeline_delivery_worker_evidence');

const CONTEXT = 'ship-issue-delivery';

async function evaluateShipPr(pr, { client, config, mode, scopeLabel }) {
  if (resolvePipelineMode(mode) !== 'on') return null;

  for (const number of referencedIssueNumbers(pr)) {
    const labels = normalizeLabels(await client.getIssue(number));
    if (!labels.includes('ship-issue')) continue;
    if (scopeLabel && !labels.includes(scopeLabel)) return `Ship issue #${number} is not enrolled in pipeline v2`;

    // Delivery authority must exist when the PR opens. Launching later cannot legitimize an early PR.
    const openedAt = Date.parse(pr.created_at);
    if (!Number.isFinite(openedAt)) throw new Error('Missing PR creation time');
    const comments = (await client.listIssueComments(number)).filter((comment) => {
      const createdAt = Date.parse(comment.created_at);
      return createdAt <= openedAt && Date.parse(comment.updated_at || comment.created_at) <= openedAt;
    });
    const hasAuthority = config.agents.some((agent) => {
      const ctx = {
        comments,
        engineLogins: config.engine.logins,
        pipelineAgentId: agent.id,
      };
      return (
        findWorkerAuthority({ ...ctx, purposeAllow: ['delivery', 'resume'] })
        || findWorkerAuthority({ ...ctx, purposeAllow: ['aat-remediation'] })
      );
    });
    if (!hasAuthority) return `Ship issue #${number} had no confirmed engine delivery worker when this PR opened`;
  }
  return null;
}

async function runShipPrCheck({ client, config, mode, scopeLabel, number, headSha }) {
  const pr = await client.getPull(number);
  if (pr.state !== 'open' || pr.base?.ref !== 'main' || pr.head?.sha !== headSha) return;

  // An edit can change the linked issues without changing the commit. Invalidate the previous result.
  await client.createCommitStatus(headSha, {
    context: CONTEXT, state: 'pending', description: 'Checking ship-issue delivery authority',
  });
  let state = 'success';
  let description = 'Ship-issue delivery check passed';
  try {
    const refusal = await evaluateShipPr(pr, { client, config, mode, scopeLabel });
    if (refusal) {
      state = 'failure';
      description = refusal;
    }
  } catch (error) {
    console.error(error.message);
    state = 'error';
    description = 'Could not verify ship-issue delivery authority';
  }

  await client.createCommitStatus(headSha, { context: CONTEXT, state, description });
  if (state !== 'success') throw new Error(description);
}

if (require.main === module) {
  const number = Number(process.env.PR_NUMBER);
  const headSha = process.env.HEAD_SHA;
  if (!Number.isSafeInteger(number) || number < 1 || !/^[0-9a-f]{40}$/.test(headSha || '')) {
    throw new Error('PR_NUMBER and HEAD_SHA are required');
  }
  runShipPrCheck({
    client: createGitHubClient({ repo: process.env.GITHUB_REPOSITORY, token: process.env.GITHUB_TOKEN }),
    config: loadConfig(),
    mode: process.env.ISSUE_PIPELINE_V2,
    scopeLabel: process.env.ISSUE_PIPELINE_V2_LABEL?.trim(),
    number,
    headSha,
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { runShipPrCheck };

#!/usr/bin/env node
'use strict';

const { rest, parseRepo } = require('./github-project-lib');
const { isLightPlanTrackingIssue, lightPlanHasOpenChecklistItems, parseTrustedMergeCommitFromComments, deployContainsMergeCommit, parseLinkedIssues, isPlanControlIssue, mayEnterInMain, uatTagName, parseUatTag, exitOnGraphqlUnavailable } = require('./issue-agent-handlers-shared');
const { handleMergedPr } = require('./issue-agent-handlers-merge');
const { postCoordinationIssueUatResult, handleUatWorkflowResult } = require('./issue-agent-handlers-uat');
const { handleProdDeployResult } = require('./issue-agent-handlers-prod');

async function main() {
  const mode = process.env.HANDLER_MODE;
  const repository = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!mode || !repository || !token) {
    throw new Error('HANDLER_MODE, GITHUB_REPOSITORY, and GITHUB_TOKEN are required');
  }

  const { owner, repo } = parseRepo(repository);
  const projectsPat = process.env.GH_PROJECTS_PAT;
  const projectId = process.env.GH_PROJECT_ID;
  const statusFieldId = process.env.GH_STATUS_FIELD_ID;

  if (mode === 'pr-merged') {
    const result = await handleMergedPr({
      owner,
      repo,
      prNumber: process.env.PR_NUMBER,
      prBody: process.env.PR_BODY || '',
      mergeSha: process.env.MERGE_SHA,
      token,
      botToken: process.env.EXECUTE_PLAN_BOT_TOKEN || null,
      projectsPat,
      projectId,
      statusFieldId,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (mode === 'uat-result') {
    let mergeSha = process.env.MERGE_SHA || null;
    const runId = process.env.GITHUB_RUN_ID;
    if (!mergeSha && runId) {
      try {
        const run = await rest(
          'GET',
          `/repos/${owner}/${repo}/actions/runs/${runId}`,
          token,
        );
        mergeSha = run.head_sha || null;
      } catch {
        mergeSha = null;
      }
    }

    const result = await handleUatWorkflowResult({
      owner,
      repo,
      deployRef: process.env.BRANCH_NAME || process.env.DEPLOY_REF || '',
      conclusion: process.env.WORKFLOW_CONCLUSION,
      workflowUrl: process.env.WORKFLOW_URL,
      token,
      projectsPat,
      projectId,
      statusFieldId,
      gateFailureClass: process.env.GATE_FAILURE_CLASS || null,
      mergeSha,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (mode === 'prod-result') {
    const result = await handleProdDeployResult({
      owner,
      repo,
      commitSha: process.env.COMMIT_SHA,
      prodTag: process.env.PROD_TAG || '',
      workflowUrl: process.env.WORKFLOW_URL,
      token,
      projectsPat,
      projectId,
      statusFieldId,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  throw new Error(`Unknown HANDLER_MODE: ${mode}`);
}

if (require.main === module) {
  main().catch((error) => {
    if (exitOnGraphqlUnavailable(error)) return; // Claude Code session: GraphQL reads are blocked (#3109)
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  parseLinkedIssues,
  isPlanControlIssue,
  isLightPlanTrackingIssue,
  lightPlanHasOpenChecklistItems,
  parseTrustedMergeCommitFromComments,
  deployContainsMergeCommit,
  uatTagName,
  parseUatTag,
  mayEnterInMain,
  handleMergedPr,
  handleUatWorkflowResult,
  postCoordinationIssueUatResult,
  handleProdDeployResult,
};


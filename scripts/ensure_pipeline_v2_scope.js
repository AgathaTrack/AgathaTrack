#!/usr/bin/env node
'use strict';

/**
 * When the repo scopes live pipeline v2 with `ISSUE_PIPELINE_V2_LABEL`, ensure the issue carries
 * that label so engine ticks apply (`pipeline_v2_applied`), not only plan (`pipeline_v2_planned`).
 *
 *   node scripts/ensure_pipeline_v2_scope.js --issue <n> [--comment-body "…"]
 *
 * Exit 0: skipped (no scope), noop (already labeled), or label added.
 * Exit 1: usage or GitHub error.
 */

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const { resolveRepository } = require('./lib/execute_plan_project');
const { createGitHubClient, resolveToken, MissingToken } = require('./lib/execute_plan_github');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { editIssueLabels, ensureRepoLabels } = require('./lib/github_issue_workflow_labels');
const {
  planEnsurePipelineV2Scope,
  resolveConfiguredScopeLabel,
} = require('./lib/ensure_pipeline_v2_scope');
const { postIssueComment } = require('./lib/execute_plan_project');

const DEFAULT_COMMENT =
  'Enrolled this issue in live pipeline v2 scope (`ISSUE_PIPELINE_V2_LABEL`); engine ticks will apply writes on this card.';

function usage() {
  console.error(`Usage:
  node scripts/ensure_pipeline_v2_scope.js --issue <n> [--comment-body text | --comment-body-file path]

Uses ISSUE_PIPELINE_V2_LABEL from the environment when set; otherwise reads the repo Actions variable.
See .cursor/skills/delivery-issue/SKILL.md §Intake and PIPE-V2-D-DELIVER-007.`);
  process.exit(1);
}

function printJson(obj) {
  console.log(JSON.stringify(obj, null, 2));
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const issueNumber = Number(flags.issue);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    usage();
  }

  const token = resolveToken();
  if (!token) {
    throw new MissingToken();
  }

  const { owner, repo } = resolveRepository();
  const client = createGitHubClient({ repo: `${owner}/${repo}`, token });

  const scopeLabel = await resolveConfiguredScopeLabel({
    fetchVariable: async (name) => {
      const data = await client.getActionsVariable(name);
      return data && data.value != null ? String(data.value) : '';
    },
  });

  const issue = await client.getIssue(issueNumber);
  const plan = planEnsurePipelineV2Scope({
    labels: issue.labels,
    env: { ...process.env, ISSUE_PIPELINE_V2_LABEL: scopeLabel },
  });

  if (plan.action === 'skip') {
    printJson({ ok: true, issueNumber, ...plan });
    return;
  }

  if (plan.action === 'noop') {
    printJson({ ok: true, issueNumber, ...plan });
    return;
  }

  await ensureRepoLabels(client, [
    {
      name: plan.scopeLabel,
      color: '1D76DB',
      description: 'Pipeline v2 live-write scope (ISSUE_PIPELINE_V2_LABEL)',
    },
  ]);
  await editIssueLabels(client, issueNumber, { add: [plan.scopeLabel] });

  const fs = require('fs');
  const commentBody =
    flags['comment-body'] ||
    (flags['comment-body-file']
      ? fs.readFileSync(flags['comment-body-file'], 'utf8').trimEnd()
      : DEFAULT_COMMENT);
  if (commentBody) {
    await postIssueComment({
      owner,
      repo,
      issueNumber,
      body: commentBody,
      token,
    });
  }

  printJson({ ok: true, issueNumber, action: 'add', scopeLabel: plan.scopeLabel, commented: Boolean(commentBody) });
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || String(error));
    process.exit(1);
  });
}
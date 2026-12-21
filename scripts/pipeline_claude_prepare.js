#!/usr/bin/env node
'use strict';

/**
 * First step of pipeline-claude-run.yml: read the dispatch nonce, export PIPELINE_* env, build prompt.
 */

const fs = require('fs');
const { parseRepo } = require('../.github/scripts/github-project-lib');
const { loadConfig, resolveAgent, isSharedActsAs } = require('./issue_pipeline_v2_config');
const { STAGE_PROMPTS, buildRunTask, stagePromptsForConfig } = require('./issue_pipeline_v2_launch');
const { listIssueComments } = require('./issue_pipeline_v2_comments');
const { listLinkedPrs } = require('./issue_pipeline_v2_release');
const { createGitHubClient } = require('./lib/execute_plan_github');
const { findOpenLinkedPrsStrict } = require('./lib/strict_open_linked_prs');
const { isAutoBabysitTarget } = require('./lib/auto_babysit_scope');
const { listUnlinkedOpenPipelinePrs } = require('./lib/pipeline_unlinked_open_prs');
const {
  findRequestComment,
  reactionHint,
  reactionHintApplies,
  buildClaudeArgs,
} = require('./pipeline_claude_run_lib');

function appendEnv(name, value) {
  const path = process.env.GITHUB_ENV;
  if (!path) {
    return;
  }
  const escaped = String(value).replace(/\n/g, '%0A');
  fs.appendFileSync(path, `${name}=${escaped}\n`);
}

function setOutput(name, value) {
  const path = process.env.GITHUB_OUTPUT;
  if (!path) {
    return;
  }
  const delimiter = `EOF_${name}_${Date.now()}`;
  fs.appendFileSync(path, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
}

function readDispatchNonce() {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path) return '';
  try {
    return String(JSON.parse(require('node:fs').readFileSync(path, 'utf8'))?.inputs?.nonce || '');
  } catch {
    return '';
  }
}

function buildClaudePipelineExtra({
  stage,
  method,
  prompts,
  number,
  mergeSha,
  mergeDir,
  purpose,
  mergedPrNumbers,
  openPrNumbers,
  unlinkedPrNumbers,
  scopeRelaunchSha,
  relaunchReason,
}) {
  const oneShot = purpose === 'delivery' || purpose === 'resume';
  return buildRunTask({
    stage,
    method,
    prompts,
    number,
    mergeSha,
    mergeDir,
    purpose,
    mergedPrNumbers,
    openPrNumbers,
    unlinkedPrNumbers,
    scopeRelaunchSha: scopeRelaunchSha || undefined,
    relaunchReason: relaunchReason || undefined,
    actionsOneShot: oneShot,
  });
}

/** Labeled open `main` PRs that link the issue. Throws `LinkedPrVerificationError` when the list cannot be verified complete. */
async function findOpenBabysitTargets({ client, issueNumber, find = findOpenLinkedPrsStrict }) {
  const open = await find(client, issueNumber);
  return open.filter(isAutoBabysitTarget).map((pr) => pr.number);
}

/**
 * Open `main` pipeline PRs that are mentioned on the issue but do not link it (no `Refs`): spin-offs and acceptance nits.
 * The babysit run needs them as targets, or it falls back to a generic delivery prompt (#2997 / #3035).
 */
async function findUnlinkedBabysitTargets({ owner, repo, issueNumber, token, list = listUnlinkedOpenPipelinePrs }) {
  // Strict: a PR whose fetch failed must stop the run, not shrink the list to an empty one (generic delivery prompt).
  const unlinked = await list({ owner, repo, issueNumber, token, strict: true, autoBabysitOnly: true });
  return unlinked.filter((pr) => pr.base === 'main').map((pr) => pr.number);
}

async function main() {
  const issueNumber = Number(process.env.INPUT_ISSUE);
  const stage = process.env.INPUT_STAGE;
  const agentId = process.env.INPUT_AGENT_ID;
  const method = process.env.INPUT_METHOD || 'PR';
  // The merge an acceptance run judges. Empty for every other stage; checked again when the task is built.
  const mergeSha = process.env.INPUT_MERGE_SHA || '';
  // Read from the event payload, not a step env (step env is printed in public logs), and mask it
  // before anything else can print it. It stays secret until the run posts its verdict.
  const nonce = readDispatchNonce();
  if (nonce) console.log(`::add-mask::${nonce}`);
  const token = process.env.GH_TOKEN;
  if (!token || !nonce || !agentId || !issueNumber) {
    throw new Error('missing required pipeline claude prepare inputs');
  }
  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY || '');
  const config = loadConfig();
  const agent = resolveAgent(config, agentId);
  if (!agent) {
    throw new Error(`unknown agent ${agentId}`);
  }
  const purpose = process.env.INPUT_PURPOSE || 'delivery';
  appendEnv('PIPELINE_AGENT_ID', agentId);
  appendEnv('PIPELINE_RUN_NONCE', nonce);
  appendEnv('PIPELINE_ISSUE', String(issueNumber));
  appendEnv('PIPELINE_STAGE', stage);
  appendEnv('PIPELINE_PURPOSE', purpose);
  appendEnv('PIPELINE_METHOD', method);
  if (purpose === 'doorbell') {
    appendEnv('PIPELINE_DOORBELL_V2', '1');
  }
  // The task is built before the run starts, so an acceptance run without a valid merge stops here.
  const prompts = stagePromptsForConfig(config, agent);
  const mergeDir = process.env.MERGE_UNDER_TEST_DIR || '';
  const scopeRelaunchSha = process.env.INPUT_SCOPE_RELAUNCH_SHA || '';
  const relaunchReason = process.env.INPUT_RELAUNCH_REASON || '';
  let mergedPrNumbers;
  if (purpose === 'closeout') {
    const comments = await listIssueComments({ owner, repo, issueNumber, token });
    const linked = await listLinkedPrs({ owner, repo, issueNumber, token, comments });
    mergedPrNumbers = (linked.prs || linked)
      .filter((pr) => pr.merged && pr.base === 'main')
      .map((pr) => pr.number);
  }
  // Fail closed if there is no verified labeled target. A generic delivery prompt could open a second PR.
  const openPrNumbers =
    stage === 'babysit'
      ? await findOpenBabysitTargets({ client: createGitHubClient({ repo: `${owner}/${repo}`, token }), issueNumber })
      : undefined;
  // Only when no linked PR is open: the unlinked list is a second lookup and a failure there must stop the run too.
  const unlinkedPrNumbers =
    stage === 'babysit' && openPrNumbers.length === 0
      ? await findUnlinkedBabysitTargets({ owner, repo, issueNumber, token })
      : undefined;
  if (stage === 'babysit' && !openPrNumbers.length && !unlinkedPrNumbers?.length) {
    throw new Error('No open PR with the auto-babysit+ label remains for this issue.');
  }
  const extra = buildClaudePipelineExtra({
    stage,
    method,
    prompts,
    number: issueNumber,
    mergeSha,
    mergeDir,
    purpose,
    mergedPrNumbers,
    openPrNumbers,
    unlinkedPrNumbers,
    scopeRelaunchSha,
    relaunchReason,
  });
  if (stage === 'acceptance') {
    appendEnv('PIPELINE_MERGE_SHA', mergeSha);
  }
  // The verify step counts only what the run posts after this instant.
  appendEnv('PIPELINE_RUN_STARTED_AT', new Date().toISOString());

  // Reaction path only (a login with one pool id): name the comment and the exact command, so the
  // vote does not depend on the run finding the comment id itself (soak-6, #2485). A shared login
  // gets no hint: its reactions are not read, and it votes by signed verdict only.
  let hint = '';
  const shared = isSharedActsAs(config, agent.actsAs);
  if (reactionHintApplies({ stage, usesStagePrompts: prompts === STAGE_PROMPTS, shared })) {
    try {
      const comments = await listIssueComments({ owner, repo, issueNumber, token });
      const request = findRequestComment({ comments, stage, engineLogins: config.engine.logins });
      hint = reactionHint({ owner, repo, stage, commentId: request?.id });
    } catch (error) {
      console.log(`::warning::could not read the request comment: ${error?.message || error}`);
    }
  }
  const prompt = [
    `You are pipeline agent \`${agentId}\` (\`@${agent.actsAs}\`).`,
    `Repository: ${owner}/${repo}. Issue #${issueNumber}.`,
    extra || '',
    hint,
    'Follow AGENTS.md and CLAUDE.md in this repository.',
    `Issue URL: https://github.com/${owner}/${repo}/issues/${issueNumber}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  setOutput('prompt', prompt);
  setOutput('claude_args', buildClaudeArgs(agent));
}

function buildClaudePipelineExtraFromDispatchEnv(env, { prompts, mergedPrNumbers }) {
  return buildClaudePipelineExtra({
    stage: env.INPUT_STAGE,
    method: env.INPUT_METHOD || 'PR',
    prompts,
    number: Number(env.INPUT_ISSUE),
    mergeSha: env.INPUT_MERGE_SHA || '',
    mergeDir: env.MERGE_UNDER_TEST_DIR || '',
    purpose: env.INPUT_PURPOSE || 'delivery',
    mergedPrNumbers,
    scopeRelaunchSha: env.INPUT_SCOPE_RELAUNCH_SHA || '',
    relaunchReason: env.INPUT_RELAUNCH_REASON || '',
  });
}

module.exports = {
  buildClaudePipelineExtra,
  buildClaudePipelineExtraFromDispatchEnv,
  findOpenBabysitTargets,
  findUnlinkedBabysitTargets,
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error?.stack || error);
    process.exit(1);
  });
}
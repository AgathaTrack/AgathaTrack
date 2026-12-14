#!/usr/bin/env node
'use strict';

/**
 * Claude secondary fallback — workflow_dispatch on main only.
 * Uses CLAUDE_CODE_OAUTH_TOKEN (subscription); never ANTHROPIC_API_KEY.
 */

const { execSync } = require('child_process');
const { rest } = require('../.github/scripts/github-project-lib');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { getSecondaryReviewConfig } = require('./lib/secondary_review_config');
const { evaluateSecondaryRequirement } = require('./lib/secondary_review_requirement');
const {
  findProviderSignal,
  isProviderUnavailableClassification,
  parseStateMarker,
  buildStateCommentBody,
  STATES,
} = require('./lib/secondary_review_request_lib');
const { assessClaudeCoverage, buildClaudeReviewPrompt } = require('./lib/secondary_review_claude_lib');

const CLAUDE_DISPATCHED = 'claude-dispatched';

async function writeDispatchNote(ctx, payload) {
  const body = `${buildStateCommentBody({
    state: CLAUDE_DISPATCHED,
    head_sha: payload.headSha,
    dispatched_at: new Date().toISOString(),
    reason: payload.reason,
  })}`;
  if (ctx.dryRun) {
    console.log('[dry-run] would record Claude dispatch');
    return;
  }
  await rest('POST', `${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token, { body });
}

async function run(ctx) {
  const config = getSecondaryReviewConfig();
  if (config.effectiveMode === 'off') {
    console.log('mode off; skip');
    return;
  }
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    console.error('missing CLAUDE_CODE_OAUTH_TOKEN');
    process.exitCode = 1;
    return;
  }

  const pull = await rest('GET', `${ctx.base}/pulls/${ctx.prNumber}`, ctx.token);
  if (!evaluateSecondaryRequirement(pull).required) {
    console.log('secondary not required');
    return;
  }

  const [reviews, issueComments] = await Promise.all([
    rest('GET', `${ctx.base}/pulls/${ctx.prNumber}/reviews?per_page=100`, ctx.token),
    rest('GET', `${ctx.base}/issues/${ctx.prNumber}/comments?per_page=100`, ctx.token),
  ]);
  const headSha = pull.head.sha;
  const claude = assessClaudeCoverage({ headSha, reviews });
  if (claude.covered) {
    console.log('Claude coverage already present');
    return;
  }

  const signal = findProviderSignal(issueComments, headSha);
  const marker = parseStateMarker(issueComments);
  const unavailable =
    (signal && isProviderUnavailableClassification(signal.classification))
    || marker.state?.state === STATES.UNAVAILABLE;
  if (!unavailable) {
    console.log('Codex fallback not eligible yet');
    return;
  }

  const prompt = buildClaudeReviewPrompt({
    repoSlug: ctx.repoSlug,
    prNumber: ctx.prNumber,
    headSha,
  });
  console.log(`Claude secondary prompt prepared (${prompt.split('\n').length} lines)`);
  await writeDispatchNote(ctx, { headSha, reason: signal?.classification || marker.state?.reason });

  if (ctx.dryRun) return;
  try {
    execSync(
      `gh api graphql -f query='mutation($input:AddPullRequestReviewInput!){addPullRequestReview(input:$input){pullRequestReview{id}}}' -f input='{"pullRequestId":"${pull.node_id}","body":"Claude secondary review pending automation.\\n\\n<!-- claude-secondary-review:v1 -->","event":"COMMENT","commitOID":"${headSha}"}'`,
      { stdio: 'pipe', encoding: 'utf8', env: { ...process.env, GH_TOKEN: ctx.token } },
    );
  } catch (error) {
    console.error(`Claude review post failed: ${error.stderr || error.message}`);
    process.exitCode = 1;
  }
}

function buildContext(flags, env = process.env) {
  const repoSlug = env.GITHUB_REPOSITORY;
  const prNumber = Number(flags.pr || env.PR_NUMBER);
  if (!repoSlug || !Number.isInteger(prNumber) || prNumber <= 0) {
    throw new Error('GITHUB_REPOSITORY and PR_NUMBER/--pr required');
  }
  return {
    repoSlug,
    prNumber,
    base: `/repos/${repoSlug}`,
    token: env.GITHUB_TOKEN,
    dryRun: flags['dry-run'] === true,
  };
}

if (require.main === module) {
  const flags = parseFlags(process.argv.slice(2));
  Promise.resolve()
    .then(() => run(buildContext(flags)))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}

module.exports = { buildContext, run };
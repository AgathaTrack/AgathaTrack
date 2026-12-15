#!/usr/bin/env node
'use strict';

/**
 * Claude secondary fallback — workflow_dispatch on main only.
 * Uses CLAUDE_CODE_OAUTH_TOKEN (subscription); never ANTHROPIC_API_KEY.
 * The workflow runs anthropics/claude-code-action as pawpet-claude after --prepare.
 */

const fs = require('fs');
const crypto = require('crypto');
const { rest } = require('../.github/scripts/github-project-lib');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { getSecondaryReviewConfig } = require('./lib/secondary_review_config');
const { evaluateSecondaryRequirement } = require('./lib/secondary_review_requirement');
const {
  findProviderSignal,
  isProviderUnavailableClassification,
  isConfigurationFailureReason,
  parseStateMarker,
  STATES,
} = require('./lib/secondary_review_request_lib');
const { assessClaudeCoverage, buildClaudeReviewPrompt } = require('./lib/secondary_review_claude_lib');

function appendGithubOutput(key, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const safeKey = String(key || '');
  const safeValue = String(value ?? '');
  if (safeValue.includes('\n') || safeValue.includes('\r')) {
    throw new Error(`GITHUB_OUTPUT value for ${safeKey} must not contain newlines`);
  }
  fs.appendFileSync(file, `${safeKey}=${safeValue}\n`, 'utf8');
}

function appendGithubOutputBlock(key, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const safeKey = String(key || '');
  let body = String(value ?? '');
  let delim = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    delim = `gho_${crypto.randomUUID().replace(/-/g, '')}`;
    if (!body.includes(delim)) break;
  }
  if (body.includes(delim)) {
    throw new Error('GITHUB_OUTPUT multiline value could not be delimited safely');
  }
  fs.appendFileSync(file, `${safeKey}<<${delim}\n${body}\n${delim}\n`, 'utf8');
}

function providerUnavailableForClaude({ signal, markerState }) {
  if (signal && isProviderUnavailableClassification(signal.classification)) return true;
  const marker = markerState?.state;
  if (marker?.state !== STATES.UNAVAILABLE) return false;
  const reason = marker.reason || '';
  if (isConfigurationFailureReason(reason)) return false;
  return isProviderUnavailableClassification(reason) || reason === 'provider-reported-limit';
}

/**
 * @returns {Promise<{ skip: boolean, prompt?: string, reason?: string }>}
 */
async function evaluateClaudeFallback(ctx) {
  const config = getSecondaryReviewConfig();
  if (config.effectiveMode === 'off') return { skip: true, reason: 'mode-off' };
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    throw new Error('missing CLAUDE_CODE_OAUTH_TOKEN');
  }

  const pull = await rest('GET', `${ctx.base}/pulls/${ctx.prNumber}`, ctx.token);
  if (!evaluateSecondaryRequirement(pull).required) return { skip: true, reason: 'not-required' };

  const [reviews, issueComments] = await Promise.all([
    rest('GET', `${ctx.base}/pulls/${ctx.prNumber}/reviews?per_page=100`, ctx.token),
    rest('GET', `${ctx.base}/issues/${ctx.prNumber}/comments?per_page=100`, ctx.token),
  ]);
  const headSha = pull.head.sha;
  const claude = assessClaudeCoverage({ headSha, reviews, issueComments });
  if (claude.covered) return { skip: true, reason: 'already-covered' };

  const signal = findProviderSignal(issueComments, headSha);
  const marker = parseStateMarker(issueComments);
  if (!providerUnavailableForClaude({ signal, markerState: marker })) {
    return { skip: true, reason: 'codex-fallback-not-eligible' };
  }

  const prompt = buildClaudeReviewPrompt({
    repoSlug: ctx.repoSlug,
    prNumber: ctx.prNumber,
    headSha,
  });
  return { skip: false, prompt, headSha };
}

async function run(ctx) {
  const result = await evaluateClaudeFallback(ctx);
  if (result.skip) {
    console.log(`Claude secondary skipped: ${result.reason}`);
    appendGithubOutput('skip', 'true');
    return;
  }

  console.log(`Claude secondary prompt prepared (${result.prompt.split('\n').length} lines)`);
  if (ctx.prepare) {
    appendGithubOutput('skip', 'false');
    appendGithubOutputBlock('prompt', result.prompt);
    appendGithubOutput('head_sha', result.headSha || '');
    return;
  }

  if (ctx.dryRun) {
    console.log('[dry-run] would run claude-code-action with prepared prompt');
    return;
  }

  console.error('Claude secondary requires workflow claude-code-action step (use --prepare in CI).');
  process.exitCode = 1;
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
    prepare: flags.prepare === true || env.CLAUDE_SECONDARY_PREPARE === 'true',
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

module.exports = { buildContext, run, evaluateClaudeFallback, providerUnavailableForClaude };
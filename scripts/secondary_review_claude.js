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
const {
  assessClaudeCoverage,
  buildClaudeReviewPrompt,
  CLAUDE_ATTESTATION_PREFIX,
  hasValidClaudeSecondaryReviewAtHead,
} = require('./lib/secondary_review_claude_lib');

const MAX_GITHUB_PAGES = 10;

async function listAll(path, token, restFn = rest) {
  const items = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= MAX_GITHUB_PAGES; page += 1) {
    const batch = await restFn('GET', `${path}${sep}per_page=100&page=${page}`, token);
    items.push(...(batch || []));
    if (!batch || batch.length < 100) return items;
  }
  return items;
}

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
async function evaluateClaudeFallback(ctx, hooks = {}) {
  const restFn = hooks.rest || rest;
  const readConfig = hooks.getSecondaryReviewConfig || getSecondaryReviewConfig;
  const config = readConfig();
  if (config.effectiveMode === 'off') return { skip: true, reason: 'mode-off' };
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    throw new Error('missing CLAUDE_CODE_OAUTH_TOKEN');
  }

  const pull = await restFn('GET', `${ctx.base}/pulls/${ctx.prNumber}`, ctx.token);
  if (!evaluateSecondaryRequirement(pull, { effectiveMode: config.effectiveMode }).required) {
    return { skip: true, reason: 'not-required' };
  }

  const [reviews, issueComments] = await Promise.all([
    listAll(`${ctx.base}/pulls/${ctx.prNumber}/reviews`, ctx.token, restFn),
    listAll(`${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token, restFn),
  ]);
  const headSha = pull.head.sha;
  const claude = assessClaudeCoverage({
    headSha,
    prNumber: ctx.prNumber,
    reviews,
    issueComments,
    prAuthorLogin: pull?.user?.login || '',
    ...(hooks.verifyClaudeRun ? { verifyClaudeRun: hooks.verifyClaudeRun } : {}),
  });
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

async function postAttestation(ctx) {
  const runId = String(process.env.GITHUB_RUN_ID || '').trim();
  if (!/^\d+$/.test(runId)) throw new Error('GITHUB_RUN_ID required for attestation');

  const preparedHead = String(process.env.CLAUDE_PREPARED_HEAD_SHA || '').trim();
  const pull = await rest('GET', `${ctx.base}/pulls/${ctx.prNumber}`, ctx.token);
  const currentHead = pull.head.sha;
  if (preparedHead && preparedHead.toLowerCase() !== currentHead.toLowerCase()) {
    console.log('Claude attestation skipped: PR head advanced since prepare');
    return;
  }
  const headSha = preparedHead || currentHead;
  const reviews = await listAll(`${ctx.base}/pulls/${ctx.prNumber}/reviews`, ctx.token);
  if (!hasValidClaudeSecondaryReviewAtHead({ headSha, reviews })) {
    console.log('Claude attestation skipped: no structured review at PR head');
    return;
  }

  const payload = {
    approved: true,
    head_sha: headSha,
    pr_number: ctx.prNumber,
    claude_run_id: runId,
  };
  const marker = `${CLAUDE_ATTESTATION_PREFIX}${JSON.stringify(payload)} -->`;
  const body = `${marker}\n**Claude secondary review attestation** for head \`${headSha.slice(0, 12)}\` (workflow run \`${runId}\`).`;
  await rest('POST', `${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token, { body });
  console.log(`Posted Claude attestation for PR #${ctx.prNumber} at ${headSha.slice(0, 12)}`);
}

async function run(ctx) {
  if (ctx.postAttestation) {
    await postAttestation(ctx);
    return;
  }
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
    postAttestation: flags['post-attestation'] === true || env.CLAUDE_SECONDARY_POST_ATTESTATION === 'true',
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

module.exports = { buildContext, run, evaluateClaudeFallback, postAttestation, providerUnavailableForClaude };
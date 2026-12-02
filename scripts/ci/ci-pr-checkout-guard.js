#!/usr/bin/env node
'use strict';

/**
 * After `actions/checkout` fails on a pull_request merge ref, re-check PR state.
 * Lifecycle closure → controlled skip (exit 0). Open PR → genuine failure (exit 1).
 *
 *   node scripts/ci/ci-pr-checkout-guard.js --checkout-step-id checkout
 */

const fs = require('fs');
const { rest } = require('../../.github/scripts/github-project-lib');
const {
  OUTCOMES,
  classifyPullRequest,
  isLifecycleSkip,
  pullRequestEventContext,
  sanitizeGitHubActionsOutput,
  summaryLine,
} = require('../lib/ci_pr_eligibility');

function readEvent() {
  const file = process.env.GITHUB_EVENT_PATH;
  if (!file || !fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function parseRepo(full) {
  const [owner, repo] = String(full || '').split('/');
  if (!owner || !repo) throw new Error('GITHUB_REPOSITORY is required');
  return { owner, repo };
}

function appendOutput(key, value) {
  const out = process.env.GITHUB_OUTPUT;
  if (!out) return;
  const safe = sanitizeGitHubActionsOutput(key, value);
  fs.appendFileSync(out, `${key}=${safe}\n`);
}

function appendSummary(text) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) fs.appendFileSync(file, `${text}\n`);
  else console.log(text);
}

async function main() {
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  if (eventName !== 'pull_request') {
    console.log('Not a pull_request event — checkout guard inactive.');
    return;
  }

  const checkoutOutcome = (process.env.CHECKOUT_STEP_OUTCOME || '').trim();
  if (checkoutOutcome === 'success') {
    console.log('Checkout succeeded — guard not needed.');
    return;
  }

  const payload = readEvent();
  const ctx = pullRequestEventContext(payload);
  if (!ctx || !ctx.number) {
    console.error('Checkout failed and pull_request context is missing — failing closed.');
    process.exitCode = 1;
    return;
  }

  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    console.error('Checkout failed and no token to re-check PR state — failing closed.');
    process.exitCode = 1;
    return;
  }

  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY);
  let pull;
  try {
    pull = await rest(
      'GET',
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${ctx.number}`,
      token,
    );
  } catch (error) {
    console.error(`Checkout failed; PR #${ctx.number} re-fetch failed: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const classification = classifyPullRequest(pull, {
    eventHeadSha: ctx.eventHeadSha,
    eventNumber: ctx.number,
  });

  appendOutput('outcome', classification.outcome);
  appendOutput('lifecycle_skip', isLifecycleSkip(classification.outcome) ? 'true' : 'false');

  const line = summaryLine(classification);
  appendSummary(`### Checkout guard (merge ref)\n\nInitial checkout: \`${checkoutOutcome || 'failure'}\`.\n\n${line}`);

  if (isLifecycleSkip(classification.outcome)) {
    console.log(`::notice title=Checkout skipped (PR lifecycle)::${line}`);
    return;
  }

  if (classification.outcome === OUTCOMES.PROCEED) {
    console.error(
      `Checkout failed but PR #${ctx.number} is still open — merge ref missing is a genuine failure.`,
    );
    process.exitCode = 1;
    return;
  }

  console.error(`Checkout failed; eligibility outcome ${classification.outcome} — failing closed.`);
  process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { main };
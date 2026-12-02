#!/usr/bin/env node
'use strict';

/**
 * Workflow entry: classify whether a pull_request CI run should proceed.
 *   node scripts/ci/run-pr-eligibility.js
 *
 * Env: GITHUB_EVENT_PATH, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, GH_TOKEN or GITHUB_TOKEN
 * Optional: PR_NUMBER, EXPECTED_HEAD_SHA (override event)
 */

const fs = require('fs');
const path = require('path');
const { rest } = require('../../.github/scripts/github-project-lib');
const {
  OUTCOMES,
  classifyPullRequest,
  isLifecycleSkip,
  isActionableError,
  pullRequestEventContext,
  summaryLine,
} = require('../lib/ci_pr_eligibility');

function appendOutput(key, value) {
  const out = process.env.GITHUB_OUTPUT;
  if (!out) {
    console.log(`(no GITHUB_OUTPUT) ${key}=${value}`);
    return;
  }
  const safe = String(value ?? '').replace(/\r?\n/g, ' ');
  fs.appendFileSync(out, `${key}=${safe}\n`);
}

function appendSummary(text) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) {
    console.log(text);
    return;
  }
  fs.appendFileSync(file, `${text}\n`);
}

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

async function fetchPull({ owner, repo, number, token }) {
  return rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`,
    token,
  );
}

async function main() {
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  if (eventName !== 'pull_request') {
    appendOutput('outcome', OUTCOMES.PROCEED);
    appendOutput('reason', 'not_pull_request_event');
    appendSummary('### PR CI eligibility\n\nNot a `pull_request` event — CI proceeds unchanged.');
    return;
  }

  const payload = readEvent();
  const ctx = pullRequestEventContext(payload);
  const manualNumber = Number(process.env.PR_NUMBER);
  const prNumber = Number.isInteger(manualNumber) && manualNumber > 0
    ? manualNumber
    : ctx && ctx.number;
  const eventHeadSha = (process.env.EXPECTED_HEAD_SHA || (ctx && ctx.eventHeadSha) || '').trim();

  if (!prNumber) {
    appendOutput('outcome', OUTCOMES.API_ERROR);
    appendOutput('reason', 'missing_pr_number');
    appendSummary('### PR CI eligibility\n\n**API / payload error** — no pull request number on event.');
    process.exitCode = 1;
    return;
  }

  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    appendOutput('outcome', OUTCOMES.API_ERROR);
    appendOutput('reason', 'missing_token');
    appendSummary('### PR CI eligibility\n\n**API error** — no GH_TOKEN available to verify PR state.');
    process.exitCode = 1;
    return;
  }

  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY);
  let pull;
  try {
    pull = await fetchPull({ owner, repo, number: prNumber, token });
  } catch (error) {
    appendOutput('outcome', OUTCOMES.API_ERROR);
    appendOutput('reason', 'github_api_error');
    appendOutput('pr_number', String(prNumber));
    appendSummary(`### PR CI eligibility\n\n**GitHub API error** fetching PR #${prNumber}: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const classification = classifyPullRequest(pull, { eventHeadSha, eventNumber: prNumber });
  appendOutput('outcome', classification.outcome);
  appendOutput('reason', classification.reason);
  appendOutput('pr_number', String(classification.prNumber ?? prNumber));
  if (classification.headSha) appendOutput('head_sha', classification.headSha);
  if (classification.eventHeadSha) appendOutput('event_head_sha', classification.eventHeadSha);
  appendOutput('lifecycle_skip', isLifecycleSkip(classification.outcome) ? 'true' : 'false');

  const line = summaryLine(classification);
  appendSummary(`### PR CI eligibility\n\n${line}\n\nReason: \`${classification.reason}\`.`);

  if (isActionableError(classification.outcome)) {
    process.exitCode = 1;
    return;
  }

  if (isLifecycleSkip(classification.outcome)) {
    console.log(`::notice title=CI skipped (PR lifecycle)::${line}`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { main };
#!/usr/bin/env node
'use strict';

/**
 * auto-babysit.yml: live pipeline-claude babysit for R1-scope PRs (when AUTO_BABYSIT_LIVE=on),
 * otherwise universal_babysit --dry-run plus a PR visibility comment (#2671, policy follow-up 3/5).
 */

const fs = require('fs');
const { execFileSync } = require('child_process');
const path = require('path');
const { randomBytes } = require('node:crypto');
const { parseRepo, rest } = require('./github-project-lib');
const {
  inAutoBabysitR1Scope,
  parseLinkedIssueNumbers,
  buildDryRunVisibilityBody,
} = require('../../scripts/lib/auto_babysit_scope');
const { loadConfig, resolveAgent, launchableAgents } = require('../../scripts/issue_pipeline_v2_config');
const { launch } = require('../../scripts/pipeline_runners/claude');

function readEventPayload() {
  const file = process.env.GITHUB_EVENT_PATH;
  if (!file) {
    throw new Error('GITHUB_EVENT_PATH missing');
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function resolvePrNumber(event) {
  const fromPr = event?.pull_request?.number;
  if (fromPr) return Number(fromPr);
  const manual = Number(process.env.PR_NUMBER || event?.inputs?.pr_number);
  if (Number.isInteger(manual) && manual > 0) return manual;
  throw new Error('no pull request number in event');
}

function isForkPr(event) {
  const head = event?.pull_request?.head?.repo?.full_name;
  const repo = process.env.GITHUB_REPOSITORY;
  return Boolean(head && repo && head !== repo);
}

async function fetchPull({ owner, repo, number, token }) {
  return rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`,
    token,
  );
}

function runDryRunBabysit(repoRoot, prNumber) {
  const script = path.join(repoRoot, 'scripts', 'universal_babysit.sh');
  try {
    const output = execFileSync(script, ['--pr', String(prNumber), '--dry-run'], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 2 * 1024 * 1024,
    });
  return output.split('\n').slice(-40);
  } catch (error) {
    const stdout = error.stdout ? String(error.stdout).split('\n').slice(-40) : [];
    const stderr = error.stderr ? String(error.stderr).split('\n').slice(-20) : [];
    return [...stdout, ...stderr, `exit ${error.status ?? 1}`];
  }
}

async function postPrComment({ owner, repo, number, token, body }) {
  await rest(
    'POST',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}/comments`,
    token,
    { body },
  );
}

async function dispatchLiveBabysit({ owner, repo, issueNumber, config, token }) {
  const capable = launchableAgents(config, 'PR').filter(
    (id) => resolveAgent(config, id)?.runner === 'claude',
  );
  if (!capable.length) {
    throw new Error('no claude agent available for PR babysit dispatch');
  }
  const agent = resolveAgent(config, capable[0]);
  const nonce = randomBytes(16).toString('hex');
  const out = await launch({
    agent,
    issue: { number: issueNumber },
    owner,
    repo,
    stage: 'babysit',
    method: 'PR',
    purpose: 'babysit',
    nonce,
    config,
    deps: { dispatchToken: token, randomRef: () => randomBytes(8).toString('hex') },
  });
  return out.runId;
}

async function main() {
  const event = readEventPayload();
  const prNumber = resolvePrNumber(event);
  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY || '');
  const token = process.env.ENGINE_PAT || process.env.GH_TOKEN;
  if (!token) {
    throw new Error('ENGINE_PAT or GH_TOKEN required');
  }
  const repoRoot = path.resolve(__dirname, '../..');
  const liveEnabled = String(process.env.AUTO_BABYSIT_LIVE || '').trim().toLowerCase() === 'on';

  if (isForkPr(event)) {
    const body = buildDryRunVisibilityBody({
      prNumber,
      inScope: false,
      liveEnabled,
      reasons: ['Fork PRs are out of scope (token cannot act on the head repo).'],
      summaryLines: [],
    });
    await postPrComment({ owner, repo, number: prNumber, token, body });
    console.log(JSON.stringify({ event: 'auto_babysit_skip', reason: 'fork', pr: prNumber }));
    return;
  }

  const pull = await fetchPull({ owner, repo, number: prNumber, token });
  const author = pull.user?.login;
  const inScope = inAutoBabysitR1Scope({ author, prAuthors: [] });
  const issueNumbers = parseLinkedIssueNumbers(`${pull.title || ''}\n${pull.body || ''}`);
  const dryRunLines = runDryRunBabysit(repoRoot, prNumber);

  if (liveEnabled && inScope && issueNumbers.length === 1) {
    const config = loadConfig();
    const runId = await dispatchLiveBabysit({
      owner,
      repo,
      issueNumber: issueNumbers[0],
      config,
      token,
    });
    console.log(
      JSON.stringify({
        event: 'auto_babysit_dispatched',
        pr: prNumber,
        issue: issueNumbers[0],
        runId,
      }),
    );
    return;
  }

  const reasons = [];
  if (!liveEnabled) reasons.push('`AUTO_BABYSIT_LIVE` is not `on`.');
  if (!inScope) reasons.push(`Author \`${author}\` is outside R1 pipeline login scope.`);
  if (issueNumbers.length === 0) {
    reasons.push('No single `Refs #n` (or Fixes/Closes) issue on the PR for pipeline dispatch.');
  } else if (issueNumbers.length > 1) {
    reasons.push(`Multiple linked issues (${issueNumbers.join(', ')}); dispatch requires exactly one.`);
  }

  const body = buildDryRunVisibilityBody({
    prNumber,
    inScope,
    liveEnabled,
    reasons,
    summaryLines: dryRunLines,
  });
  await postPrComment({ owner, repo, number: prNumber, token, body });
  console.log(JSON.stringify({ event: 'auto_babysit_dry_run_visibility', pr: prNumber, reasons }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
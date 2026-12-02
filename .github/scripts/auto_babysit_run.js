#!/usr/bin/env node
'use strict';

/**
 * auto-babysit.yml (workflow_dispatch on main): live pipeline-claude babysit for R1-scope PRs when
 * AUTO_BABYSIT_LIVE=on, otherwise universal_babysit --dry-run plus a PR visibility comment (#2671).
 */

const fs = require('fs');
const { execFileSync } = require('child_process');
const path = require('path');
const { randomBytes } = require('node:crypto');
const { parseRepo, rest, setLabels } = require('./github-project-lib');
const {
  inAutoBabysitR1Scope,
  parseLinkedIssueNumbers,
  buildDryRunVisibilityBody,
} = require('../../scripts/lib/auto_babysit_scope');
const { fetchAllPages } = require('../../scripts/issue_pipeline_v2_comments');
const { listLinkedPrs } = require('../../scripts/lib/list_linked_prs');
const { loadConfig, resolveAgent, launchableAgents } = require('../../scripts/issue_pipeline_v2_config');
const {
  buildLaunchFailed,
  buildLaunchPending,
  buildLaunchRecord,
} = require('../../scripts/issue_pipeline_v2_launch');
const { launch } = require('../../scripts/pipeline_runners/claude');
const { classifyPullRequest, isLifecycleSkip } = require('../../scripts/lib/ci_pr_eligibility');

function readEventPayload() {
  const file = process.env.GITHUB_EVENT_PATH;
  if (!file) {
    return {};
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function resolvePrNumber(event) {
  const manual = Number(process.env.PR_NUMBER || event?.inputs?.pr_number);
  if (Number.isInteger(manual) && manual > 0) {
    return manual;
  }
  const fromPr = event?.pull_request?.number;
  if (fromPr) {
    return Number(fromPr);
  }
  throw new Error('no pull request number in event');
}

function isForkPull(pull, repoFullName) {
  const head = pull?.head?.repo?.full_name;
  return Boolean(head && repoFullName && head !== repoFullName);
}

async function fetchPull({ owner, repo, number, token }) {
  return rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`,
    token,
  );
}

async function fetchIssue({ owner, repo, number, token }) {
  return rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}`,
    token,
  );
}

function runDryRunBabysit(repoRoot, prNumber) {
  const script = path.join(repoRoot, 'scripts', 'universal_babysit.sh');
  try {
    const output = execFileSync(script, ['--pr', String(prNumber), '--dry-run'], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 512 * 1024,
      timeout: 120_000,
    });
    return output.split('\n').slice(-20);
  } catch (error) {
    if (error.killed || error.signal === 'SIGTERM') {
      return ['(dry-run timed out after 120s; see Actions log)'];
    }
    const stdout = error.stdout ? String(error.stdout).split('\n').slice(-15) : [];
    const stderr = error.stderr ? String(error.stderr).split('\n').slice(-10) : [];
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

async function postDryRunVisibility({ owner, repo, number, token, payload }) {
  const body = buildDryRunVisibilityBody(payload);
  try {
    await postPrComment({ owner, repo, number, token, body });
    return { posted: true, truncated: body.length >= 61_000 };
  } catch (error) {
    const minimal = buildDryRunVisibilityBody({ ...payload, summaryLines: [`(comment post failed: ${error.message})`] });
    try {
      await postPrComment({ owner, repo, number, token, body: minimal });
      return { posted: true, fallback: true, error: error.message };
    } catch (fallbackError) {
      console.log(
        JSON.stringify({
          event: 'auto_babysit_comment_failed',
          pr: number,
          error: error.message,
          fallbackError: fallbackError.message,
        }),
      );
      return { posted: false, error: fallbackError.message };
    }
  }
}

async function postIssueComment({ owner, repo, number, token, body }) {
  await rest(
    'POST',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}/comments`,
    token,
    { body },
  );
}

async function loadMergedPrAuthors({ owner, repo, issueNumber, token }) {
  const comments = await fetchAllPages({
    path: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/comments`,
    token,
  });
  const { prs } = await listLinkedPrs({
    owner,
    repo,
    issueNumber,
    token,
    comments,
    stage: 'In progress',
  });
  return [...new Set(prs.filter((pr) => pr.merged).map((pr) => pr.author).filter(Boolean))];
}

async function dispatchLiveBabysit({ owner, repo, issueNumber, config, token }) {
  const capable = launchableAgents(config, 'PR').filter(
    (id) => resolveAgent(config, id)?.runner === 'claude',
  );
  if (!capable.length) {
    throw new Error('no claude agent available for PR babysit dispatch');
  }
  const agentId = capable[0];
  const agent = resolveAgent(config, agentId);
  const issue = await fetchIssue({ owner, repo, number: issueNumber, token });
  const nonce = randomBytes(16).toString('hex');
  await postIssueComment({
    owner,
    repo,
    number: issueNumber,
    token,
    body: buildLaunchPending({ agent: agentId, purpose: 'babysit' }),
  });
  await setLabels(owner, repo, issueNumber, ['busy'], [], token);
  try {
    const out = await launch({
      agent,
      issue,
      owner,
      repo,
      stage: 'babysit',
      method: 'PR',
      purpose: 'babysit',
      nonce,
      config,
      deps: { dispatchToken: token, randomRef: () => randomBytes(8).toString('hex') },
    });
    await postIssueComment({
      owner,
      repo,
      number: issueNumber,
      token,
      body: buildLaunchRecord({
        runId: out.runId,
        agent: agentId,
        agentUrl: out.agentUrl || null,
        purpose: 'babysit',
        stage: 'babysit',
      }),
    });
    return { runId: out.runId, agentId };
  } catch (error) {
    await setLabels(owner, repo, issueNumber, [], ['busy'], token);
    await postIssueComment({
      owner,
      repo,
      number: issueNumber,
      token,
      body: buildLaunchFailed({ agent: agentId, reason: error.message }),
    });
    throw error;
  }
}

async function main() {
  const repoRoot = path.resolve(__dirname, '../..');
  const scriptPath = path.join(repoRoot, '.github/scripts/auto_babysit_run.js');
  if (!fs.existsSync(scriptPath)) {
    console.log(JSON.stringify({ event: 'auto_babysit_bootstrap_skip', reason: 'script not on main yet' }));
    return;
  }

  const event = readEventPayload();
  const prNumber = resolvePrNumber(event);
  const repoFullName = process.env.GITHUB_REPOSITORY || '';
  const { owner, repo } = parseRepo(repoFullName);
  const token = process.env.ENGINE_PAT || process.env.GH_TOKEN;
  const liveEnabled = String(process.env.AUTO_BABYSIT_LIVE || '').trim().toLowerCase() === 'on';

  const pull = await fetchPull({ owner, repo, number: prNumber, token: token || 'unused' });

  const eligibility = classifyPullRequest(pull);
  if (isLifecycleSkip(eligibility.outcome)) {
    console.log(
      JSON.stringify({
        event: 'auto_babysit_skip',
        reason: eligibility.reason,
        outcome: eligibility.outcome,
        pr: prNumber,
      }),
    );
    return;
  }

  if (isForkPull(pull, repoFullName)) {
    if (!token) {
      console.log(JSON.stringify({ event: 'auto_babysit_skip', reason: 'fork_no_token', pr: prNumber }));
      return;
    }
    await postDryRunVisibility({
      owner,
      repo,
      number: prNumber,
      token,
      payload: {
        prNumber,
        inScope: false,
        liveEnabled,
        reasons: ['Fork PRs are out of scope (no live dispatch; dry-run visibility only).'],
        summaryLines: [],
      },
    });
    console.log(JSON.stringify({ event: 'auto_babysit_skip', reason: 'fork', pr: prNumber }));
    return;
  }

  if (!token) {
    throw new Error('ENGINE_PAT or GH_TOKEN required for in-repo PR auto-babysit');
  }

  const author = pull.user?.login;
  const issueNumbers = parseLinkedIssueNumbers(`${pull.title || ''}\n${pull.body || ''}`);
  let prAuthors = [];
  if (issueNumbers.length === 1) {
    try {
      prAuthors = await loadMergedPrAuthors({ owner, repo, issueNumber: issueNumbers[0], token });
    } catch (error) {
      console.log(JSON.stringify({ event: 'auto_babysit_pr_authors_warn', issue: issueNumbers[0], error: error.message }));
    }
  }
  const inScope = inAutoBabysitR1Scope({ author, prAuthors });

  if (liveEnabled && inScope && issueNumbers.length === 1) {
    const config = loadConfig();
    const { runId, agentId } = await dispatchLiveBabysit({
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
        agent: agentId,
      }),
    );
    return;
  }

  const reasons = [];
  if (!liveEnabled) reasons.push('`AUTO_BABYSIT_LIVE` is not `on`.');
  if (!inScope) reasons.push(`Author \`${author}\` is outside R1 pipeline scope.`);
  if (issueNumbers.length === 0) {
    reasons.push('No single `Refs #n` (or Fixes/Closes) issue on the PR for pipeline dispatch.');
  } else if (issueNumbers.length > 1) {
    reasons.push(`Multiple linked issues (${issueNumbers.join(', ')}); dispatch requires exactly one.`);
  }

  const dryRunLines = runDryRunBabysit(repoRoot, prNumber);
  const comment = await postDryRunVisibility({
    owner,
    repo,
    number: prNumber,
    token,
    payload: { prNumber, inScope, liveEnabled, reasons, summaryLines: dryRunLines },
  });
  console.log(
    JSON.stringify({
      event: 'auto_babysit_dry_run_visibility',
      pr: prNumber,
      reasons,
      ...comment,
    }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
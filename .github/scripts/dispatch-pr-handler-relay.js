#!/usr/bin/env node
'use strict';

/**
 * Trusted `main` helper: dispatch workflow_dispatch handlers after live PR eligibility.
 * Bootstrap: pull-request-relay uses classify-pr-via-gh.sh when this file is absent on main.
 */

const { execFileSync } = require('child_process');
const { rest } = require('./github-project-lib');
const { classifyPullRequest, isLifecycleSkip, summaryLine } = require('../../scripts/lib/ci_pr_eligibility');
const { resolveEffectiveMode } = require('../../scripts/lib/secondary_review_config');
const { isAutoBabysitTarget } = require('../../scripts/lib/auto_babysit_scope');

function parseRepo(full) {
  const [owner, repo] = String(full || '').split('/');
  if (!owner || !repo) throw new Error('GITHUB_REPOSITORY is required');
  return { owner, repo };
}

async function main(env = process.env) {
  const workflow = env.WORKFLOW_FILE;
  const prNumber = Number(env.PR_NUMBER);
  const eventHeadSha = String(env.EVENT_HEAD_SHA || '').trim();
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  if (!workflow) throw new Error('WORKFLOW_FILE is required');
  if (!Number.isInteger(prNumber) || prNumber <= 0) throw new Error('PR_NUMBER is required');

  if (workflow === 'secondary-review-request.yml' && resolveEffectiveMode(env) === 'off') {
    console.log('::notice title=Relay dispatch skipped::Secondary review mode is off.');
    return;
  }

  const { owner, repo } = parseRepo(env.GITHUB_REPOSITORY);
  const pull = await rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}`,
    token,
  );
  const ignoreSupersededHead =
    workflow === 'pr-review-request.yml' || workflow === 'secondary-review-request.yml';
  const classification = classifyPullRequest(pull, {
    eventHeadSha,
    eventNumber: prNumber,
    ignoreSupersededHead,
  });
  console.log(summaryLine(classification));

  if (isLifecycleSkip(classification.outcome)) {
    console.log(`::notice title=Relay dispatch skipped::${workflow} for PR #${prNumber} (${classification.outcome})`);
    return;
  }
  if (classification.outcome !== 'proceed') {
    throw new Error(`Unexpected eligibility outcome: ${classification.outcome}`);
  }

  if (workflow === 'auto-babysit.yml' && !isAutoBabysitTarget(pull)) {
    console.log(
      `::notice title=Relay dispatch skipped::${workflow} for PR #${prNumber} `
        + '(live auto-babysit scope check failed: needs label auto-babysit+, ready for review, '
        + 'same-repository head and base main)',
    );
    return;
  }

  const extra =
    workflow === 'auto-babysit.yml'
    || workflow === 'pr-review-request.yml'
    || workflow === 'secondary-review-request.yml'
    || workflow === 'issue-agent-pr-merge.yml'
      ? ['-f', `pr_number=${prNumber}`]
      : [];

  if (workflow === 'auto-babysit.yml') {
    extra.push('-f', `head_sha=${pull.head.sha}`);
  }

  if (workflow === 'secondary-review-request.yml') {
    try {
      execFileSync(
        'gh',
        ['workflow', 'view', workflow, '--repo', env.GITHUB_REPOSITORY],
        { stdio: 'pipe', env: { ...process.env, GH_TOKEN: token } },
      );
    } catch (err) {
      const detail = String(err.stderr || err.message || err);
      if (!/HTTP 404|Could not find|not found/i.test(detail)) {
        throw err;
      }
      console.log(
        `::notice title=Relay dispatch skipped::${workflow} is not on the default branch yet; dispatch after merge.`,
      );
      return;
    }
  }

  execFileSync(
    'gh',
    ['workflow', 'run', workflow, '--repo', env.GITHUB_REPOSITORY, '--ref', 'main', ...extra],
    { stdio: 'inherit', env: { ...process.env, GH_TOKEN: token } },
  );
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}

module.exports = { main };

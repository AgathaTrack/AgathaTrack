#!/usr/bin/env node
'use strict';

/**
 * Before pull-request-relay dispatches a trusted workflow_dispatch on main,
 * confirm the PR is still open and the revision still relevant.
 *
 *   node scripts/ci/relay-dispatch-guard.js --workflow auto-babysit.yml --pr 123
 */

const { execFileSync } = require('child_process');
const { rest } = require('../../.github/scripts/github-project-lib');
const { classifyPullRequest, isLifecycleSkip, summaryLine } = require('../lib/ci_pr_eligibility');

function parseArgs(argv) {
  const out = { workflow: '', pr: 0, headSha: '', ignoreSupersededHead: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--workflow') out.workflow = argv[++i] || '';
    else if (a === '--pr') out.pr = Number(argv[++i]);
    else if (a === '--head-sha') out.headSha = argv[++i] || '';
    else if (a === '--ignore-superseded-head') out.ignoreSupersededHead = true;
  }
  if (!out.workflow) throw new Error('--workflow is required');
  if (!Number.isInteger(out.pr) || out.pr <= 0) throw new Error('--pr <number> is required');
  return out;
}

function parseRepo(full) {
  const [owner, repo] = String(full || '').split('/');
  if (!owner || !repo) throw new Error('GITHUB_REPOSITORY is required');
  return { owner, repo };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GH_TOKEN required');

  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY);
  const pull = await rest(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${args.pr}`,
    token,
  );
  const ignoreSupersededHead =
    args.ignoreSupersededHead
    || args.workflow === 'pr-review-request.yml'
    || args.workflow === 'secondary-review-request.yml';
  const classification = classifyPullRequest(pull, {
    eventHeadSha: args.headSha,
    eventNumber: args.pr,
    ignoreSupersededHead,
  });

  const line = summaryLine(classification);
  console.log(line);

  if (isLifecycleSkip(classification.outcome)) {
    console.log(`::notice title=Relay dispatch skipped::${args.workflow} for PR #${args.pr} (${classification.outcome})`);
    return;
  }
  if (classification.outcome !== 'proceed') {
    console.error(`Unexpected eligibility outcome: ${classification.outcome}`);
    process.exit(1);
  }

  const extra = [];
  if (
    args.workflow === 'auto-babysit.yml'
    || args.workflow === 'pr-review-request.yml'
    || args.workflow === 'secondary-review-request.yml'
  ) {
    extra.push('-f', `pr_number=${args.pr}`);
  } else if (args.workflow === 'issue-agent-pr-merge.yml') {
    extra.push('-f', `pr_number=${args.pr}`);
  }

  execFileSync(
    'gh',
    ['workflow', 'run', args.workflow, '--repo', process.env.GITHUB_REPOSITORY, '--ref', 'main', ...extra],
    { stdio: 'inherit', env: { ...process.env, GH_TOKEN: token } },
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = { main };
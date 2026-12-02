#!/usr/bin/env node
'use strict';

/**
 * Duplicate open-PR guard (#2907 B). Run before opening a PR.
 *
 *   node scripts/check_duplicate_open_pr.js --title "…" --branch <head> --base <base> \
 *     [--body-file path] [--task <id> ...] [--integration-branch <b>] [--pr <n>]
 *
 * Exit 0 = ok or warn (warnings on stderr/JSON), 2 = blocked by an open duplicate, 1 = error.
 */

// CLI only — before any GitHub fetch: sandbox egress needs NODE_USE_ENV_PROXY at process start.
if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const fs = require('fs');
const { resolveRepository } = require('./lib/execute_plan_project');
const { createGitHubClient, resolveToken, MissingToken } = require('./lib/execute_plan_github');
const { parseFlags, repeatedFlag } = require('./lib/github_issue_workflow_lib');
const { findDuplicates } = require('./lib/duplicate_open_pr_lib');

function usage() {
  console.error(`Usage:
  node scripts/check_duplicate_open_pr.js --title "…" --branch <head> --base <base>
    [--body-file path] [--task <id> ...] [--integration-branch <b>] [--pr <n>]`);
  process.exit(1);
}

async function openPulls() {
  const { owner, repo } = resolveRepository();
  const token = resolveToken();
  if (!token) {
    throw new MissingToken('Set EXECUTE_PLAN_TOKEN, GH_TOKEN, PAWPET_CLAUDE_TOKEN (Claude Code), or GITHUB_TOKEN');
  }
  const client = createGitHubClient({ repo: `${owner}/${repo}`, token });
  return client.listPulls({ state: 'open', pages: 10 });
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  if (typeof flags.title !== 'string' || !flags.title.trim()) usage();
  if (typeof flags.branch !== 'string' || typeof flags.base !== 'string') usage();
  const body = flags['body-file'] ? fs.readFileSync(flags['body-file'], 'utf8') : flags.body || '';
  const candidate = {
    title: flags.title,
    body,
    branch: flags.branch,
    base: flags.base,
    tasks: repeatedFlag(process.argv.slice(2), 'task'),
    integrationBranch: typeof flags['integration-branch'] === 'string' ? flags['integration-branch'] : null,
    number: flags.pr != null ? Number(flags.pr) : null,
  };
  const result = findDuplicates(candidate, await openPulls());
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'block') {
    console.error(
      `check_duplicate_open_pr: blocked — ${result.blocks.length} open PR(s) overlap this change. Stop and comment on the issue.`,
    );
    process.exit(2);
  }
  if (result.status === 'warn') {
    console.error(`check_duplicate_open_pr: warn — ${result.warns.length} open PR(s) share a Refs reference.`);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { main };

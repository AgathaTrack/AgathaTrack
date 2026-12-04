#!/usr/bin/env node
'use strict';

/**
 * Refuse to open a second pipeline PR when an open PR already covers the same work.
 *
 *   node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base <branch> --title "<title>"
 *     [--integration-branch <branch>] [--force --reason "<text>"] [--json-prs <path>]
 */

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const fs = require('fs');
const { spawnSync } = require('child_process');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { buildForceOverrideComment } = require('./lib/github_issue_workflow_claim');
const { evaluateDuplicateOpenPr } = require('./lib/check_duplicate_open_pr_lib');
const { resolveRepository } = require('./lib/execute_plan_project');

function usage() {
  console.error(`Usage:
  node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base <branch> --title <text>
    [--integration-branch <branch>] [--force --reason "<text>"] [--json-prs <path>]`);
  process.exit(1);
}

function loadOpenPrs(flags) {
  if (flags['json-prs']) {
    const raw = fs.readFileSync(flags['json-prs'], 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : parsed.prs || [];
  }
  const { owner, repo } = resolveRepository();
  const base = flags.base;
  const result = spawnSync(
    'gh',
    [
      'pr',
      'list',
      '--repo',
      `${owner}/${repo}`,
      '--state',
      'open',
      '--base',
      base,
      '--limit',
      '100',
      '--json',
      'number,title,body,baseRefName,headRefName,state',
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || 'gh pr list failed');
  }
  return JSON.parse(result.stdout || '[]');
}

function main() {
  const flags = parseFlags(process.argv.slice(2));
  const taskId = Number(flags.issue);
  const head = flags.head;
  const base = flags.base;
  const title = flags.title;
  if (!Number.isInteger(taskId) || taskId < 1 || !head || !base || !title) {
    usage();
  }
  const force = Boolean(flags.force);
  if (force && !flags.reason) {
    console.error('check_duplicate_open_pr: --force requires --reason');
    process.exit(1);
  }
  if (force && flags.reason) {
    process.stderr.write(`${buildForceOverrideComment(flags.reason)}\n`);
  }

  const evaluation = evaluateDuplicateOpenPr({
    openPrs: loadOpenPrs(flags),
    taskId,
    headBranch: head,
    baseBranch: base,
    proposedTitle: title,
    integrationBranch: flags['integration-branch'] || null,
    force,
  });

  for (const line of evaluation.messages) {
    console.error(line);
  }

  if (evaluation.level === 'block') {
    process.exit(2);
  }
  console.log(
    JSON.stringify({
      ok: true,
      level: evaluation.level,
    }),
  );
}

if (require.main === module) {
  main();
}

module.exports = { loadOpenPrs };
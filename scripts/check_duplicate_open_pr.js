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
const path = require('path');
const { spawnSync } = require('child_process');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { buildForceOverrideComment } = require('./lib/github_issue_workflow_claim');
const {
  evaluateDuplicateOpenPr,
  assertOpenPrListComplete,
} = require('./lib/check_duplicate_open_pr_lib');
const { resolveRepository } = require('./lib/execute_plan_project');

function usage() {
  console.error(`Usage:
  node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base <branch> --title <text>
    [--integration-branch <branch>] [--force --reason "<text>"] [--json-prs <path>]`);
  process.exit(1);
}

const OPEN_PR_LIMIT = 1000;

function loadOpenPrs(flags) {
  if (flags['json-prs']) {
    const raw = fs.readFileSync(flags['json-prs'], 'utf8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed && parsed.prs;
    if (!Array.isArray(list)) {
      throw new Error('--json-prs must be a JSON array or an object with a prs array');
    }
    return list;
  }
  const { owner, repo } = resolveRepository();
  const result = spawnSync(
    'gh',
    [
      'pr',
      'list',
      '--repo',
      `${owner}/${repo}`,
      '--state',
      'open',
      '--limit',
      String(OPEN_PR_LIMIT),
      '--json',
      'number,title,body,baseRefName,headRefName,state',
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || 'gh pr list failed');
  }
  const prs = JSON.parse(result.stdout || '[]');
  assertOpenPrListComplete(prs, OPEN_PR_LIMIT);
  return prs;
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

  const repoRoot = path.resolve(__dirname, '..');
  const guardArgs = [
    path.join(__dirname, 'pipeline_delivery_guard.js'),
    '--operation',
    'implement',
    '--issue',
    String(taskId),
    '--role',
    flags.role || process.env.PIPELINE_DELIVERY_ROLE || 'delivery-worker',
  ];
  if (flags['wait-launch']) {
    guardArgs.push('--wait-launch');
  }
  if (flags['mission-deliver-premature']) {
    guardArgs.push('--mission-deliver-premature');
  }
  const guard = spawnSync(process.execPath, guardArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    env: process.env,
  });
  if (guard.status !== 0) {
    const msg = (guard.stderr || guard.stdout || 'pipeline delivery guard refused implement').trim();
    console.error(msg);
    process.exit(guard.status === null ? 2 : guard.status);
  }

  let openPrs;
  try {
    openPrs = loadOpenPrs(flags);
  } catch (error) {
    // Fail closed: an unreadable or truncated open-PR list refuses, it never passes.
    console.error(`check_duplicate_open_pr: ${error.message}`);
    process.exit(2);
  }

  const evaluation = evaluateDuplicateOpenPr({
    openPrs,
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
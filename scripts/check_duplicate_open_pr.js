#!/usr/bin/env node
'use strict';

/**
 * Duplicate open-PR guard for the pre-PR step (#2907). Run it before `gh api` opens the PR.
 *
 *   node scripts/check_duplicate_open_pr.js --title "<PR title>" [--task <id>]... [--refs <issue>]... \
 *     [--head <branch>] [--base <branch>] [--allow-duplicate --reason "<text>"]
 *
 * Exit 0: no duplicate, only Refs warnings, or --allow-duplicate (the reason is printed for the PR body).
 * Exit 2: an open PR from another branch or base has the same task id or a similar title.
 * Exit 1: bad flags, or GitHub could not be read. Lists open PRs with `gh api` REST only.
 */

// CLI only, before any GitHub fetch: sandbox egress needs NODE_USE_ENV_PROXY at process start.
if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const { execFileSync } = require('child_process');
const { parseFlags, repeatedFlag } = require('./lib/github_issue_workflow_lib');
const { resolveRepository } = require('./lib/execute_plan_project');
const { findDuplicates } = require('./lib/duplicate_open_pr');

class UsageError extends Error {}

function usage() {
  throw new UsageError(
    'Usage: node scripts/check_duplicate_open_pr.js --title "<PR title>" [--task <id>]... [--refs <issue>]... ' +
      '[--head <branch>] [--base <branch>] [--allow-duplicate --reason "<text>"]',
  );
}

/** Every OPEN pull request in the repository, through `gh api` REST (no GraphQL, no `gh pr`). */
function listOpenPulls(repoFull) {
  const pulls = [];
  for (let page = 1; page <= 50; page += 1) {
    const raw = execFileSync(
      'gh',
      ['api', `repos/${repoFull}/pulls?state=open&per_page=100&page=${page}`],
      { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 },
    );
    const items = JSON.parse(raw);
    pulls.push(...items);
    if (items.length < 100) break;
  }
  return pulls;
}

function currentBranch() {
  return execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
}

/**
 * Pure decision: the printed lines and the exit code. `pulls` is injected for tests.
 * @returns {{ code: number, lines: string[] }}
 */
function runCheck({ argv, pulls, repoFull, head, base }) {
  const flags = parseFlags(argv);
  const tasks = repeatedFlag(argv, 'task');
  const issues = repeatedFlag(argv, 'refs').map(Number);
  const title = typeof flags.title === 'string' ? flags.title.trim() : '';
  if (tasks.length === 0 && !title && issues.length === 0) usage();
  if (issues.some((n) => !Number.isInteger(n) || n < 1)) usage();
  const allow = flags['allow-duplicate'] !== undefined;
  const reason = typeof flags.reason === 'string' ? flags.reason.trim() : '';
  if (allow && !reason) {
    throw new UsageError('--allow-duplicate requires --reason "<text>" (it goes in the PR body)');
  }
  if (!head) usage();

  const { blocks, warns } = findDuplicates({ pulls, caller: { head, base, headRepo: repoFull, title, tasks, issues } });
  const lines = [];
  for (const { pr, reasons } of blocks) {
    lines.push(`BLOCK: PR #${pr.number} (${pr.head?.ref} -> ${pr.base?.ref}) "${pr.title}": ${reasons.join('; ')}`);
  }
  for (const { pr, reasons } of warns) {
    lines.push(`WARN: PR #${pr.number} (${pr.head?.ref} -> ${pr.base?.ref}): ${reasons.join('; ')}`);
  }

  if (blocks.length > 0 && allow) {
    lines.push(`ALLOWED duplicate (put this in the PR body): ${reason}`);
    return { code: 0, lines };
  }
  if (blocks.length > 0) {
    lines.push(
      `Duplicate open PR(s) for ${repoFull}. Not opening. Continue the existing PR, or pass --allow-duplicate --reason "<text>" if this one is intended.`,
    );
    return { code: 2, lines };
  }
  lines.push(
    `No duplicate open PR (${tasks.length ? `tasks: ${tasks.join(', ')}` : ''}${title ? ` title: "${title}"` : ''}${issues.length ? ` refs: ${issues.map((n) => `#${n}`).join(' ')}` : ''}).`,
  );
  return { code: 0, lines };
}

function main(argv) {
  const { owner, repo } = resolveRepository();
  const repoFull = `${owner}/${repo}`;
  const flags = parseFlags(argv);
  const head = typeof flags.head === 'string' ? flags.head : currentBranch();
  const base = typeof flags.base === 'string' ? flags.base : 'main';
  // Validate flags before the GitHub read, so bad input never costs a call.
  runCheck({ argv, pulls: [], repoFull, head, base });
  const pulls = listOpenPulls(repoFull);
  return runCheck({ argv, pulls, repoFull, head, base });
}

if (require.main === module) {
  try {
    const { code, lines } = main(process.argv.slice(2));
    for (const line of lines) console.log(line);
    process.exit(code);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { runCheck, listOpenPulls };

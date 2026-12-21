'use strict';

const { spawnSync } = require('node:child_process');
const { linksIssue } = require('./list_linked_prs');
const { resolveRepository } = require('./execute_plan_project');

/** Stages that never record `done handoff` for pushed delivery work. */
const NON_DELIVERY_HANDOFF_STAGES = new Set(['To do', 'In analysis']);

function defaultSpawn(command, args, options) {
  return spawnSync(command, args, { encoding: 'utf8', ...options });
}

function currentBranch({ cwd, spawn = defaultSpawn } = {}) {
  const result = spawn('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.status !== 0) {
    throw new Error(`git branch: ${(result.stderr || result.stdout || '').trim() || 'failed'}`);
  }
  return String(result.stdout || '').trim();
}

function countCommitsAhead({ cwd, baseRef = 'origin/main', spawn = defaultSpawn } = {}) {
  const fetch = spawn('git', ['fetch', 'origin', 'main'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  if (fetch.status !== 0) {
    throw new Error(`git fetch origin main: ${(fetch.stderr || fetch.stdout || '').trim() || 'failed'}`);
  }
  const result = spawn('git', ['rev-list', '--count', `${baseRef}..HEAD`], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.status !== 0) {
    throw new Error(`git rev-list: ${(result.stderr || result.stdout || '').trim() || 'failed'}`);
  }
  const count = Number.parseInt(String(result.stdout || '').trim(), 10);
  return Number.isFinite(count) ? count : 0;
}

function listOpenPrs({ owner, repo, spawn = defaultSpawn } = {}) {
  const result = spawn(
    'gh',
    ['pr', 'list', '--repo', `${owner}/${repo}`, '--state', 'open', '--limit', '100', '--json', 'number,title,body,headRefName,state'],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  if (result.status !== 0) {
    throw new Error(`gh pr list: ${(result.stderr || result.stdout || '').trim() || 'failed'}`);
  }
  try {
    const parsed = JSON.parse(result.stdout || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    throw new Error('gh pr list: invalid JSON');
  }
}

function findOpenLinkedPrForHead({ openPrs, issueNumber, headBranch }) {
  const head = String(headBranch || '').trim();
  if (!head) return null;
  for (const pr of openPrs || []) {
    if (String(pr.headRefName || '').trim() !== head) continue;
    const text = `${pr.title || ''}\n${pr.body || ''}`;
    if (linksIssue(text, issueNumber)) {
      return pr;
    }
  }
  return null;
}

/**
 * Refuse `done handoff` when the run branch has unique commits but no open linked PR on that head.
 *
 * @param {{
 *   issueNumber: number,
 *   stage?: string,
 *   cwd?: string,
 *   baseRef?: string,
 *   owner?: string,
 *   repo?: string,
 *   deps?: {
 *     currentBranch?: typeof currentBranch,
 *     countCommitsAhead?: typeof countCommitsAhead,
 *     listOpenPrs?: typeof listOpenPrs,
 *     findOpenLinkedPrForHead?: typeof findOpenLinkedPrForHead,
 *   },
 * }} args
 */
function assertDoneHandoffAllowed({
  issueNumber,
  stage = process.env.PIPELINE_STAGE,
  cwd = process.cwd(),
  baseRef = 'origin/main',
  owner,
  repo,
  deps = {},
} = {}) {
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    throw new Error('assertDoneHandoffAllowed: issueNumber required');
  }
  const stageName = String(stage || '').trim();
  if (NON_DELIVERY_HANDOFF_STAGES.has(stageName)) {
    return { skipped: true, reason: 'non-delivery-stage' };
  }

  const countAhead = (deps.countCommitsAhead || countCommitsAhead)({ cwd, baseRef });
  if (countAhead <= 0) {
    return { allowed: true, reason: 'no-unique-commits', commitsAhead: 0 };
  }

  const headBranch = (deps.currentBranch || currentBranch)({ cwd });
  let resolvedOwner = owner;
  let resolvedRepo = repo;
  if (!resolvedOwner || !resolvedRepo) {
    const resolved = resolveRepository();
    resolvedOwner = resolved.owner;
    resolvedRepo = resolved.repo;
  }
  const openPrs = (deps.listOpenPrs || listOpenPrs)({ owner: resolvedOwner, repo: resolvedRepo });
  const linked = (deps.findOpenLinkedPrForHead || findOpenLinkedPrForHead)({
    openPrs,
    issueNumber,
    headBranch,
  });
  if (linked) {
    return { allowed: true, reason: 'open-linked-pr', commitsAhead: countAhead, pr: linked.number, headBranch };
  }

  const message =
    `done handoff refused: branch \`${headBranch}\` is ${countAhead} commit(s) ahead of \`${baseRef}\` ` +
    `but no open PR with \`Refs #${issueNumber}\` (or equivalent) uses that head. ` +
    'Open the PR after `node scripts/check_duplicate_open_pr.js --issue <n> … --role delivery-worker`, ' +
    'apply `auto-babysit+` when handing off babysit, then record `done handoff`.';
  const error = new Error(message);
  error.code = 'HANDOFF_WITHOUT_PR';
  throw error;
}

module.exports = {
  NON_DELIVERY_HANDOFF_STAGES,
  assertDoneHandoffAllowed,
  currentBranch,
  countCommitsAhead,
  listOpenPrs,
  findOpenLinkedPrForHead,
};
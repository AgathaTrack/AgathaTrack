#!/usr/bin/env node
/**
 * Preflight guard for /e2e-debug — detect in-progress remedial work before bootstrap,
 * and the only entry point that opens a remedial PR (--create-pr).
 *
 * Usage:
 *   node scripts/e2e_debug_status.mjs --json
 *   node scripts/e2e_debug_status.mjs --join --remedial-branch cursor/preuat-fix-abc12345-6bba --json
 *   node scripts/e2e_debug_status.mjs --claim --issue <n> --merge-sha <sha> --json
 *   node scripts/e2e_debug_status.mjs --release --issue <n> --json
 *   node scripts/e2e_debug_status.mjs --create-pr --remedial-branch <branch> --title <t> --body-file <f> [--issue <n>] [--join] --json
 *   node scripts/e2e_debug_status.mjs ... --force --reason "<why the guard is overridden>"
 *
 * Exit codes:
 *   0 — safe to start, PR created, or joined an existing remedial PR
 *   2 — blocked (another agent busy, open remedial PR without --join, or usage error)
 *   1 — error (GitHub call failed, remedial branch not on origin)
 *
 * GitHub access is REST only (gh api). gh pr, gh issue and gh repo view use GraphQL,
 * which Claude Code sessions refuse with 403.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// gh fills {owner}/{repo} from the checkout's remote.
const REPO = 'repos/{owner}/{repo}';
// Any cloud-agent suffix (4 hex chars), not only the /e2e-debug default -6bba.
const REMEDIAL_BRANCH_RE = /^cursor\/preuat-fix-[0-9a-f]{6,40}-[0-9a-f]{4}$/i;
// Branches named for an /e2e-debug session (for example cursor/e2e-debug-solo-remedial-6030).
const E2E_DEBUG_BRANCH_RE = /^cursor\/e2e-debug-[a-z0-9][a-z0-9._-]*$/i;
export const SESSION_START_MARKER = '/e2e-debug session start';

function usageError(msg) {
  console.error(`e2e_debug_status: ${msg}`);
  console.error(
    'usage: node scripts/e2e_debug_status.mjs [--join] [--remedial-branch <branch>] [--claim|--release --issue <n>] [--create-pr --title <t> --body-file <f>] [--merge-sha <sha>] [--force --reason <text>] [--json]',
  );
  process.exit(2);
}

function ghJson(args) {
  const result = spawnSync('gh', args, { cwd: repoRoot, encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  const text = (result.stdout || '').trim();
  return text ? JSON.parse(text) : null;
}

/**
 * List endpoint over every page. `--slurp` returns one array per page; flatten them so a
 * remedial PR on page 2+ is never missed.
 */
function ghPagedArray(path) {
  const pages = ghJson(['api', '--paginate', '--slurp', path]);
  if (!Array.isArray(pages)) {
    return [];
  }
  return pages.flatMap((page) => (Array.isArray(page) ? page : []));
}

function ghTry(args) {
  const result = spawnSync('gh', args, { cwd: repoRoot, encoding: 'utf8' });
  return {
    ok: result.status === 0,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    status: result.status ?? 1,
  };
}

function labelCliTry(args) {
  const result = spawnSync('node', ['scripts/github_issue_workflow.js', ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  return {
    ok: result.status === 0,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    status: result.status ?? 1,
  };
}

function parseArgs() {
  const opts = {
    json: false,
    join: false,
    force: false,
    reason: null,
    claim: false,
    release: false,
    createPr: false,
    title: null,
    bodyFile: null,
    issue: null,
    mergeSha: null,
    remedialBranch: null,
  };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--json':
        opts.json = true;
        break;
      case '--join':
        opts.join = true;
        break;
      case '--force':
        opts.force = true;
        break;
      case '--reason':
        opts.reason = argv[++i];
        if (!opts.reason) usageError('--reason requires a value');
        break;
      case '--claim':
        opts.claim = true;
        break;
      case '--release':
        opts.release = true;
        break;
      case '--create-pr':
        opts.createPr = true;
        break;
      case '--title':
        opts.title = argv[++i];
        if (!opts.title) usageError('--title requires a value');
        break;
      case '--body-file':
        opts.bodyFile = argv[++i];
        if (!opts.bodyFile) usageError('--body-file requires a value');
        break;
      case '--issue':
        opts.issue = Number(argv[++i]);
        if (!Number.isInteger(opts.issue) || opts.issue < 1) {
          usageError('--issue requires a positive integer');
        }
        break;
      case '--merge-sha':
        opts.mergeSha = argv[++i];
        if (!opts.mergeSha) usageError('--merge-sha requires a value');
        break;
      case '--remedial-branch':
        opts.remedialBranch = argv[++i];
        if (!opts.remedialBranch) usageError('--remedial-branch requires a value');
        break;
      default:
        usageError(`unknown argument: ${arg}`);
    }
  }
  if (opts.claim && opts.release) {
    usageError('--claim and --release are mutually exclusive');
  }
  if (opts.createPr && (opts.claim || opts.release)) {
    usageError('--create-pr cannot be combined with --claim or --release');
  }
  if ((opts.claim || opts.release) && !opts.issue) {
    usageError('--claim/--release require --issue');
  }
  const forceError = validateForceArgs(opts);
  if (forceError) {
    usageError(forceError);
  }
  return opts;
}

export function isRemedialBranch(branch) {
  const name = branch || '';
  return REMEDIAL_BRANCH_RE.test(name) || E2E_DEBUG_BRANCH_RE.test(name);
}

/** True when a PR file list includes changes under e2e/. Accepts REST (`filename`) or `path`. */
export function prTouchesE2eFiles(files) {
  if (!Array.isArray(files)) {
    return false;
  }
  return files.some((entry) => {
    const filePath = typeof entry === 'string' ? entry : entry?.filename ?? entry?.path;
    return typeof filePath === 'string' && filePath.startsWith('e2e/');
  });
}

/**
 * Main pre-UAT gate is blocking when the latest run is in-flight or not success.
 * @param {{ status?: string, conclusion?: string|null }|null|undefined} run
 */
export function isMainPreUatGateBlocking(run) {
  if (!run) {
    return false;
  }
  if (run.status !== 'completed') {
    return true;
  }
  return run.conclusion !== 'success';
}

/**
 * Dedupe remedial + e2e-touching PRs by number (remedial metadata wins).
 * @param {object[]} remedialPrs
 * @param {object[]} e2eTouchingPrs
 */
export function mergeBlockingPrs(remedialPrs, e2eTouchingPrs) {
  const byNumber = new Map();
  for (const pr of e2eTouchingPrs) {
    byNumber.set(pr.number, { ...pr, blocker_kind: 'e2e_touch' });
  }
  for (const pr of remedialPrs) {
    byNumber.set(pr.number, { ...pr, blocker_kind: 'remedial_branch' });
  }
  return [...byNumber.values()].sort((a, b) => a.number - b.number);
}

/**
 * @param {{ labels?: { name: string }[], title?: string }} issue
 * @param {boolean} hasSessionComment
 */
export function issueMatchesE2eDebugSession(issue, hasSessionComment = false) {
  const labels = (issue.labels || []).map((label) => label.name);
  if (labels.includes('e2e-debug')) {
    return true;
  }
  if (/e2e-debug/i.test(issue.title || '')) {
    return true;
  }
  return hasSessionComment;
}

/** Map a REST `GET /pulls` entry to the shape the guard uses. */
export function toPrSummary(pr) {
  return {
    number: pr.number,
    url: pr.html_url,
    headRefName: pr.head?.ref ?? '',
    updatedAt: pr.updated_at,
    title: pr.title,
    state: pr.state,
    draft: Boolean(pr.draft),
  };
}

/** Open PRs only: a merged or closed remedial PR never blocks a new wave. */
export function selectOpenRemedialPrs(prs) {
  return prs.filter((pr) => pr.state === 'open' && isRemedialBranch(pr.headRefName));
}

/** The caller's own claim (its control issue) must not block its own PR creation. */
export function excludeOwnClaim(busyIssues, ownIssueNumber) {
  if (!ownIssueNumber) {
    return busyIssues;
  }
  return busyIssues.filter((issue) => issue.number !== ownIssueNumber);
}

/** Returns an error message, or null when `--force` is acceptable. */
export function validateForceArgs({ force, reason }) {
  if (!force) {
    return null;
  }
  if (typeof reason !== 'string' || reason.trim().length < 10) {
    return '--force requires --reason "<why the guard is overridden>" (at least 10 characters)';
  }
  return null;
}

/** Markdown record of a forced override, for the PR body and the control issue. */
export function buildForceRecord({ reason, at, overridden = [] }) {
  const lines = ['## e2e-debug --force override', `- reason: ${reason.trim()}`, `- forced_at: ${at}`];
  if (overridden.length > 0) {
    lines.push(`- overridden_blockers: ${overridden.join(', ')}`);
  }
  return lines.join('\n');
}

/** Returns an error message, or null when the branch is one the guard will see once the PR exists. */
export function remedialBranchCreateError(branch) {
  if (!branch) {
    return '--remedial-branch is required';
  }
  if (!isRemedialBranch(branch)) {
    return `branch ${branch} does not match the remedial pattern; the guard could not see the PR it creates`;
  }
  return null;
}

/**
 * What --create-pr does, given a preflight result taken immediately before it runs.
 * @returns {{ action: 'create'|'join'|'refuse', exit_code: number, reason?: string }}
 */
export function decideRemedialPrAction({ preflight, force = false, join = false }) {
  if (preflight.reason === 'join_existing_remedial_pr') {
    return { action: 'join', exit_code: 0 };
  }
  if (join) {
    // --join never creates: a forced create would POST with no title or body.
    if (preflight.safe_to_start) {
      return { action: 'refuse', exit_code: 2, reason: 'no_open_remedial_pr_to_join' };
    }
    return { action: 'refuse', exit_code: 2, reason: preflight.reason };
  }
  if (preflight.safe_to_start || force) {
    return { action: 'create', exit_code: 0 };
  }
  return { action: 'refuse', exit_code: 2, reason: preflight.reason };
}

/**
 * @param {{
 *   remedialPrs: object[],
 *   e2eTouchingPrs?: object[],
 *   mainPreUatBlocking?: boolean,
 *   busyIssues: object[],
 *   join: boolean,
 *   force: boolean,
 *   remedialBranch: string|null,
 * }} input
 */
export function evaluatePreflight(input) {
  const {
    remedialPrs,
    e2eTouchingPrs = [],
    mainPreUatBlocking = false,
    busyIssues,
    join,
    force,
    remedialBranch,
  } = input;

  const activeE2ePrs =
    mainPreUatBlocking && !force
      ? e2eTouchingPrs.filter((pr) => !isRemedialBranch(pr.headRefName))
      : [];

  const blockingPrs = mergeBlockingPrs(remedialPrs, activeE2ePrs);
  const blockers = [];

  for (const issue of busyIssues) {
    blockers.push({
      type: 'busy_issue',
      issue: issue.number,
      url: issue.url,
      title: issue.title,
      updated_at: issue.updatedAt,
    });
  }

  for (const pr of blockingPrs) {
    blockers.push({
      type:
        pr.blocker_kind === 'remedial_branch'
          ? 'open_remedial_pr'
          : 'open_e2e_pr_while_main_red',
      number: pr.number,
      url: pr.url,
      branch: pr.headRefName,
      updated_at: pr.updatedAt,
      title: pr.title,
    });
  }

  if (busyIssues.length > 0 && !force) {
    return {
      safe_to_start: false,
      reason: 'e2e_debug_in_progress',
      recommended_action: 'wait_or_join',
      blockers,
      busy_issue: busyIssues[0],
      open_remedial_pr: blockingPrs[0] ?? null,
      main_pre_uat_blocking: mainPreUatBlocking,
    };
  }

  if (blockingPrs.length > 0 && !force) {
    const target = blockingPrs.find((pr) => pr.headRefName === remedialBranch) || blockingPrs[0];
    if (join) {
      if (remedialBranch && target.headRefName !== remedialBranch) {
        return {
          safe_to_start: false,
          reason: 'join_branch_mismatch',
          recommended_action: 'use_existing_branch',
          blockers,
          open_remedial_pr: target,
          expected_branch: target.headRefName,
          requested_branch: remedialBranch,
          main_pre_uat_blocking: mainPreUatBlocking,
        };
      }
      return {
        safe_to_start: true,
        reason: 'join_existing_remedial_pr',
        recommended_action: 'join_existing_pr',
        blockers: blockers.filter(
          (b) => b.type !== 'open_remedial_pr' && b.type !== 'open_e2e_pr_while_main_red',
        ),
        open_remedial_pr: target,
        main_pre_uat_blocking: mainPreUatBlocking,
      };
    }

    const reason =
      remedialPrs.length > 0
        ? 'open_remedial_pr'
        : 'open_e2e_pr_while_main_red';
    return {
      safe_to_start: false,
      reason,
      recommended_action: 'join_existing_pr',
      blockers,
      open_remedial_pr: target,
      main_pre_uat_blocking: mainPreUatBlocking,
    };
  }

  return {
    safe_to_start: true,
    reason: 'clear',
    recommended_action: 'start_fresh',
    blockers: [],
    open_remedial_pr: null,
    main_pre_uat_blocking: mainPreUatBlocking,
  };
}

/** Open PRs into main, via REST (gh pr list is GraphQL and refused in Claude Code sessions). */
function listOpenMainPrs() {
  return ghPagedArray(`${REPO}/pulls?state=open&base=main&per_page=100`).map(toPrSummary);
}

export function findOpenRemedialPrs() {
  return selectOpenRemedialPrs(listOpenMainPrs());
}

function findOpenE2eTouchingPrs() {
  const touching = [];
  for (const pr of listOpenMainPrs()) {
    if (isRemedialBranch(pr.headRefName)) {
      continue;
    }
    const files = ghPagedArray(`${REPO}/pulls/${pr.number}/files?per_page=100`);
    if (prTouchesE2eFiles(files)) {
      touching.push(pr);
    }
  }
  return touching;
}

function getLatestMainPreUatRun() {
  const runs = ghJson([
    'run',
    'list',
    '--workflow',
    'pre-uat-e2e.yml',
    '--branch',
    'main',
    '--limit',
    '1',
    '--json',
    'databaseId,url,conclusion,status,headSha,createdAt',
  ]);
  if (!Array.isArray(runs) || runs.length === 0) {
    return null;
  }
  return runs[0];
}

function collectPreflightContext() {
  const remedialPrs = findOpenRemedialPrs();
  const mainPreUatRun = getLatestMainPreUatRun();
  const mainPreUatBlocking = isMainPreUatGateBlocking(mainPreUatRun);
  const e2eTouchingPrs = mainPreUatBlocking ? findOpenE2eTouchingPrs() : [];
  const busyIssues = findBusyE2eDebugIssues();
  return {
    remedialPrs,
    e2eTouchingPrs,
    mainPreUatBlocking,
    mainPreUatRun,
    busyIssues,
  };
}

function issueHasSessionStartComment(issueNumber) {
  const comments = ghPagedArray(`${REPO}/issues/${issueNumber}/comments?per_page=100`);
  return comments.some((comment) => (comment.body || '').includes(SESSION_START_MARKER));
}

function findBusyE2eDebugIssues() {
  const issues = ghPagedArray(`${REPO}/issues?state=open&labels=busy&per_page=100`);
  return issues
    .filter((issue) => !issue.pull_request)
    .map((issue) => ({
      number: issue.number,
      url: issue.html_url,
      title: issue.title,
      updatedAt: issue.updated_at,
      labels: (issue.labels || []).map((label) => ({ name: label.name })),
    }))
    .filter((issue) => issueMatchesE2eDebugSession(issue) || issueHasSessionStartComment(issue.number));
}

function getIssue(issueNumber) {
  const issue = ghJson(['api', `${REPO}/issues/${issueNumber}`]);
  return {
    number: issue.number,
    url: issue.html_url,
    title: issue.title,
    labels: (issue.labels || []).map((label) => ({ name: label.name })),
  };
}

function issueHasLabel(issue, label) {
  return (issue.labels || []).some((entry) => entry.name === label);
}

function ensureE2eDebugLabel() {
  const created = ghTry([
    'label',
    'create',
    'e2e-debug',
    '--description',
    'Active /e2e-debug pre-UAT remedial session',
    '--color',
    'd93f0b',
  ]);
  if (!created.ok && !/already exists/i.test(created.stderr)) {
    console.error(created.stderr || created.stdout);
    process.exit(1);
  }
}

function postIssueComment(issueNumber, body) {
  const result = spawnSync(
    'node',
    ['scripts/github_issue_workflow.js', 'comment', '--issue', String(issueNumber), '--body', body],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
}

function rollbackClaim(issueNumber) {
  labelCliTry([
    'remove-label',
    '--issue',
    String(issueNumber),
    '--label',
    'busy',
    '--label',
    'e2e-debug',
  ]);
}

function claimBlocked(payload) {
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.error(`claim blocked: ${payload.reason}`);
    if (payload.busy_issue?.url) {
      console.error(`busy_issue: ${payload.busy_issue.url}`);
    }
  }
  process.exit(2);
}

function claimWork(issueNumber, mergeSha, { force = false, reason = null } = {}) {
  const context = collectPreflightContext();
  const preflight = evaluatePreflight({
    remedialPrs: context.remedialPrs,
    e2eTouchingPrs: context.e2eTouchingPrs,
    mainPreUatBlocking: context.mainPreUatBlocking,
    busyIssues: context.busyIssues,
    join: false,
    force,
    remedialBranch: null,
  });

  if (!preflight.safe_to_start && preflight.reason === 'e2e_debug_in_progress') {
    claimBlocked({
      action: 'claim',
      ok: false,
      reason: 'e2e_debug_in_progress',
      busy_issue: preflight.busy_issue,
      blockers: preflight.blockers,
    });
  }

  if (
    !preflight.safe_to_start &&
    (preflight.reason === 'open_remedial_pr' || preflight.reason === 'open_e2e_pr_while_main_red')
  ) {
    claimBlocked({
      action: 'claim',
      ok: false,
      reason: preflight.reason,
      open_remedial_pr: preflight.open_remedial_pr,
      recommended_action: 'join_existing_pr',
      blockers: preflight.blockers,
      main_pre_uat_blocking: preflight.main_pre_uat_blocking,
    });
  }

  const issue = getIssue(issueNumber);
  if (!force && issueHasLabel(issue, 'busy')) {
    claimBlocked({
      action: 'claim',
      ok: false,
      reason: 'issue_already_busy',
      issue: issueNumber,
      url: issue.url,
    });
  }

  ensureE2eDebugLabel();

  const labelResult = labelCliTry([
    'add-label',
    '--issue',
    String(issueNumber),
    '--label',
    'e2e-debug',
    '--label',
    'busy',
  ]);
  if (!labelResult.ok) {
    console.error(labelResult.stderr || labelResult.stdout);
    process.exit(1);
  }

  const body = [
    '## /e2e-debug session start',
    mergeSha ? `- merge_sha: \`${mergeSha}\`` : null,
    `- claimed_at: ${new Date().toISOString()}`,
    '',
    'Remedial orchestration in progress — do not start a duplicate `/e2e-debug` until this session releases `busy`.',
    force
      ? ['', buildForceRecord({ reason, at: new Date().toISOString(), overridden: describeBlockers(preflight.blockers) })]
      : null,
  ]
    .flat()
    .filter((line) => line !== null)
    .join('\n');
  postIssueComment(issueNumber, body);

  const competitors = findBusyE2eDebugIssues().filter((entry) => entry.number !== issueNumber);
  if (competitors.length > 0) {
    rollbackClaim(issueNumber);
    claimBlocked({
      action: 'claim',
      ok: false,
      reason: 'claim_race_detected',
      competitors,
    });
  }

  return { ok: true, issue: issueNumber, merge_sha: mergeSha ?? null, forced: force };
}

function releaseWork(issueNumber) {
  const body = [
    '## /e2e-debug session end',
    `- released_at: ${new Date().toISOString()}`,
    '',
    'Remedial PR ready — invoke `/babysit-uat` immediately in this session (merge + pre-UAT watch). Do not stop here.',
  ].join('\n');

  postIssueComment(issueNumber, body);

  labelCliTry([
    'remove-label',
    '--issue',
    String(issueNumber),
    '--label',
    'busy',
    '--label',
    'e2e-debug',
  ]);
  return { ok: true, issue: issueNumber };
}

function describeBlockers(blockers) {
  return blockers.map((b) => `${b.type}#${b.number ?? b.issue}`);
}

function emit(payload, json) {
  if (json) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const detail = payload.pr?.url ?? payload.reason ?? '';
  console.log(`${payload.action}: ${payload.decision} ${detail}`.trim());
}

/**
 * The single entry point that opens a remedial PR. Preflight runs here, immediately before
 * `gh api POST pulls`, so a PR opened earlier in the same session still blocks.
 */
function runCreatePr(opts) {
  const branchError = remedialBranchCreateError(opts.remedialBranch);
  if (branchError) {
    usageError(branchError);
  }
  if (!opts.join && (!opts.title || !opts.bodyFile)) {
    usageError('--create-pr requires --title and --body-file (not needed with --join)');
  }

  const context = collectPreflightContext();
  const input = {
    remedialPrs: context.remedialPrs,
    e2eTouchingPrs: context.e2eTouchingPrs,
    mainPreUatBlocking: context.mainPreUatBlocking,
    busyIssues: excludeOwnClaim(context.busyIssues, opts.issue),
    join: opts.join,
    remedialBranch: opts.remedialBranch,
  };
  const preflight = evaluatePreflight({ ...input, force: opts.force });
  const decision = decideRemedialPrAction({ preflight, force: opts.force, join: opts.join });
  const base = {
    action: 'create-pr',
    remedial_branch: opts.remedialBranch,
    forced: opts.force,
  };

  if (decision.action === 'refuse') {
    emit(
      {
        ...base,
        ok: false,
        decision: 'refuse',
        reason: decision.reason,
        recommended_action: preflight.recommended_action,
        open_remedial_pr: preflight.open_remedial_pr,
        blockers: preflight.blockers,
      },
      opts.json,
    );
    process.exit(decision.exit_code);
  }

  if (decision.action === 'join') {
    emit({ ...base, ok: true, decision: 'join', pr: preflight.open_remedial_pr }, opts.json);
    return;
  }

  const onOrigin = spawnSync('git', ['ls-remote', '--heads', 'origin', opts.remedialBranch], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (onOrigin.status !== 0 || !onOrigin.stdout.trim()) {
    console.error(`e2e_debug_status: branch ${opts.remedialBranch} is not on origin — push it, then rerun --create-pr`);
    process.exit(1);
  }

  let body = '';
  try {
    body = opts.bodyFile ? fs.readFileSync(opts.bodyFile, 'utf8') : '';
  } catch (error) {
    console.error(`e2e_debug_status: cannot read --body-file: ${error.message}`);
    process.exit(1);
  }

  let forceRecord = null;
  if (opts.force) {
    const wouldBlock = evaluatePreflight({ ...input, force: false }).blockers;
    forceRecord = buildForceRecord({
      reason: opts.reason,
      at: new Date().toISOString(),
      overridden: describeBlockers(wouldBlock),
    });
    body = `${body.trimEnd()}\n\n${forceRecord}\n`;
  }

  const created = ghJson([
    'api',
    '-X',
    'POST',
    `${REPO}/pulls`,
    '-f',
    `title=${opts.title}`,
    '-f',
    `head=${opts.remedialBranch}`,
    '-f',
    'base=main',
    '-f',
    `body=${body}`,
  ]);

  if (forceRecord && opts.issue) {
    postIssueComment(opts.issue, forceRecord);
  }

  emit({ ...base, ok: true, decision: 'create', pr: { number: created.number, url: created.html_url } }, opts.json);
}

function main() {
  const opts = parseArgs();

  if (opts.claim) {
    const claim = claimWork(opts.issue, opts.mergeSha, { force: opts.force, reason: opts.reason });
    const payload = { action: 'claim', ...claim };
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(`claimed issue #${opts.issue}`);
    }
    return;
  }

  if (opts.release) {
    const released = releaseWork(opts.issue);
    const payload = { action: 'release', ...released };
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(`released issue #${opts.issue}`);
    }
    return;
  }

  if (opts.createPr) {
    runCreatePr(opts);
    return;
  }

  const context = collectPreflightContext();
  const result = evaluatePreflight({
    remedialPrs: context.remedialPrs,
    e2eTouchingPrs: context.e2eTouchingPrs,
    mainPreUatBlocking: context.mainPreUatBlocking,
    busyIssues: context.busyIssues,
    join: opts.join,
    force: opts.force,
    remedialBranch: opts.remedialBranch,
  });

  const payload = {
    ...result,
    remedial_prs: context.remedialPrs,
    e2e_touching_prs: context.e2eTouchingPrs,
    main_pre_uat_run: context.mainPreUatRun,
    busy_issues: context.busyIssues,
  };

  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else if (result.safe_to_start) {
    console.log(`safe_to_start: yes (${result.reason})`);
    if (result.open_remedial_pr) {
      console.log(`join: ${result.open_remedial_pr.url}`);
    }
  } else {
    console.log(`safe_to_start: no (${result.reason})`);
    console.log(`recommended_action: ${result.recommended_action}`);
    for (const blocker of result.blockers) {
      console.log(`blocker: ${blocker.type} ${blocker.url}`);
    }
  }

  if (!result.safe_to_start) {
    process.exit(2);
  }
}

const invokedAsMain =
  process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(`file://${process.argv[1]}`);
if (invokedAsMain) {
  main();
}

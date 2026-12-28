#!/usr/bin/env node
/**
 * Merge coordination preflight for /babysit-plus and universal_babysit.sh — mutex + FIFO yield before merge.
 *
 * Usage:
 *   node scripts/babysit_merge_preflight.mjs --pr <url|num> [--json]
 *   node scripts/babysit_merge_preflight.mjs --pr <url|num> --claim [--force] [--json]
 *   node scripts/babysit_merge_preflight.mjs --pr <url|num> --release [--json]
 *   node scripts/babysit_merge_preflight.mjs --pr <url|num> --ci-state [--json]           (Actions only)
 *   node scripts/babysit_merge_preflight.mjs --pr <url|num> --recheck --expect-sha <sha> [--json]  (Actions only)
 *
 * Plain evaluation is read-only and remote-only: it never switches branches, rebases, fetches or
 * inspects the working tree. Behind-base comes from the REST compare endpoint (GH-04b).
 *
 * Exit codes (check / claim / recheck):
 *   0 — clear to merge (or claim/release succeeded)
 *   1 — branch behind base; rebase once then re-run
 *       (integration head + unknown mergeability: recheck, do not rebase)
 *   2 — wait (another PR holds merge-lease, FIFO yield, or this claim lost a concurrent race)
 *   3 — error / do-not-merge / unconfirmed claim (label mutation without confirmed ownership)
 *   4 — integration head conflicts with its base; resolve on the release, do not rebase
 * --ci-state exit codes: 0 green, 1 red, 2 pending, 3 error.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_BASE_HOT_MINUTES,
  DEFAULT_LEASE_STALE_MINUTES,
  MERGE_LEASE_LABEL,
  canClaimMergeLease,
  evaluateBehindBase,
  evaluateClaimWinner,
  evaluateRemoteGates,
  findCompetingGreenPrs,
  findLeaseHolder,
  isBaseHot,
  isLabelAlreadyAbsent,
  isLeaseStale,
  leaseLabelApiArgs,
  parsePrNumber,
  parsePrUrlRepo,
  prRefCheckoutMismatch,
} from './lib/babysit_merge_preflight_lib.js';
import {
  behindCountFromCompare,
  evaluateMergeRecheck,
  summarizeCiRollup,
} from './lib/babysit_merge_recheck_lib.js';
import {
  fetchOpenPullCandidates,
  fetchOpenPullListing,
  fetchPullSnapshot,
} from './lib/babysit_rest_snapshot_lib.js';
import {
  mapGuardExitToMergeBlock,
  MERGE_DRIVERS,
  driverSkipsDeliveryGuard,
  primaryRefsIssue,
  runPipelineDeliveryGuardSync,
} from './lib/babysit_pipeline_delivery_guard_lib.js';

const require = createRequire(import.meta.url);
const {
  evaluatePrDeliveryTitle,
  formatFailureMessage,
} = require('./lib/pr_delivery_title_rule.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Bounded re-reads after a claim POST before the claim is judged unconfirmed. */
const CONFIRM_ATTEMPTS = Math.max(1, Number(process.env.MERGE_PREFLIGHT_CONFIRM_ATTEMPTS || 3));
const CONFIRM_DELAY_MS = Math.max(0, Number(process.env.MERGE_PREFLIGHT_CONFIRM_DELAY_MS || 2000));
/** Open PRs on one base branch read per decision. Enough for the programme; see the docs for the cap. */
const HOLDER_LIST_LIMIT = 100;
/**
 * Every PR read is REST (`gh api`). `gh pr view|list` and `gh repo view` run on GraphQL, which Claude
 * Code cloud sessions refuse. `{owner}/{repo}` is resolved by gh from this checkout.
 */
const REPO_PATH = '{owner}/{repo}';
// Lease decisions read labels, number and update time only, all of which the PR list carries.
const HOLDER_FIELDS = ['number', 'url', 'headRefName', 'updatedAt', 'title', 'labels'];
// Competing-green checks need mergeable and the rollup, read per PR (rollup only for MERGEABLE PRs).
const COMPETITOR_FIELDS = ['number', 'mergeable', 'statusCheckRollup'];
const CONTEXT_FIELDS = ['number', 'url', 'baseRefName', 'headRefName', 'labels', 'updatedAt', 'mergeable', 'statusCheckRollup', 'body', 'title'];
const RECHECK_FIELDS = ['number', 'baseRefName', 'headRefName', 'state', 'isDraft', 'headRefOid', 'mergeable', 'labels', 'body', 'title'];
const CI_STATE_FIELDS = ['number', 'state', 'headRefOid', 'statusCheckRollup'];

function printUsage() {
  console.log(`Usage: ./scripts/babysit_merge_preflight.sh --pr <url|num> [options]

Options:
  --claim           Add merge-lease label when preflight is clear, then confirm ownership
  --release         Remove merge-lease label after merge
  --force           Override FIFO yield or stale lease on --claim
  --recheck         Merge-time recheck (Actions): PR state, revision, lease ownership, mergeability
  --expect-sha <s>  With --recheck: the head revision the validation ran on
  --ci-state        Required-CI state of the PR head (Actions)
  --driver <skill>  babysit-plus or babysit-uat runs this merge: skip the pipeline delivery guard
  --json            Emit machine-readable JSON
  -h, --help        Show this help

Exit codes: 0 clear, 1 rebase (integration head: recheck, do not rebase), 2 wait, 3 error or unconfirmed claim, 4 integration conflict`);
}

function usageError(msg) {
  console.error(`babysit_merge_preflight: ${msg}`);
  console.error(
    'usage: ./scripts/babysit_merge_preflight.sh --pr <url|num> [--claim|--release|--recheck|--ci-state] [--force] [--json]',
  );
  process.exit(3);
}

/**
 * A GitHub or environment failure. Thrown rather than exiting so the claim path can release its
 * own unconfirmed label first; main() turns it into the exit code (3, visible).
 */
class CliError extends Error {
  constructor(message, exitCode = 3) {
    super(message);
    this.exitCode = exitCode;
  }
}

function ghJson(args) {
  const result = spawnSync('gh', args, { cwd: repoRoot, encoding: 'utf8' });
  if (result.status !== 0) {
    failGh(result);
  }
  const text = (result.stdout || '').trim();
  return text ? JSON.parse(text) : null;
}

function ghResult(args) {
  return spawnSync('gh', args, { cwd: repoRoot, encoding: 'utf8' });
}

function failGh(result) {
  throw new CliError((result.stderr || result.stdout || 'gh failed').trim());
}

/** One REST read through `gh api` (JSON). */
function restApi(apiPath) {
  return ghJson(['api', apiPath]);
}

/**
 * A pull/issue URL for another repository must not become a number on this
 * checkout. `{owner}/{repo}` in the labels API is always the checkout.
 */
function refuseForeignPrUrl(prRef) {
  if (!parsePrUrlRepo(prRef)) {
    return;
  }
  const repo = restApi(`repos/${REPO_PATH}`);
  const mismatch = prRefCheckoutMismatch(prRef, repo && repo.full_name);
  if (mismatch) {
    console.error(`babysit_merge_preflight: ${mismatch}`);
    process.exit(3);
  }
}

/** Issue number for the labels API. A same-repo URL is accepted; a foreign URL is refused first. */
function resolvePrNumber(prRef) {
  const parsed = parsePrNumber(prRef);
  if (parsed) {
    return parsed;
  }
  throw new CliError(`cannot read a PR number from ${prRef}; pass a PR number or a pull request URL`);
}

function addLeaseLabel(prNumber) {
  const result = ghResult(leaseLabelApiArgs(prNumber, 'add'));
  if (result.status !== 0) {
    failGh(result);
  }
}

function removeLeaseLabel(prNumber) {
  const result = ghResult(leaseLabelApiArgs(prNumber, 'remove'));
  if (result.status === 0) {
    return false;
  }
  if (isLabelAlreadyAbsent(result.stderr, result.stdout)) {
    return true;
  }
  failGh(result);
  return false;
}

/** Direct read of this PR's labels. Authoritative for this PR, unlike the base-scoped list. */
function labelOnPrNow(prNumber) {
  const names = ghJson([
    'api',
    `repos/{owner}/{repo}/issues/${prNumber}/labels?per_page=100`,
    '--jq',
    '[.[].name]',
  ]);
  if (!Array.isArray(names)) {
    throw new CliError(`unexpected labels response for PR #${prNumber}`);
  }
  return names.includes(MERGE_LEASE_LABEL);
}

function parseArgs() {
  const opts = {
    pr: null,
    json: false,
    claim: false,
    release: false,
    force: false,
    recheck: false,
    ciState: false,
    expectSha: null,
    driver: null,
  };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--pr':
        opts.pr = argv[++i];
        if (!opts.pr) usageError('--pr requires a value');
        break;
      case '--expect-sha':
        opts.expectSha = argv[++i];
        if (!opts.expectSha) usageError('--expect-sha requires a value');
        break;
      case '--driver':
        opts.driver = argv[++i];
        if (!MERGE_DRIVERS.includes(opts.driver)) usageError(`--driver must be one of: ${MERGE_DRIVERS.join(', ')}`);
        break;
      case '--json':
        opts.json = true;
        break;
      case '--claim':
        opts.claim = true;
        break;
      case '--release':
        opts.release = true;
        break;
      case '--force':
        opts.force = true;
        break;
      case '--recheck':
        opts.recheck = true;
        break;
      case '--ci-state':
        opts.ciState = true;
        break;
      case '-h':
      case '--help':
        printUsage();
        process.exit(0);
      default:
        usageError(`unknown argument: ${arg}`);
    }
  }
  if (!opts.pr) {
    usageError('--pr is required');
  }
  const modes = [opts.claim, opts.release, opts.recheck, opts.ciState].filter(Boolean).length;
  if (modes > 1) {
    usageError('--claim, --release, --recheck and --ci-state are mutually exclusive');
  }
  if (opts.recheck && !opts.expectSha) {
    usageError('--recheck requires --expect-sha');
  }
  return opts;
}

function assertFullPrList(prs, baseBranch) {
  const list = Array.isArray(prs) ? prs : [];
  // A full page means older PRs may sit beyond the window. An incomplete view can hide the
  // lowest-numbered holder or a competitor, so fail closed (exit 3) rather than decide on partial data.
  if (list.length >= HOLDER_LIST_LIMIT) {
    throw new CliError(
      `holder_list_truncated: ${list.length} open PRs on ${baseBranch} reached the ${HOLDER_LIST_LIMIT} limit; holder set is incomplete`,
    );
  }
  return list;
}

/** Lease holders on the base: one list call, so a claim confirmation costs one read per attempt. */
function listOpenPrsOnBase(baseBranch) {
  return assertFullPrList(fetchOpenPullListing({
    api: restApi,
    repoPath: REPO_PATH,
    base: baseBranch,
    limit: HOLDER_LIST_LIMIT,
    fields: HOLDER_FIELDS,
  }), baseBranch);
}

/** Open PRs on the base with mergeable and rollup, for the competing-green check only. */
function listCompetitorsOnBase(baseBranch) {
  return assertFullPrList(fetchOpenPullCandidates({
    api: restApi,
    repoPath: REPO_PATH,
    base: baseBranch,
    limit: HOLDER_LIST_LIMIT,
    fields: COMPETITOR_FIELDS,
  }), baseBranch);
}

function ghText(args) {
  const result = spawnSync('gh', args, { cwd: repoRoot, encoding: 'utf8' });
  if (result.status !== 0) {
    failGh(result);
  }
  const text = (result.stdout || '').trim();
  return text || null;
}

function baseTipPushedAt(baseBranch) {
  return ghText([
    'api',
    `repos/{owner}/{repo}/commits/${baseBranch}`,
    '--jq',
    '.commit.committer.date',
  ]);
}

/**
 * Behind-base from the REST compare endpoint: a remote, read-only comparison. No fetch, no
 * checkout, no working-tree or index access. A failed or malformed response is an error (exit 3).
 */
function behindCountRemote(baseBranch, headBranch) {
  const raw = ghText([
    'api',
    `repos/{owner}/{repo}/compare/${baseBranch}...${headBranch}`,
    '--jq',
    '.behind_by',
  ]);
  try {
    return behindCountFromCompare(raw);
  } catch (error) {
    throw new CliError(error.message);
  }
}

function sleepMs(ms) {
  if (ms > 0) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  }
}

/**
 * Gate evaluation in order: remote gates (no local work), then the base-branch decision.
 * `behindBase` is queried only when every remote gate passes. `force` keeps its existing meaning.
 */
function prDeliveryTitleMergeBlock(pr) {
  const result = evaluatePrDeliveryTitle({
    baseRefName: pr.baseRefName,
    title: pr.title,
    body: pr.body,
    prNumber: pr.number,
    labels: pr.labels,
    authorLogin: pr.authorLogin || '',
  });
  if (result.ok) {
    return null;
  }
  return {
    allowed: false,
    exitCode: 3,
    reason: 'delivery_title_rule',
    action: 'halt',
    message: formatFailureMessage(result),
    delivery_title: result,
  };
}

function pipelineDeliveryMergeBlock(pr, { waitLaunch = true, driver = null } = {}) {
  const titleBlock = prDeliveryTitleMergeBlock(pr);
  if (titleBlock) {
    return titleBlock;
  }
  if (driverSkipsDeliveryGuard(driver)) {
    return null;
  }
  const issueNumber = primaryRefsIssue(pr);
  if (issueNumber == null) {
    // Standalone PRs have no pipeline issue to check.
    return null;
  }
  const run = runPipelineDeliveryGuardSync({
    operation: 'merge',
    issueNumber,
    role: process.env.PIPELINE_DELIVERY_ROLE || 'babysit-worker',
    prNumber: pr.number,
    waitLaunch,
    repoRoot,
  });
  return mapGuardExitToMergeBlock(run.status, run.stdout);
}

function evaluateFor(state, force, driver) {
  const input = {
    prNumber: state.pr.number,
    headRefName: state.pr.headRefName,
    mergeable: state.pr.mergeable,
    leaseHolder: state.leaseHolder,
    competingGreenPrs: state.competingGreenPrs,
    baseHot: state.baseHot,
    hasDoNotMerge: state.hasDoNotMerge,
    force,
    leaseStale: state.leaseStale,
  };
  const remote = evaluateRemoteGates(input);
  if (remote) {
    return { evaluation: remote, behindBase: null };
  }
  const behindBase = behindCountRemote(state.pr.baseRefName, state.pr.headRefName) > 0;
  const behind = evaluateBehindBase({ ...input, behindBase });
  const evaluation = behind || { allowed: true, exitCode: 0, reason: 'clear', action: 'merge' };
  if (evaluation.allowed) {
    const deliveryBlock = pipelineDeliveryMergeBlock(state.pr, { driver });
    if (deliveryBlock) {
      return { evaluation: deliveryBlock, behindBase };
    }
  }
  return {
    evaluation,
    behindBase,
  };
}

function loadContext(prRef, driver) {
  const pr = fetchPullSnapshot({
    api: restApi,
    repoPath: REPO_PATH,
    number: resolvePrNumber(prRef),
    fields: CONTEXT_FIELDS,
  });
  const baseBranch = pr.baseRefName;
  const openPrs = listOpenPrsOnBase(baseBranch);
  const leaseHolder = findLeaseHolder(openPrs);
  const competingGreenPrs = findCompetingGreenPrs(listCompetitorsOnBase(baseBranch), {
    prNumber: pr.number,
  });
  const hotMinutes = Number(
    process.env.MERGE_PREFLIGHT_BASE_HOT_MINUTES || DEFAULT_BASE_HOT_MINUTES,
  );
  const staleMinutes = Number(
    process.env.MERGE_PREFLIGHT_LEASE_STALE_MINUTES || DEFAULT_LEASE_STALE_MINUTES,
  );
  const nowMs = Date.now();
  const baseHot = isBaseHot(baseTipPushedAt(baseBranch), nowMs, hotMinutes);
  const hasDoNotMerge = (pr.labels || []).some(
    (label) => label.name === 'do-not-merge',
  );
  const leaseStale =
    leaseHolder &&
    leaseHolder.number !== pr.number &&
    isLeaseStale(leaseHolder.updatedAt, nowMs, staleMinutes);

  const state = {
    pr,
    baseBranch,
    openPrs,
    leaseHolder,
    competingGreenPrs,
    baseHot,
    hasDoNotMerge,
    hotMinutes,
    staleMinutes,
    leaseStale,
    leaseOnPr: (pr.labels || []).some((label) => label.name === MERGE_LEASE_LABEL),
  };
  const { evaluation, behindBase } = evaluateFor(state, false, driver);
  return { ...state, evaluation, behindBase };
}

/**
 * Confirm that this PR holds the lease. A successful POST is not proof: the direct label
 * read and the base-scoped holder list must both show this PR as the lowest holder. An
 * unconfirmed result is retried a bounded number of times before the caller gives up.
 */
function confirmClaim(prNumber, baseBranch) {
  let decision = null;
  for (let attempt = 1; attempt <= CONFIRM_ATTEMPTS; attempt++) {
    const ownLabelPresent = labelOnPrNow(prNumber);
    const holders = listOpenPrsOnBase(baseBranch);
    decision = evaluateClaimWinner(prNumber, holders, { ownLabelPresent });
    decision.confirm_attempts = attempt;
    if (decision.reason !== 'claim_unconfirmed') {
      return decision;
    }
    if (attempt < CONFIRM_ATTEMPTS) {
      sleepMs(CONFIRM_DELAY_MS);
    }
  }
  return decision;
}

function printResult(payload, opts) {
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const { evaluation } = payload;
  if (evaluation.allowed) {
    console.log(`babysit_merge_preflight: clear (PR #${payload.pr.number})`);
    return;
  }
  console.log(
    `babysit_merge_preflight: ${evaluation.reason} — ${evaluation.action}`,
  );
  if (evaluation.lease_holder) {
    console.log(
      `  lease holder: PR #${evaluation.lease_holder.number} ${evaluation.lease_holder.url || ''}`,
    );
  }
  if (evaluation.lease_stale) {
    console.log(
      '  lease holder idle past the stale threshold; takeover needs an explicit --claim --force decision',
    );
  }
  if (evaluation.yield_to) {
    console.log(
      `  yield to: PR #${evaluation.yield_to.number} ${evaluation.yield_to.url || ''}`,
    );
  }
}

function runRelease(opts) {
  const prNumber = resolvePrNumber(opts.pr);
  const alreadyAbsent = removeLeaseLabel(prNumber);
  const payload = {
    command: 'release',
    pr: prNumber,
    released: true,
    already_absent: alreadyAbsent,
    label: MERGE_LEASE_LABEL,
    outcome: 'lease_released',
  };
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(`babysit_merge_preflight: released merge-lease on PR ${opts.pr}`);
  }
  process.exit(0);
}

/** Remove this run's own unconfirmed label. A failure here is reported, never silently ignored. */
function bestEffortRemoveLease(prNumber) {
  try {
    removeLeaseLabel(prNumber);
  } catch (error) {
    console.error(
      `babysit_merge_preflight: could not remove the unconfirmed merge-lease from PR #${prNumber}; check the label (${error.message})`,
    );
  }
}

function runClaim(opts) {
  const ctx = loadContext(opts.pr, opts.driver);
  let { evaluation } = ctx;
  if (opts.force && !evaluation.allowed) {
    const forced = evaluateFor(ctx, true, opts.driver);
    evaluation = forced.evaluation;
  }

  if (!evaluation.allowed && !canClaimMergeLease(evaluation)) {
    const payload = {
      command: 'claim',
      pr: ctx.pr.number,
      base: ctx.baseBranch,
      claimed: false,
      owned: false,
      ...evaluation,
    };
    if (!opts.json) printResult({ ...ctx, evaluation }, opts);
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
    }
    process.exit(evaluation.exitCode);
  }

  const prNumber = ctx.pr.number;
  // A label already on this PR belongs to whoever put it there (another run or operator on the
  // same PR). This run must not claim it as its own, and must never remove it.
  const owned = !ctx.leaseOnPr;
  let claim;
  try {
    if (owned) {
      addLeaseLabel(prNumber);
    }
    claim = confirmClaim(prNumber, ctx.baseBranch);
  } catch (error) {
    // Unknown or unconfirmed state after this run's own POST: remove the label so it cannot block other PRs.
    if (owned) {
      bestEffortRemoveLease(prNumber);
    }
    throw error;
  }

  if (!claim.won) {
    let releasedOwnLabel = false;
    if (owned) {
      removeLeaseLabel(prNumber);
      releasedOwnLabel = true;
    }
    const holderStale =
      claim.holder &&
      isLeaseStale(claim.holder.updatedAt, Date.now(), ctx.staleMinutes);
    const lost = {
      allowed: false,
      exitCode: claim.exitCode ?? 3,
      reason: claim.reason,
      action: claim.action ?? 'wait',
      lease_holder: claim.holder
        ? { number: claim.holder.number, url: claim.holder.url }
        : undefined,
      // Diagnostic only: a lower-numbered stale holder still wins the tie-break. Release it deliberately.
      stale_holder: holderStale ? { number: claim.holder.number } : undefined,
    };
    const payload = {
      command: 'claim',
      pr: prNumber,
      base: ctx.baseBranch,
      claimed: false,
      owned: false,
      released_own_label: releasedOwnLabel,
      label: MERGE_LEASE_LABEL,
      confirm_attempts: claim.confirm_attempts,
      concurrent_holder_count: claim.concurrent_holder_count,
      ...lost,
    };
    if (!opts.json) printResult({ ...ctx, evaluation: lost }, opts);
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(
        `babysit_merge_preflight: ${lost.reason}${releasedOwnLabel ? ` — released own merge-lease on PR #${prNumber}` : ''}`,
      );
    }
    process.exit(lost.exitCode);
  }

  const claimedLease = !evaluation.allowed;
  const payload = {
    command: 'claim',
    pr: prNumber,
    base: ctx.baseBranch,
    claimed: true,
    owned,
    label: MERGE_LEASE_LABEL,
    claim_result: claim.reason,
    confirm_attempts: claim.confirm_attempts,
    concurrent_holder_count: claim.concurrent_holder_count,
    evaluation,
  };
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(
      `babysit_merge_preflight: ${owned ? 'claimed' : 'confirmed existing'} merge-lease on PR #${prNumber}`,
    );
  }
  process.exit(claimedLease ? evaluation.exitCode : 0);
}

/** Merge-time recheck (Actions). Read-only; the caller decides what to do with a non-zero exit. */
function runRecheck(opts) {
  const prNumber = resolvePrNumber(opts.pr);
  const pr = fetchPullSnapshot({
    api: restApi,
    repoPath: REPO_PATH,
    number: prNumber,
    fields: RECHECK_FIELDS,
  });
  const deliveryBlock = pipelineDeliveryMergeBlock(pr, { waitLaunch: false, driver: opts.driver });
  if (deliveryBlock) {
    const payload = {
      command: 'recheck',
      pr: pr.number,
      issue: primaryRefsIssue(pr),
      delivery_guard: deliveryBlock,
    };
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(
        `babysit_merge_preflight: recheck blocked ${deliveryBlock.reason}${deliveryBlock.detail ? `: ${deliveryBlock.detail}` : ''} (PR #${pr.number})`,
      );
    }
    process.exit(deliveryBlock.exitCode);
  }
  const holders = listOpenPrsOnBase(pr.baseRefName);
  const decision = evaluateMergeRecheck({
    prNumber: pr.number,
    expectedSha: opts.expectSha,
    pr,
    holders,
    hasDoNotMerge: (pr.labels || []).some((label) => label.name === 'do-not-merge'),
  });
  const payload = {
    command: 'recheck',
    pr: pr.number,
    base: pr.baseRefName,
    expected_sha: opts.expectSha,
    head_sha: pr.headRefOid || null,
    ...decision,
  };
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(
      `babysit_merge_preflight: recheck ${decision.allowed ? 'clear' : decision.reason} (PR #${pr.number})`,
    );
  }
  process.exit(decision.exitCode);
}

/** Required-CI state of the PR head (Actions). Exit: 0 green, 1 red, 2 pending, 3 error. */
function runCiState(opts) {
  const prNumber = resolvePrNumber(opts.pr);
  const pr = fetchPullSnapshot({
    api: restApi,
    repoPath: REPO_PATH,
    number: prNumber,
    fields: CI_STATE_FIELDS,
  });
  const ci = summarizeCiRollup(pr.statusCheckRollup);
  const exitCode = { green: 0, red: 1, pending: 2 }[ci.state];
  const payload = {
    command: 'ci_state',
    pr: pr.number,
    state: pr.state,
    head_sha: pr.headRefOid || null,
    ci: ci.state,
    failing: ci.failing,
    missingRequired: ci.missingRequired || [],
    exitCode,
  };
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(`babysit_merge_preflight: CI ${ci.state} on ${pr.headRefOid || 'unknown'} (PR #${pr.number})`);
  }
  process.exit(exitCode);
}

function runCheck(opts) {
  const ctx = loadContext(opts.pr, opts.driver);
  const { evaluation } = ctx;
  const payload = {
    command: 'check',
    pr: ctx.pr.number,
    base: ctx.baseBranch,
    base_hot: ctx.baseHot,
    behind_base: ctx.behindBase,
    competing_green_count: ctx.competingGreenPrs.length,
    lease_holder: ctx.leaseHolder
      ? { number: ctx.leaseHolder.number, url: ctx.leaseHolder.url }
      : null,
    ...evaluation,
  };

  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    printResult(ctx, opts);
  }
  process.exit(evaluation.exitCode);
}

function main() {
  const opts = parseArgs();
  refuseForeignPrUrl(opts.pr);

  if (opts.release) {
    runRelease(opts);
  }
  if (opts.recheck) {
    runRecheck(opts);
  }
  if (opts.ciState) {
    runCiState(opts);
  }
  if (opts.claim) {
    runClaim(opts);
  }
  runCheck(opts);
}

try {
  main();
} catch (error) {
  if (error instanceof CliError) {
    console.error(`babysit_merge_preflight: ${error.message}`);
    process.exit(error.exitCode);
  }
  throw error;
}

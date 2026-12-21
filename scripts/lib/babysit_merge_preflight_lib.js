/**
 * Pure merge-coordination logic for babysit_merge_preflight.
 * @module scripts/lib/babysit_merge_preflight_lib
 */

/** @type {string} */
const MERGE_LEASE_LABEL = 'merge-lease';

/** @type {number} */
const DEFAULT_BASE_HOT_MINUTES = 10;

/** @type {number} */
const DEFAULT_LEASE_STALE_MINUTES = 45;

/**
 * @param {string|null|undefined} iso
 * @param {number} nowMs
 * @param {number} [hotMinutes]
 */
function isBaseHot(iso, nowMs, hotMinutes = DEFAULT_BASE_HOT_MINUTES) {
  if (!iso) {
    return false;
  }
  const pushedMs = Date.parse(iso);
  if (Number.isNaN(pushedMs)) {
    return false;
  }
  return nowMs - pushedMs < hotMinutes * 60 * 1000;
}

const GREEN_CHECK_OUTCOMES = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);
const IN_PROGRESS_CHECK_STATUS = new Set([
  'PENDING',
  'QUEUED',
  'IN_PROGRESS',
  'WAITING',
  'REQUESTED',
]);

/**
 * Single rollup item from native `gh` (conclusion + status) or GraphQL/shim (`state`).
 * @param {{ state?: string, status?: string, conclusion?: string|null }} check
 */
function isCheckRollupItemGreen(check) {
  const status = String(check.status || '').toUpperCase();
  const state = String(check.state || '').toUpperCase();
  const conclusion = String(check.conclusion || '').toUpperCase();

  if (IN_PROGRESS_CHECK_STATUS.has(status) || IN_PROGRESS_CHECK_STATUS.has(state)) {
    return false;
  }
  if (status === 'COMPLETED' || status === '') {
    const outcome = state || conclusion;
    if (!outcome || outcome === 'NONE') {
      return false;
    }
    return GREEN_CHECK_OUTCOMES.has(outcome);
  }
  return false;
}

/**
 * @param {{ state?: string, status?: string, conclusion?: string|null }[]|null|undefined} statusCheckRollup
 */
function isPrCiGreen(statusCheckRollup) {
  if (!Array.isArray(statusCheckRollup) || statusCheckRollup.length === 0) {
    return false;
  }
  return statusCheckRollup.every((check) => isCheckRollupItemGreen(check));
}

/** Matches GitHub ruleset required contexts for `main` (non-blocking workflow checks excluded). */
const RULESET_REQUIRED_CHECK_PATTERNS = [
  /^(?:ci-gate \/ )?CI passed$/,
  /^execute-plan-scope$/,
  /^Analyze JavaScript$/,
];

function commitStatusToRollupItem(status) {
  const state = String(status?.state || '').toLowerCase();
  let conclusion = 'FAILURE';
  if (state === 'success' || state === 'neutral') conclusion = 'SUCCESS';
  if (state === 'pending') conclusion = 'NONE';
  return {
    name: status.context,
    status: state === 'pending' ? 'IN_PROGRESS' : 'COMPLETED',
    conclusion,
  };
}

/** GraphQL rollup omits commit statuses (for example `execute-plan-scope`); merge before gate checks. */
function mergeCommitStatusesIntoRollup(statusCheckRollup, commitStatuses) {
  const merged = [...(statusCheckRollup || [])].filter((c) => c && c.name);
  const names = new Set(merged.map((c) => c.name));
  for (const status of commitStatuses || []) {
    if (!status?.context || names.has(status.context)) continue;
    merged.push(commitStatusToRollupItem(status));
    names.add(status.context);
  }
  return merged;
}

function isRulesetMergeCiGreen(statusCheckRollup) {
  if (!Array.isArray(statusCheckRollup) || statusCheckRollup.length === 0) {
    return false;
  }
  for (const pattern of RULESET_REQUIRED_CHECK_PATTERNS) {
    const match = statusCheckRollup.find((check) => pattern.test(check.name || ''));
    if (!match || !isCheckRollupItemGreen(match)) {
      return false;
    }
  }
  return true;
}

function isSecondaryReviewHeadReady(pr, headSha) {
  const checks = pr?.statusCheckRollup;
  return typeof headSha === 'string' && headSha.length > 0
    && pr?.headRefOid === headSha
    && isRulesetMergeCiGreen(checks);
}

/**
 * @param {object[]} openPrs
 * @param {string} [leaseLabel]
 */
function findLeaseHolder(openPrs, leaseLabel = MERGE_LEASE_LABEL) {
  const holders = findAllLeaseHolders(openPrs, leaseLabel);
  return holders[0] || null;
}

/**
 * @param {object[]} openPrs
 * @param {string} [leaseLabel]
 */
function findAllLeaseHolders(openPrs, leaseLabel = MERGE_LEASE_LABEL) {
  if (!Array.isArray(openPrs)) {
    return [];
  }
  return openPrs
    .filter((pr) =>
      (pr.labels || []).some((label) => label.name === leaseLabel),
    )
    .sort((a, b) => a.number - b.number);
}

/**
 * Decide the outcome of a claim after the label POST and the bounded re-list.
 *
 * A label mutation alone never confirms ownership. Ownership needs both a direct
 * read of this PR's labels (`ownLabelPresent`) and this PR in the base-scoped holder
 * list. When either is missing the claim is unconfirmed (exit 3, retry, then halt):
 * an empty or incomplete list is not evidence that the PR won.
 *
 * Contention is different: this PR is confirmed present and a lower-numbered PR also
 * holds the label, so the claim is lost (exit 2, wait). The lowest number keeps the lease.
 *
 * @param {number} prNumber
 * @param {object[]} holders open PRs on the base branch (only PRs carrying the label count)
 * @param {{ ownLabelPresent?: boolean }} [opts] direct label read for this PR. Defaults to
 *   membership in `holders`, which is the only evidence when the caller has no direct read.
 */
function evaluateClaimWinner(prNumber, holders, opts = {}) {
  const sorted = findAllLeaseHolders(holders);
  const ours = sorted.find((pr) => pr.number === prNumber);
  const ownLabelPresent =
    typeof opts.ownLabelPresent === 'boolean' ? opts.ownLabelPresent : Boolean(ours);
  if (!ownLabelPresent || !ours) {
    return {
      won: false,
      exitCode: 3,
      reason: 'claim_unconfirmed',
      action: 'retry_claim',
      concurrent_holder_count: sorted.length,
    };
  }
  if (sorted[0].number === prNumber) {
    return {
      won: true,
      reason:
        sorted.length > 1 ? 'won_concurrent_claim' : 'sole_lease_holder',
      concurrent_holder_count: sorted.length,
    };
  }
  return {
    won: false,
    exitCode: 2,
    reason: 'concurrent_claim_lost',
    action: 'wait',
    holder: sorted[0],
    concurrent_holder_count: sorted.length,
  };
}

/**
 * @param {object[]} openPrs
 * @param {{ prNumber: number }} options
 */
function findCompetingGreenPrs(openPrs, { prNumber }) {
  if (!Array.isArray(openPrs)) {
    return [];
  }
  return openPrs.filter(
    (pr) =>
      pr.number !== prNumber &&
      pr.mergeable === 'MERGEABLE' &&
      isPrCiGreen(pr.statusCheckRollup),
  );
}

/**
 * @param {Date|string|number|null|undefined} isoOrMs
 * @param {number} nowMs
 * @param {number} [staleMinutes]
 */
function isLeaseStale(isoOrMs, nowMs, staleMinutes = DEFAULT_LEASE_STALE_MINUTES) {
  if (!isoOrMs) {
    return true;
  }
  const ms =
    typeof isoOrMs === 'number'
      ? isoOrMs
      : isoOrMs instanceof Date
        ? isoOrMs.getTime()
        : Date.parse(String(isoOrMs));
  if (Number.isNaN(ms)) {
    return true;
  }
  return nowMs - ms >= staleMinutes * 60 * 1000;
}

/** `cursor/*-integration-*` — protected, non-fast-forward, not rebased onto main. */
function isIntegrationHead(headRefName) {
  return typeof headRefName === 'string' && /^cursor\/.+-integration-/.test(headRefName);
}

/**
 * Remote coordination gates, evaluated before any question about the local checkout.
 * Returns the blocking decision, or null when every remote gate passes. These decisions
 * need GitHub facts only: a PR waiting on the lease or FIFO must not sync, rebase or
 * inspect a working tree (GH-04b).
 *
 * @param {{
 *   prNumber: number,
 *   headRefName?: string,
 *   mergeable?: string,
 *   leaseHolder?: object|null,
 *   competingGreenPrs?: object[],
 *   baseHot?: boolean,
 *   hasDoNotMerge?: boolean,
 *   force?: boolean,
 *   leaseStale?: boolean,
 * }} input
 */
function evaluateRemoteGates(input) {
  const {
    prNumber,
    headRefName = '',
    mergeable = '',
    leaseHolder = null,
    competingGreenPrs = [],
    baseHot = false,
    hasDoNotMerge = false,
    force = false,
    leaseStale = false,
  } = input;
  const integrationHead = isIntegrationHead(headRefName);

  if (hasDoNotMerge) {
    return {
      allowed: false,
      exitCode: 3,
      reason: 'do_not_merge',
      action: 'halt',
    };
  }

  // A clean integration → main release merges while behind. Catching the
  // integration branch up to main races every other open programme.
  if (integrationHead && mergeable === 'CONFLICTING') {
    return {
      allowed: false,
      exitCode: 4,
      reason: 'integration_conflict',
      action: 'resolve_on_release',
    };
  }

  if (
    leaseHolder &&
    leaseHolder.number !== prNumber &&
    !(force && leaseStale)
  ) {
    return {
      allowed: false,
      exitCode: 2,
      reason: 'merge_lease_held',
      action: 'wait',
      lease_holder: {
        number: leaseHolder.number,
        url: leaseHolder.url,
        updatedAt: leaseHolder.updatedAt,
      },
      // Diagnostic only: a stale holder is taken over by an explicit `--force`, never automatically.
      lease_stale: Boolean(leaseStale),
    };
  }

  const lowerCompetitors = competingGreenPrs
    .filter((pr) => pr.number < prNumber)
    .sort((a, b) => a.number - b.number);

  if (!force && baseHot && lowerCompetitors.length > 0) {
    const yieldTo = lowerCompetitors[0];
    return {
      allowed: false,
      exitCode: 2,
      reason: 'fifo_yield',
      action: 'wait',
      yield_to: {
        number: yieldTo.number,
        url: yieldTo.url,
      },
    };
  }

  return null;
}

/**
 * Base-branch decision, evaluated only after the remote gates pass. `behindBase` comes
 * from a read-only remote comparison (see behindCountFromCompare), never from a checkout.
 * @param {{ behindBase?: boolean, headRefName?: string, mergeable?: string }} input
 */
function evaluateBehindBase(input) {
  const { behindBase = false, headRefName = '', mergeable = '' } = input;
  const integrationHead = isIntegrationHead(headRefName);
  if (behindBase && !(integrationHead && mergeable === 'MERGEABLE')) {
    if (integrationHead) {
      return {
        allowed: false,
        exitCode: 1,
        reason: 'integration_mergeability_unknown',
        action: 'recheck_mergeable',
      };
    }
    return {
      allowed: false,
      exitCode: 1,
      reason: 'behind_base',
      action: 'rebase',
    };
  }
  return null;
}

/**
 * Full preflight: remote gates first, then the base-branch decision. Callers that can
 * defer the behind-base question should call evaluateRemoteGates first.
 * @param {Parameters<typeof evaluateRemoteGates>[0] & { behindBase?: boolean }} input
 */
function evaluateMergePreflight(input) {
  const remote = evaluateRemoteGates(input);
  if (remote) {
    return remote;
  }
  const behind = evaluateBehindBase(input);
  if (behind) {
    return behind;
  }
  return {
    allowed: true,
    exitCode: 0,
    reason: 'clear',
    action: 'merge',
  };
}

/**
 * Whether `--claim` may add `merge-lease` even when `allowed` is false (hold through rebase + CI).
 * @param {{ allowed?: boolean, reason?: string, exitCode?: number }} evaluation
 */
function canClaimMergeLease(evaluation) {
  if (!evaluation || evaluation.allowed) {
    return true;
  }
  return (
    evaluation.reason === 'behind_base' ||
    evaluation.reason === 'integration_mergeability_unknown'
  );
}

/**
 * Numeric PR from a number or a GitHub pull/issue URL. Null when the caller
 * must resolve the ref (for example a head branch name) another way.
 * @param {string|number|null|undefined} ref
 * @returns {string|null}
 */
function parsePrNumber(ref) {
  const text = String(ref ?? '').trim();
  if (/^\d+$/.test(text)) {
    return text;
  }
  const match = text.match(/\/(?:pull|issues)\/(\d+)(?:[/?#]|$)/i);
  return match ? match[1] : null;
}

/**
 * Owner/repo/number embedded in a pull or issue URL. The scheme is optional:
 * `github.com/o/r/pull/1` must parse like `https://github.com/o/r/pull/1`, or
 * a foreign ref without a scheme would reach the label API as a bare number.
 * Null for a bare number or a branch name, which stay scoped to this checkout.
 * @param {string|number|null|undefined} ref
 * @returns {{ owner: string, repo: string, number: string }|null}
 */
function parsePrUrlRepo(ref) {
  const text = String(ref ?? '').trim();
  const match = text.match(
    /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/\s]+\/)?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/(?:pull|issues)\/(\d+)(?:[/?#]|$)/i,
  );
  if (!match) {
    return null;
  }
  return { owner: match[1], repo: match[2], number: match[3] };
}

/**
 * Error text when a PR URL names a different repository than this checkout.
 * The label API path uses the checkout's `{owner}/{repo}`, so a foreign URL
 * must not be reduced to a number and applied here. Null when the ref is in
 * this checkout or does not name a repository.
 * @param {string|number|null|undefined} ref
 * @param {string|null|undefined} checkoutSlug
 * @returns {string|null}
 */
function prRefCheckoutMismatch(ref, checkoutSlug) {
  const embedded = parsePrUrlRepo(ref);
  if (!embedded) {
    return null;
  }
  const urlSlug = `${embedded.owner}/${embedded.repo}`;
  const checkout = String(checkoutSlug || '').trim();
  if (checkout && urlSlug.toLowerCase() === checkout.toLowerCase()) {
    return null;
  }
  return `PR URL targets ${urlSlug}#${embedded.number}; this checkout is ${checkout || '(unknown)'}`;
}

/**
 * `gh` argv that adds or removes `merge-lease` through the REST issue-labels
 * API. `gh pr edit --add-label` fetches org team login/name/slug and Projects
 * fields first; a `repo`-only token fails that GraphQL call, and the script
 * would exit 3 (halt) on a clear preflight.
 * @param {string|number} prNumber
 * @param {'add'|'remove'} action
 * @returns {string[]}
 */
function leaseLabelApiArgs(prNumber, action) {
  const number = String(prNumber);
  if (!/^\d+$/.test(number)) {
    throw new Error(`lease label requires a numeric PR, got ${number}`);
  }
  if (action === 'add') {
    return [
      'api',
      '--method',
      'POST',
      `repos/{owner}/{repo}/issues/${number}/labels`,
      '-f',
      `labels[]=${MERGE_LEASE_LABEL}`,
    ];
  }
  if (action === 'remove') {
    return [
      'api',
      '--method',
      'DELETE',
      `repos/{owner}/{repo}/issues/${number}/labels/${encodeURIComponent(MERGE_LEASE_LABEL)}`,
    ];
  }
  throw new Error(`unknown lease label action: ${action}`);
}

/**
 * DELETE of a label that is not on the issue. A missing issue is a different
 * 404 and must still fail the release.
 * @param {string|null|undefined} stderr
 * @param {string|null|undefined} stdout
 */
function isLabelAlreadyAbsent(stderr, stdout) {
  return /Label does not exist/i.test(`${stderr || ''}\n${stdout || ''}`);
}

module.exports = {
  DEFAULT_BASE_HOT_MINUTES,
  DEFAULT_LEASE_STALE_MINUTES,
  MERGE_LEASE_LABEL,
  evaluateMergePreflight,
  evaluateRemoteGates,
  evaluateBehindBase,
  isIntegrationHead,
  findAllLeaseHolders,
  findCompetingGreenPrs,
  findLeaseHolder,
  evaluateClaimWinner,
  isBaseHot,
  isLeaseStale,
  isPrCiGreen,
  isRulesetMergeCiGreen,
  mergeCommitStatusesIntoRollup,
  isSecondaryReviewHeadReady,
  isCheckRollupItemGreen,
  canClaimMergeLease,
  parsePrNumber,
  parsePrUrlRepo,
  prRefCheckoutMismatch,
  leaseLabelApiArgs,
  isLabelAlreadyAbsent,
};

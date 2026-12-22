/**
 * Merge-time decisions for the GH-04b coordinated merge: compare parsing, required-CI state and the
 * final recheck. Pure functions; the entry point (babysit_merge_preflight.mjs) and tests call them.
 * @module scripts/lib/babysit_merge_recheck_lib
 */
const {
  MERGE_LEASE_LABEL,
  findAllLeaseHolders,
  isPrCiGreen,
} = require('./babysit_merge_preflight_lib.js');
const { rollupIgnoringSupersededCancelled } = require('./babysit_merge_rollup_lib.js');
const {
  findUmbrellaCiCheck,
  isUmbrellaCiGreen,
  isUmbrellaCiInProgress,
} = require('./babysit_merge_ruleset_ci_lib.js');

/**
 * Behind count from the REST compare endpoint (`compare/{base}...{head}`), where
 * `behind_by` counts base commits missing from the head. A missing or malformed count is
 * an error, never "not behind".
 * @param {unknown} response parsed JSON, or the bare `behind_by` value
 * @returns {number}
 */
function behindCountFromCompare(response) {
  const raw =
    response !== null && typeof response === 'object' ? response.behind_by : response;
  const count = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`compare response has no usable behind_by: ${JSON.stringify(response)}`);
  }
  return count;
}

const CI_RED_OUTCOMES = new Set([
  'FAILURE',
  'ERROR',
  'CANCELLED',
  'TIMED_OUT',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
  'STALE',
]);

/**
 * Required-CI state for a head revision. Red when any completed check failed; pending
 * when any check is incomplete or the rollup is empty (checks not registered yet after a
 * push); green only when every check passed or was skipped.
 * @param {object[]|null|undefined} statusCheckRollup
 * @returns {{ state: 'green'|'red'|'pending', failing: string[], missingRequired?: string[] }}
 */
function summarizeCiRollup(statusCheckRollup) {
  const rollup = rollupIgnoringSupersededCancelled(statusCheckRollup);
  if (rollup.length === 0) {
    return { state: 'pending', failing: [], missingRequired: ['ci-gate / CI passed'] };
  }
  const failing = rollup
    .filter((check) => {
      const outcome = String(check.state || check.conclusion || '').toUpperCase();
      return CI_RED_OUTCOMES.has(outcome);
    })
    .map((check) => check.name || check.context || check.workflowName || 'unnamed-check');
  if (failing.length > 0) {
    return { state: 'red', failing };
  }
  if (!isUmbrellaCiGreen(rollup)) {
    const umbrella = findUmbrellaCiCheck(rollup);
    if (!umbrella) {
      return {
        state: 'pending',
        failing: [],
        missingRequired: ['ci-gate / CI passed'],
      };
    }
    if (isUmbrellaCiInProgress(umbrella)) {
      return { state: 'pending', failing: [] };
    }
    return {
      state: 'red',
      failing: [umbrella.name || umbrella.context || 'ci-gate / CI passed'],
    };
  }
  if (isPrCiGreen(rollup)) {
    return { state: 'green', failing: [] };
  }
  return { state: 'pending', failing: [] };
}

/**
 * Merge-time recheck, run immediately before the synchronous merge. Each check is
 * independent and ordered by severity. The merge proceeds only when every check passes.
 * @param {{
 *   prNumber: number,
 *   expectedSha: string,
 *   pr: { state?: string, isDraft?: boolean, headRefOid?: string, mergeable?: string, labels?: object[] },
 *   holders: object[],
 *   hasDoNotMerge?: boolean,
 * }} input
 */
/**
 * Cooperative delivery Stage guard immediately before SHA-pinned merge.
 * @param {{ pr: { body?: string, title?: string }, issues: number[], evaluateForIssue: (n: number) => { allowed: boolean, reason?: string, row?: string } }} input
 */
function evaluateDeliveryMergeGuard(input) {
  const issues =
    input.issues?.length > 0
      ? input.issues
      : require('./pipeline_delivery_pr_linkage').deliveryLinkedIssueNumbers(input.pr);
  for (const issueNumber of issues) {
    const decision = input.evaluateForIssue(issueNumber);
    if (!decision.allowed) {
      return {
        allowed: false,
        exitCode: 2,
        reason: decision.reason || 'delivery_ineligible',
        action: 'wait',
        issue: issueNumber,
        row: decision.row,
      };
    }
  }
  return { allowed: true, exitCode: 0, reason: 'delivery_clear', action: 'merge' };
}

function evaluateMergeRecheck(input) {
  const { prNumber, expectedSha, pr, holders, hasDoNotMerge = false } = input;
  if (String(pr.state || '').toUpperCase() !== 'OPEN') {
    return { allowed: false, exitCode: 3, reason: 'obsolete_pr', action: 'stop' };
  }
  if (hasDoNotMerge) {
    return { allowed: false, exitCode: 3, reason: 'do_not_merge', action: 'halt' };
  }
  if (pr.isDraft) {
    return { allowed: false, exitCode: 1, reason: 'draft', action: 'mark_ready' };
  }
  if (!expectedSha || pr.headRefOid !== expectedSha) {
    return {
      allowed: false,
      exitCode: 1,
      reason: 'superseded_revision',
      action: 'remediate_new_revision',
      head_sha: pr.headRefOid || null,
    };
  }
  const sorted = findAllLeaseHolders(holders);
  const lowest = sorted[0];
  const holdsLease = (pr.labels || []).some((label) => label.name === MERGE_LEASE_LABEL);
  if (!holdsLease || !lowest || lowest.number !== prNumber) {
    return {
      allowed: false,
      exitCode: 2,
      reason: 'merge_lease_held',
      action: 'wait',
      holder: lowest ? { number: lowest.number, url: lowest.url } : null,
    };
  }
  if (pr.mergeable !== 'MERGEABLE') {
    return {
      allowed: false,
      exitCode: 1,
      reason: 'not_mergeable',
      action: 'recheck_mergeable',
      mergeable: pr.mergeable || 'UNKNOWN',
    };
  }
  return { allowed: true, exitCode: 0, reason: 'clear', action: 'merge' };
}


module.exports = {
  behindCountFromCompare,
  summarizeCiRollup,
  evaluateMergeRecheck,
  evaluateDeliveryMergeGuard,
};

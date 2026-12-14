'use strict';

/**
 * PR lifecycle eligibility for CI and PR-scoped automation dispatches (GH-03).
 * Pure classification + small GitHub fetch helpers — no workflow side effects here.
 */

const OUTCOMES = Object.freeze({
  PROCEED: 'proceed',
  SKIP_CLOSED: 'skip_closed',
  SKIP_MERGED: 'skip_merged',
  SKIP_SUPERSEDED: 'skip_superseded',
  API_ERROR: 'api_error',
});

const LIFECYCLE_SKIPS = new Set([
  OUTCOMES.SKIP_CLOSED,
  OUTCOMES.SKIP_MERGED,
  OUTCOMES.SKIP_SUPERSEDED,
]);

/**
 * @param {object|null|undefined} pull — GitHub pull object (REST)
 * @param {{ eventHeadSha?: string, eventNumber?: number }} [opts]
 */
function classifyPullRequest(pull, opts = {}) {
  const eventHeadSha = opts.eventHeadSha ? String(opts.eventHeadSha) : '';
  const eventNumber = opts.eventNumber;

  if (!pull) {
    return {
      outcome: OUTCOMES.API_ERROR,
      reason: 'pr_not_found',
      prNumber: eventNumber ?? null,
      headSha: eventHeadSha || null,
    };
  }

  const prNumber = pull.number;
  const headSha = pull.head && pull.head.sha ? String(pull.head.sha) : null;

  if (pull.merged_at) {
    return {
      outcome: OUTCOMES.SKIP_MERGED,
      reason: 'pr_merged',
      prNumber,
      headSha,
      mergedAt: pull.merged_at,
    };
  }
  if (pull.state !== 'open') {
    return {
      outcome: OUTCOMES.SKIP_CLOSED,
      reason: 'pr_closed',
      prNumber,
      headSha,
    };
  }
  if (
    eventHeadSha &&
    headSha &&
    eventHeadSha !== headSha &&
    !opts.ignoreSupersededHead
  ) {
    return {
      outcome: OUTCOMES.SKIP_SUPERSEDED,
      reason: 'head_sha_superseded',
      prNumber,
      headSha,
      eventHeadSha,
    };
  }
  return {
    outcome: OUTCOMES.PROCEED,
    reason: 'pr_open',
    prNumber,
    headSha,
  };
}

function isLifecycleSkip(outcome) {
  return LIFECYCLE_SKIPS.has(outcome);
}

function isActionableError(outcome) {
  return outcome === OUTCOMES.API_ERROR;
}

/** Whether automation should treat CI failure / redispatch as requiring remediation. */
function shouldAmplifyCiFailure(classification) {
  return classification && classification.outcome === OUTCOMES.PROCEED;
}

/**
 * Extract pull_request fields from a GitHub Actions `pull_request` workflow payload.
 * @param {object} payload — parsed GITHUB_EVENT_PATH JSON
 */
function pullRequestEventContext(payload) {
  const pr = payload && payload.pull_request;
  if (!pr) return null;
  return {
    number: pr.number,
    eventHeadSha: pr.head && pr.head.sha,
    baseRef: pr.base && pr.base.ref,
    headRef: pr.head && pr.head.ref,
  };
}

/**
 * When a workflow_run of CI failed, ignore driver amplification if every linked PR is not open.
 * @param {object} workflowRun
 * @param {Array<{ outcome: string }>} classifications — one per linked PR (same order as pull_requests)
 */
const ALLOWED_LIFECYCLE_OUTCOMES = LIFECYCLE_SKIPS;

function hasClassificationApiError(classifications) {
  return (classifications || []).some((c) => c && c.outcome === OUTCOMES.API_ERROR);
}

function shouldIgnoreCiWorkflowRunFailure(workflowRun, classifications) {
  const run = workflowRun || {};
  if (run.name !== 'CI' || run.conclusion === 'success' || run.conclusion === 'cancelled') {
    return false;
  }
  if (!classifications || classifications.length === 0) return false;
  if (hasClassificationApiError(classifications)) return false;
  return classifications.every((c) => isLifecycleSkip(c.outcome));
}

/**
 * Combine eligibility from pr-eligibility and optional post-checkout re-check (ci-scope).
 * @returns {{ effective: string, reason: string, source: string }}
 */
function resolveEffectiveLifecycleOutcome(primary, secondary) {
  const p = primary || { outcome: 'proceed', reason: '' };
  const s = secondary && secondary.outcome ? secondary : null;
  const pick = (c) => c && c.outcome && c.outcome !== OUTCOMES.PROCEED ? c : null;
  const chosen = pick(s) || pick(p) || p;
  const source = pick(s) ? 'post_checkout' : pick(p) ? 'pre_checkout' : 'none';
  return { effective: chosen.outcome, reason: chosen.reason || '', source };
}

function isAllowedLifecycleSkip(outcome) {
  return LIFECYCLE_SKIPS.has(outcome);
}

function assertLifecycleGateInputs({
  eventIsPullRequest,
  prEligibilityResult,
  primaryOutcome,
}) {
  if (!eventIsPullRequest) {
    return { ok: true, outcome: 'proceed', reason: 'not_pull_request_event' };
  }
  if (prEligibilityResult === 'skipped') {
    return { ok: false, outcome: 'api_error', reason: 'pr_eligibility_job_missing' };
  }
  if (prEligibilityResult !== 'success') {
    return { ok: false, outcome: 'api_error', reason: 'pr_eligibility_job_failed' };
  }
  if (!primaryOutcome) {
    return { ok: false, outcome: 'api_error', reason: 'missing_lifecycle_outcome' };
  }
  if (primaryOutcome === OUTCOMES.API_ERROR) {
    return { ok: false, outcome: primaryOutcome, reason: 'github_api_error' };
  }
  if (primaryOutcome !== OUTCOMES.PROCEED && !isAllowedLifecycleSkip(primaryOutcome)) {
    return { ok: false, outcome: primaryOutcome, reason: 'unexpected_lifecycle_outcome' };
  }
  return { ok: true, outcome: primaryOutcome, reason: '' };
}

/** GitHub Actions output values must not contain newlines; lifecycle fields are allowlisted. */
function sanitizeGitHubActionsOutput(key, value) {
  const safeKey = String(key || '').replace(/[^\w.-]/g, '');
  if (!safeKey) return '';
  const raw = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (safeKey === 'outcome') {
    const allowed = new Set([...Object.values(OUTCOMES)]);
    return allowed.has(raw) ? raw : OUTCOMES.API_ERROR;
  }
  if (safeKey === 'lifecycle_skip') {
    return raw === 'true' || raw === 'false' ? raw : 'false';
  }
  if (safeKey === 'reason') {
    return raw.slice(0, 120).replace(/[^a-z0-9_]+/gi, '_');
  }
  return raw.slice(0, 256);
}

function summaryLine(classification) {
  if (!classification) return 'CI eligibility: unknown';
  const { outcome, reason, prNumber, headSha, eventHeadSha } = classification;
  const pr = prNumber != null ? `#${prNumber}` : 'PR ?';
  const sha = headSha ? headSha.slice(0, 7) : '?';
  if (outcome === OUTCOMES.PROCEED) {
    return `CI eligibility: ${pr} open at \`${sha}\` — proceed.`;
  }
  if (outcome === OUTCOMES.SKIP_SUPERSEDED) {
    const ev = eventHeadSha ? eventHeadSha.slice(0, 7) : '?';
    return `CI eligibility: ${pr} superseded (event \`${ev}\`, current \`${sha}\`) — skip.`;
  }
  if (isLifecycleSkip(outcome)) {
    return `CI eligibility: ${pr} \`${outcome}\` (${reason}) — skip obsolete work.`;
  }
  return `CI eligibility: ${pr} \`${outcome}\` (${reason}) — fail closed.`;
}

module.exports = {
  OUTCOMES,
  LIFECYCLE_SKIPS,
  ALLOWED_LIFECYCLE_OUTCOMES,
  classifyPullRequest,
  isLifecycleSkip,
  isActionableError,
  isAllowedLifecycleSkip,
  shouldAmplifyCiFailure,
  pullRequestEventContext,
  shouldIgnoreCiWorkflowRunFailure,
  hasClassificationApiError,
  resolveEffectiveLifecycleOutcome,
  assertLifecycleGateInputs,
  sanitizeGitHubActionsOutput,
  summaryLine,
};
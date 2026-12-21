'use strict';

/**
 * Ruleset-required CI contexts for secondary review actuator (main branch protection).
 */

const GREEN_CHECK_OUTCOMES = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);
const IN_PROGRESS_CHECK_STATUS = new Set([
  'PENDING',
  'QUEUED',
  'IN_PROGRESS',
  'WAITING',
  'REQUESTED',
]);

const RULESET_REQUIRED_CHECK_PATTERNS = [
  /^(?:ci-gate \/ )?CI passed$/,
  /^execute-plan-scope$/,
  /^Analyze JavaScript$/,
];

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

const UMBRELLA_CI_PATTERN = /^(?:ci-gate \/ )?CI passed$/;

function findUmbrellaCiCheck(statusCheckRollup) {
  if (!Array.isArray(statusCheckRollup)) return null;
  return (
    statusCheckRollup.find((check) =>
      UMBRELLA_CI_PATTERN.test(String(check.name || check.context || '').trim()),
    ) || null
  );
}

/** Umbrella merge gate must be positively successful — SKIPPED/NEUTRAL do not satisfy it. */
function isUmbrellaCiSuccessful(check) {
  if (!check) return false;
  const status = String(check.status || '').toUpperCase();
  const state = String(check.state || '').toUpperCase();
  const conclusion = String(check.conclusion || '').toUpperCase();
  if (IN_PROGRESS_CHECK_STATUS.has(status) || IN_PROGRESS_CHECK_STATUS.has(state)) {
    return false;
  }
  if (status === 'COMPLETED' || status === '') {
    const outcome = state || conclusion;
    return outcome === 'SUCCESS';
  }
  return false;
}

function isUmbrellaCiInProgress(check) {
  if (!check) return false;
  const status = String(check.status || '').toUpperCase();
  const state = String(check.state || '').toUpperCase();
  return IN_PROGRESS_CHECK_STATUS.has(status) || IN_PROGRESS_CHECK_STATUS.has(state);
}

function isUmbrellaCiGreen(statusCheckRollup) {
  const match = findUmbrellaCiCheck(statusCheckRollup);
  return Boolean(match && isUmbrellaCiSuccessful(match));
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

module.exports = {
  UMBRELLA_CI_PATTERN,
  findUmbrellaCiCheck,
  isUmbrellaCiGreen,
  isUmbrellaCiSuccessful,
  isUmbrellaCiInProgress,
  isRulesetMergeCiGreen,
  mergeCommitStatusesIntoRollup,
  isSecondaryReviewHeadReady,
};
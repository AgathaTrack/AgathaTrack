/**
 * Normalize GraphQL `statusCheckRollup` before merge/CI green checks.
 * @module scripts/lib/babysit_merge_rollup_lib
 */

const GREEN_CHECK_OUTCOMES = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);
const IN_PROGRESS_CHECK_STATUS = new Set([
  'PENDING',
  'QUEUED',
  'IN_PROGRESS',
  'WAITING',
  'REQUESTED',
]);

/**
 * @param {{ name?: string, context?: string, workflowName?: string }} check
 */
function checkRollupKey(check) {
  const key = String(check.name || check.context || check.workflowName || '').trim();
  return key || 'unnamed-check';
}

/**
 * @param {{ state?: string, status?: string, conclusion?: string|null }} check
 */
function checkRollupOutcome(check) {
  const status = String(check.status || '').toUpperCase();
  const state = String(check.state || '').toUpperCase();
  const conclusion = String(check.conclusion || '').toUpperCase();
  if (IN_PROGRESS_CHECK_STATUS.has(status) || IN_PROGRESS_CHECK_STATUS.has(state)) {
    return '';
  }
  if (status === 'COMPLETED' || status === '') {
    return state || conclusion || '';
  }
  return '';
}

/**
 * Drop cancelled entries when the same check name also has a green success.
 * @param {object[]|null|undefined} statusCheckRollup
 */
function rollupIgnoringSupersededCancelled(statusCheckRollup) {
  if (!Array.isArray(statusCheckRollup) || statusCheckRollup.length === 0) {
    return [];
  }
  const byKey = new Map();
  for (const check of statusCheckRollup) {
    const key = checkRollupKey(check);
    if (!byKey.has(key)) {
      byKey.set(key, []);
    }
    byKey.get(key).push(check);
  }
  const filtered = [];
  for (const group of byKey.values()) {
    const hasGreenSuccessor = group.some((check) =>
      GREEN_CHECK_OUTCOMES.has(checkRollupOutcome(check)),
    );
    for (const check of group) {
      if (checkRollupOutcome(check) === 'CANCELLED' && hasGreenSuccessor) {
        continue;
      }
      filtered.push(check);
    }
  }
  return filtered;
}

module.exports = {
  rollupIgnoringSupersededCancelled,
  checkRollupKey,
  checkRollupOutcome,
};
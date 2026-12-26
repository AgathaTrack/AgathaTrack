/**
 * FR-03 rollback class (b): recommendation → inbox projection writes.
 *
 * Default ON (preserves pre-01C delivery). Set `CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION=true`
 * to stop rhythm GET and S1/S2 inbox upserts for rollback drills.
 * Evaluator timing rollback is `CARE_INTELLIGENCE_TTL_REUSE` in `ttlReuseFlag.js` (class a).
 */

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function isInboxProjectionDisabled(env = process.env) {
  return String(env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION || '').trim().toLowerCase() === 'true';
}

/** @deprecated Use isInboxProjectionDisabled; legacy opt-in name kept for tests only. */
export function isProjectionV2Enabled(env = process.env) {
  if (String(env.CARE_INTELLIGENCE_PROJECTION_V2 || '').trim().toLowerCase() === 'false') {
    return false;
  }
  return !isInboxProjectionDisabled(env);
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function mayWriteInboxProjections(env = process.env) {
  return !isInboxProjectionDisabled(env);
}
/**
 * FR-03 rollback class (b): projection / inbox delivery writes.
 *
 * Default OFF — rhythm GET and S1/S2 generation skip inbox projection upserts until
 * `CARE_INTELLIGENCE_PROJECTION_V2=true`. Evaluator timing rollback is
 * `CARE_INTELLIGENCE_TTL_REUSE` in `ttlReuseFlag.js` (class a).
 */

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function isProjectionV2Enabled(env = process.env) {
  return String(env.CARE_INTELLIGENCE_PROJECTION_V2 || '').trim().toLowerCase() === 'true';
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function mayWriteInboxProjections(env = process.env) {
  return isProjectionV2Enabled(env);
}
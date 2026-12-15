/**
 * Kill switch for TTL reuse on the GET paths (01C slice 4).
 *
 * Default OFF: every read evaluates, so outputs are unchanged. Reuse of stored state inside the
 * approved TTLs is enabled only by CARE_INTELLIGENCE_TTL_REUSE=true, after the golden comparison
 * and p95 results are in (see the 01C PR).
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function isTtlReuseEnabled(env = process.env) {
  return String(env.CARE_INTELLIGENCE_TTL_REUSE || '').trim().toLowerCase() === 'true';
}

/**
 * Whether a GET path may skip evaluation for this family. Always false while the flag is off,
 * regardless of freshness, so outputs cannot change by default.
 * @param {{ fresh: boolean }} decision result of decideFreshness
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function mayReuseStoredEvaluation(decision, env = process.env) {
  return isTtlReuseEnabled(env) && decision.fresh === true;
}

/**
 * Profile and welfare fact kinds for intelligence context (01B, R-035).
 * Distinct from source availability: a failed read aborts the build; an empty
 * successful read is `known` with zero rows, not `unknown`.
 */

export const PROFILE_FACT_KIND = Object.freeze({
  KNOWN: 'known',
  UNKNOWN: 'unknown',
  EXPLICITLY_NEGATIVE: 'explicitly_negative',
});

/**
 * @param {string | null | undefined} status pets.identification_status / neuter_status
 * @returns {typeof PROFILE_FACT_KIND[keyof typeof PROFILE_FACT_KIND]}
 */
export function profileStatusFactKind(status) {
  const value = String(status ?? 'unknown').toLowerCase();
  if (value === 'unknown') return PROFILE_FACT_KIND.UNKNOWN;
  if (value === 'no') return PROFILE_FACT_KIND.EXPLICITLY_NEGATIVE;
  if (value === 'yes') return PROFILE_FACT_KIND.KNOWN;
  // Out-of-enum legacy values are known facts, not welfare-eligible "unknown".
  return PROFILE_FACT_KIND.KNOWN;
}

/**
 * @param {{ record_count?: number } | null | undefined} summary
 * @returns {{ kind: string, record_count: number | null }}
 */
export function vaccinationSummaryFact(summary) {
  if (!summary || typeof summary.record_count !== 'number') {
    return { kind: PROFILE_FACT_KIND.UNKNOWN, record_count: null };
  }
  return { kind: PROFILE_FACT_KIND.KNOWN, record_count: summary.record_count };
}
/**
 * Stored evaluation families for GET reconciliation (01C).
 * Maps to intelligence_evaluations.rule_family check constraint.
 */

import { FRESHNESS_TTL_PRESETS } from './ruleRegistry.js';

export const EVALUATION_FAMILIES = Object.freeze({
  RHYTHM: 'rhythm',
  SAFEGUARD: 'safeguard',
  WELFARE: 'welfare',
});

/** Sorted FR-01 family keys for full-pet system writers (eligibility, S1/S2, expiry, profile save). */
export const ALL_EVALUATION_FAMILIES = Object.freeze(
  [EVALUATION_FAMILIES.RHYTHM, EVALUATION_FAMILIES.SAFEGUARD, EVALUATION_FAMILIES.WELFARE].sort(),
);

/** Registry-backed TTL for ensureFresh (null ⇒ evaluate every read). */
export function evaluationFamilyTtl(family) {
  switch (family) {
    case EVALUATION_FAMILIES.RHYTHM:
      return FRESHNESS_TTL_PRESETS.routine;
    case EVALUATION_FAMILIES.SAFEGUARD:
      return FRESHNESS_TTL_PRESETS.safeguard;
    case EVALUATION_FAMILIES.WELFARE:
      return FRESHNESS_TTL_PRESETS.welfare;
    default:
      throw new Error(`unknown evaluation family: ${family}`);
  }
}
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
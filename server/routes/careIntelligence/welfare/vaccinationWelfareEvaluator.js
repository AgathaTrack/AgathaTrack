import {
  ELIGIBILITY_RULE,
  isPetEligibleForIntelligenceRule,
} from '../../../lib/careIntelligence/eligibility.js';
import { PROFILE_FACT_KIND } from '../../../lib/careIntelligence/profileFactSemantics.js';

export const VACCINATION_WELFARE_SUBJECT_KEY = 'vaccination_welfare';
export const VACCINATION_WELFARE_ENGINE_VERSION = '1.0.0';
export const VACCINATION_WELFARE_RATIONALE_KEY = 'careWelfareVaccinationWhy';
export const VACCINATION_WELFARE_SEVERITY = 4;

export function vaccinationWelfareDedupeKey(petId) {
  return `welfare:vaccination:${petId}`;
}

/**
 * AC-WF-11: offer welfare only when species is supported and vaccination
 * summary is available with zero records; silence when data quality is below threshold.
 *
 * @param {Record<string, unknown>} pet
 * @param {{ vaccinationSummary?: { record_count?: number } }} [context]
 */
export function evaluateVaccinationWelfare(pet, context = {}, intelligenceContext = null) {
  if (!pet || !pet.id) return null;
  const eligible = intelligenceContext?.eligible?.[ELIGIBILITY_RULE.VACCINATION_WELFARE]
    ?? isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.VACCINATION_WELFARE);
  if (!eligible) return null;

  const summary = intelligenceContext?.vaccinationSummary ?? context.vaccinationSummary;
  const vaccFact = intelligenceContext?.facts?.vaccination_records;
  if (vaccFact) {
    if (vaccFact.kind !== PROFILE_FACT_KIND.KNOWN || vaccFact.record_count !== 0) return null;
  } else {
    if (!summary || typeof summary.record_count !== 'number') {
      return null;
    }
    if (summary.record_count > 0) return null;
  }

  return {
    subject_key: VACCINATION_WELFARE_SUBJECT_KEY,
    dedupe_key: vaccinationWelfareDedupeKey(pet.id),
    rationale_key: VACCINATION_WELFARE_RATIONALE_KEY,
    engine_version: VACCINATION_WELFARE_ENGINE_VERSION,
    severity: VACCINATION_WELFARE_SEVERITY,
  };
}

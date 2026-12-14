/**
 * Shared intelligence eligibility (HF-2 / 01B absorption).
 * Lifecycle and species gates are per rule — not one global species filter.
 */

import { speciesSupportsNeutering } from '../pets/speciesNeutering.js';
import { speciesSupportsVaccinationWelfare } from '../pets/speciesVaccination.js';

const CAT_DOG_SPECIES = new Set(['cat', 'dog']);

/** Internal-only recommendation status; never exposed on the public wire. */
export const WITHDRAWN_INELIGIBLE_STATUS = 'withdrawn_ineligible';

/** Internal-only welfare completion outcome for eligibility withdrawal. */
export const WITHDRAWN_INELIGIBLE_OUTCOME = 'withdrawn_ineligible';

export const ELIGIBILITY_RULE = {
  RHYTHM: 'rhythm',
  S1: 's1',
  S2: 's2',
  WEIGHT_SAFEGUARD: 'weight_safeguard',
  MICROCHIP_WELFARE: 'microchip_welfare',
  NEUTER_WELFARE: 'neuter_welfare',
  VACCINATION_WELFARE: 'vaccination_welfare',
};

export function isPetMemorialised(pet) {
  return pet?.passed_away === true;
}

function normalizeSpeciesKey(species) {
  return (species || '').trim().toLowerCase();
}

export function isCatDogSpecies(pet) {
  return CAT_DOG_SPECIES.has(normalizeSpeciesKey(pet?.species));
}

/**
 * @param {Record<string, unknown> | null | undefined} pet
 * @param {string} rule one of ELIGIBILITY_RULE
 */
export function isPetEligibleForIntelligenceRule(pet, rule) {
  if (!pet) return false;
  if (isPetMemorialised(pet)) return false;
  switch (rule) {
    case ELIGIBILITY_RULE.RHYTHM:
    case ELIGIBILITY_RULE.S1:
    case ELIGIBILITY_RULE.S2:
    case ELIGIBILITY_RULE.WEIGHT_SAFEGUARD:
      return isCatDogSpecies(pet);
    case ELIGIBILITY_RULE.MICROCHIP_WELFARE:
      return true;
    case ELIGIBILITY_RULE.NEUTER_WELFARE:
      return speciesSupportsNeutering(pet.species);
    case ELIGIBILITY_RULE.VACCINATION_WELFARE:
      return speciesSupportsVaccinationWelfare(pet.species);
    default:
      return false;
  }
}

export function isCareRecommendationStatusVisibleOnWire(status) {
  return status !== WITHDRAWN_INELIGIBLE_STATUS;
}

export function isWelfareRowEligibleWithdrawal(row) {
  return row?.status === 'completed'
    && row?.primary_outcome === WITHDRAWN_INELIGIBLE_OUTCOME;
}

/**
 * @param {Record<string, unknown>} row care_recommendations row
 */
export function isRecommendationEligibleForPet(pet, row) {
  if (!row) return false;
  return isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.RHYTHM);
}
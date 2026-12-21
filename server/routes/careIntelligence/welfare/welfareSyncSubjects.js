import { evaluateMicrochipWelfare, microchipWelfareDedupeKey } from './microchipWelfareEvaluator.js';
import { evaluateNeuterWelfare, neuterWelfareDedupeKey } from './neuterWelfareEvaluator.js';
import {
  evaluateVaccinationWelfare,
  vaccinationWelfareDedupeKey,
} from './vaccinationWelfareEvaluator.js';

/** @typedef {{ evaluate: (pet: Record<string, unknown>, intelligenceContext: object) => object | null, dedupeKey: (petId: string) => string }} WelfareSubject */

export const WELFARE_SYNC_SUBJECTS = [
  {
    evaluate: (pet, intelligenceContext) => evaluateMicrochipWelfare(pet, intelligenceContext),
    dedupeKey: microchipWelfareDedupeKey,
  },
  {
    evaluate: (pet, intelligenceContext) => evaluateNeuterWelfare(pet, intelligenceContext),
    dedupeKey: neuterWelfareDedupeKey,
  },
  {
    evaluate: (pet, intelligenceContext) => evaluateVaccinationWelfare(pet, {}, intelligenceContext),
    dedupeKey: vaccinationWelfareDedupeKey,
  },
];

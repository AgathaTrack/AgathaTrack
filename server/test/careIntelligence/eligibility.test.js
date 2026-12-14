import { evaluateCareRecommendationCandidates } from '../../routes/careIntelligence/ruleEngine.js';
import { evaluateWeightSafeguard } from '../../routes/careIntelligence/weightSafeguardEvaluator.js';
import { evaluateMicrochipWelfare } from '../../routes/careIntelligence/welfare/microchipWelfareEvaluator.js';
import { evaluateNeuterWelfare } from '../../routes/careIntelligence/welfare/neuterWelfareEvaluator.js';
import { evaluateVaccinationWelfare } from '../../routes/careIntelligence/welfare/vaccinationWelfareEvaluator.js';
import { evaluateS1MissingRecurringCare } from '../../lib/suggestions/s1MissingRecurringCare.js';
import { evaluateS2WeightTrend } from '../../lib/suggestions/s2WeightTrend.js';

const decliningSeries = [
  { date: '2026-01-01', weight: 6.0, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-01-20', weight: 5.7, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-02-10', weight: 5.3, unit: 'kg', measurement_source: 'guardian' },
  { date: '2026-03-01', weight: 5.0, unit: 'kg', measurement_source: 'guardian' },
];

const s2Weights = [
  { date: '2026-08-01', weight: 10 },
  { date: '2026-08-15', weight: 9 },
  { date: '2026-09-01', weight: 8 },
];

const now = new Date('2026-09-07');
const adultDog = {
  id: 'pet-1',
  species: 'dog',
  date_of_birth: new Date('2020-01-01'),
  passed_away: false,
};
const deceasedDog = { ...adultDog, passed_away: true };
const adultRabbit = { ...adultDog, species: 'rabbit' };

describe('intelligence eligibility guards (HF-2)', () => {
  test('rhythm rules silence for deceased and rabbit', () => {
    expect(evaluateCareRecommendationCandidates({
      pet: deceasedDog,
      healthEntries: [],
      existingRecommendations: [],
      now,
    })).toHaveLength(0);
    expect(evaluateCareRecommendationCandidates({
      pet: adultRabbit,
      healthEntries: [],
      existingRecommendations: [],
      now,
    })).toHaveLength(0);
    expect(evaluateCareRecommendationCandidates({
      pet: adultDog,
      healthEntries: [],
      existingRecommendations: [],
      now,
    }).length).toBeGreaterThan(0);
  });

  test('S1 and S2 silence for deceased and rabbit', () => {
    expect(evaluateS1MissingRecurringCare(deceasedDog, [], now)).toBeNull();
    expect(evaluateS1MissingRecurringCare(adultRabbit, [], now)).toBeNull();
    expect(evaluateS2WeightTrend(deceasedDog, s2Weights, now)).toBeNull();
    expect(evaluateS2WeightTrend(adultRabbit, s2Weights, now)).toBeNull();
  });

  test('weight safeguard silences for deceased and rabbit', () => {
    const ctx = { management_context: 'none' };
    expect(evaluateWeightSafeguard({
      pet: deceasedDog,
      measurements: decliningSeries,
      weightContext: ctx,
    })).toBeNull();
    expect(evaluateWeightSafeguard({
      pet: adultRabbit,
      measurements: decliningSeries,
      weightContext: ctx,
    })).toBeNull();
    expect(evaluateWeightSafeguard({
      pet: adultDog,
      measurements: decliningSeries,
      weightContext: ctx,
    })).not.toBeNull();
  });

  test('microchip welfare silences only for deceased', () => {
    const eligible = { ...adultDog, identification_status: 'no', chip_id: '' };
    expect(evaluateMicrochipWelfare(deceasedDog)).toBeNull();
    expect(evaluateMicrochipWelfare({ ...eligible, species: 'rabbit' })).not.toBeNull();
    expect(evaluateMicrochipWelfare(eligible)).not.toBeNull();
  });

  test('neuter welfare silences for deceased', () => {
    const eligible = { ...adultDog, neuter_status: 'unknown' };
    expect(evaluateNeuterWelfare(deceasedDog)).toBeNull();
    expect(evaluateNeuterWelfare(eligible)).not.toBeNull();
  });

  test('vaccination welfare silences for deceased', () => {
    const eligible = { ...adultDog, species: 'Cat' };
    const ctx = { vaccinationSummary: { record_count: 0 } };
    expect(evaluateVaccinationWelfare(deceasedDog, ctx)).toBeNull();
    expect(evaluateVaccinationWelfare(eligible, ctx)).not.toBeNull();
  });
});
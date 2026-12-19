import { evaluateCareRecommendationCandidates } from '../../routes/careIntelligence/ruleEngine.js';
import { careStateFor, hasActiveVetCadence } from '../../lib/careIntelligence/careFamilyFacts.js';

// R1 matrix for rhythm rules (CARE-INTELLIGENCE-R-036, CIM-25, 01B).
// dental_review_rhythm maps to family 'dental'; a dog born 2020-01-01 meets its age threshold.
const F = 'dental';
const pet = { id: 'pet-1', species: 'Dog', date_of_birth: new Date('2020-01-01'), passed_away: false };
const now = new Date('2026-09-07');

const row = (overrides = {}) => ({
  care_family: F,
  frequency: 'monthly',
  care_source: 'user',
  status: 'active',
  care_closed_reason: null,
  ...overrides,
});
const vet = (overrides = {}) => row({ care_source: 'vet_instruction', ...overrides });

/** True when the dental rhythm candidate is produced (i.e. NOT suppressed). */
function dentalRhythmOffered(healthEntries) {
  return evaluateCareRecommendationCandidates({
    pet,
    healthEntries,
    existingRecommendations: [],
    now,
  }).some((c) => c.care_family === F);
}

describe('rhythm suppression matrix (R-036)', () => {
  test.each([
    ['active recurring care suppresses', [row({ status: 'active' })], false],
    ['paused recurring care suppresses', [row({ status: 'paused' })], false],
    ['closed ended recurring care does not suppress', [row({ status: 'closed', care_closed_reason: 'ended' })], true],
    ['closed stopped_by_user recurring care does not suppress', [row({ status: 'closed', care_closed_reason: 'stopped_by_user' })], true],
    ['active one-off care does not suppress', [row({ frequency: 'once', status: 'active' })], true],
    ['closed one-off care does not suppress', [row({ frequency: 'once', status: 'closed', care_closed_reason: 'ended' })], true],
    ['active recurring vet instruction suppresses', [vet({ status: 'active' })], false],
    ['paused recurring vet instruction does not suppress', [vet({ status: 'paused' })], true],
    ['closed recurring vet instruction does not suppress', [vet({ status: 'closed', care_closed_reason: 'ended' })], true],
    ['active one-off vet instruction does not suppress', [vet({ frequency: 'once', status: 'active' })], true],
    ['closed one-off dental vet instruction does not suppress (CIM-25)', [vet({ frequency: 'once', status: 'closed', care_closed_reason: 'ended' })], true],
    ['live recurring care plus closed history suppresses', [row({ status: 'active' }), row({ status: 'closed', care_closed_reason: 'ended' })], false],
    ['closed history plus paused care suppresses (paused is live)', [row({ status: 'closed', care_closed_reason: 'ended' }), row({ status: 'paused' })], false],
    ['closed recurring care plus active vet instruction suppresses', [row({ status: 'closed', care_closed_reason: 'ended' }), vet({ status: 'active' })], false],
  ])('%s', (_name, healthEntries, offered) => {
    expect(dentalRhythmOffered(healthEntries)).toBe(offered);
  });

  test('closed one-off dental vet instruction does not suppress (CIM-25)', () => {
    expect(dentalRhythmOffered([
      vet({ frequency: 'once', status: 'closed', care_closed_reason: 'ended' }),
    ])).toBe(true);
  });

  test('multiple historical rows give the same answer in either order', () => {
    const ended = row({ status: 'closed', care_closed_reason: 'ended' });
    const stopped = row({ status: 'closed', care_closed_reason: 'stopped_by_user' });
    expect(dentalRhythmOffered([ended, stopped])).toBe(true);
    expect(dentalRhythmOffered([stopped, ended])).toBe(true);
  });
});

describe('careStateFor agrees with the rhythm matrix (R-036)', () => {
  test.each([
    ['active', [row({ status: 'active' })], 'active'],
    ['paused', [row({ status: 'paused' })], 'paused'],
    ['closed ended', [row({ status: 'closed', care_closed_reason: 'ended' })], 'closed_ended'],
    ['closed stopped_by_user', [row({ status: 'closed', care_closed_reason: 'stopped_by_user' })], 'closed_stopped'],
    ['live plus closed history reports the live state', [row({ status: 'closed', care_closed_reason: 'stopped_by_user' }), row({ status: 'paused' })], 'paused'],
  ])('%s', (_name, rows, state) => {
    expect(careStateFor(rows, F)).toBe(state);
  });
});

describe('hasActiveVetCadence (R-036)', () => {
  test('only an active recurring vet instruction in the family counts', () => {
    expect(hasActiveVetCadence([vet({ status: 'active' })], F)).toBe(true);
    expect(hasActiveVetCadence([vet({ status: 'active' })], 'parasite_prevention')).toBe(false);
    expect(hasActiveVetCadence([row({ status: 'active' })], F)).toBe(false);
    expect(hasActiveVetCadence([vet({ status: 'paused' })], F)).toBe(false);
  });
});

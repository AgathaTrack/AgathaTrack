import {
  ELIGIBILITY_RULE,
  isPetEligibleForIntelligenceRule,
} from '../../lib/careIntelligence/eligibility.js';
import { evaluateCareRecommendationCandidates } from '../../routes/careIntelligence/ruleEngine.js';

// One species policy per rule (R-035, D-029): cat/dog rules, unrestricted welfare, deceased silence.
describe('rule-specific eligibility (R-035)', () => {
  test('cat and dog rules normalise case and whitespace', () => {
    expect(isPetEligibleForIntelligenceRule({ species: 'Cat', passed_away: false }, ELIGIBILITY_RULE.S1)).toBe(true);
    expect(isPetEligibleForIntelligenceRule({ species: '  DOG ', passed_away: false }, ELIGIBILITY_RULE.S2)).toBe(true);
  });

  test('an unsupported species is silent for cat/dog rules', () => {
    expect(isPetEligibleForIntelligenceRule({ species: 'rabbit', passed_away: false }, ELIGIBILITY_RULE.S1)).toBe(false);
  });

  test('an unknown (missing) species is silent for cat/dog rules', () => {
    expect(isPetEligibleForIntelligenceRule({ species: null, passed_away: false }, ELIGIBILITY_RULE.S2)).toBe(false);
    expect(isPetEligibleForIntelligenceRule({ species: '', passed_away: false }, ELIGIBILITY_RULE.RHYTHM)).toBe(false);
  });

  test('the unrestricted microchip scope still applies to an unknown species', () => {
    expect(isPetEligibleForIntelligenceRule({ species: null, passed_away: false }, ELIGIBILITY_RULE.MICROCHIP_WELFARE)).toBe(true);
  });

  test('a deceased pet is silent for every rule, including unrestricted welfare', () => {
    expect(isPetEligibleForIntelligenceRule({ species: 'dog', passed_away: true }, ELIGIBILITY_RULE.MICROCHIP_WELFARE)).toBe(false);
    expect(isPetEligibleForIntelligenceRule(null, ELIGIBILITY_RULE.S1)).toBe(false);
  });
});

describe('unknown date of birth stays unknown (D-029)', () => {
  const now = new Date('2026-09-07');
  test.each([null, 'not-a-date', '2026-02-31', '2027-01-01'])(
    'an age-gated rhythm rule does not fire for dob %s',
    (dob) => {
      const candidates = evaluateCareRecommendationCandidates({
        pet: { id: 'p1', species: 'Dog', date_of_birth: dob },
        healthEntries: [],
        existingRecommendations: [],
        now,
      });
      expect(candidates).toEqual([]);
    },
  );
});

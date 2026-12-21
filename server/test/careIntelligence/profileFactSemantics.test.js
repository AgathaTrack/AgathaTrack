import {
  PROFILE_FACT_KIND,
  profileStatusFactKind,
  vaccinationSummaryFact,
} from '../../lib/careIntelligence/profileFactSemantics.js';

describe('profileFactSemantics (01B)', () => {
  test('profile yes/no/unknown map to known, explicitly_negative, unknown', () => {
    expect(profileStatusFactKind('yes')).toBe(PROFILE_FACT_KIND.KNOWN);
    expect(profileStatusFactKind('no')).toBe(PROFILE_FACT_KIND.EXPLICITLY_NEGATIVE);
    expect(profileStatusFactKind('unknown')).toBe(PROFILE_FACT_KIND.UNKNOWN);
    expect(profileStatusFactKind(null)).toBe(PROFILE_FACT_KIND.UNKNOWN);
  });

  test('out-of-enum profile values are known, not welfare-eligible unknown', () => {
    expect(profileStatusFactKind('legacy_value')).toBe(PROFILE_FACT_KIND.KNOWN);
  });

  test('vaccination summary with numeric count is known; absent summary is unknown', () => {
    expect(vaccinationSummaryFact({ record_count: 0 }).kind).toBe(PROFILE_FACT_KIND.KNOWN);
    expect(vaccinationSummaryFact({ record_count: 2 }).record_count).toBe(2);
    expect(vaccinationSummaryFact(null).kind).toBe(PROFILE_FACT_KIND.UNKNOWN);
  });
});
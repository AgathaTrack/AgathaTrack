import { hasCurrentRecurringCare } from '../../lib/careIntelligence/careFamilyFacts.js';

const F = 'parasite_prevention';

describe('current recurring care (R-036)', () => {
  test('a closed recurring row is not current care', () => {
    expect(hasCurrentRecurringCare([{ care_family: F, frequency: 'monthly', status: 'closed' }], F)).toBe(false);
  });

  test('active and paused recurring rows are current care', () => {
    expect(hasCurrentRecurringCare([{ care_family: F, frequency: 'monthly', status: 'active' }], F)).toBe(true);
    expect(hasCurrentRecurringCare([{ care_family: F, frequency: 'monthly', status: 'paused' }], F)).toBe(true);
  });

  test('a one-off row is not recurring care', () => {
    expect(hasCurrentRecurringCare([{ care_family: F, frequency: 'once', status: 'active' }], F)).toBe(false);
  });
});

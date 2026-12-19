import { evaluateS1MissingRecurringCare, buildS1DedupeKey } from '../../lib/suggestions/s1MissingRecurringCare.js';
import { hasCurrentRecurringCare } from '../../lib/careIntelligence/careFamilyFacts.js';
import { S1_CARE_FAMILY } from '../../lib/suggestions/suggestionConstants.js';

// S1 suppression and the scheduler's completion predicate share hasCurrentRecurringCare
// (R-036, D-040). Each row set must give the same answer on both paths.
const pet = { id: 'p1', name: 'Luna', species: 'cat', date_of_birth: '2024-01-01', passed_away: false };
const now = new Date('2026-06-01');
const row = (overrides = {}) => ({ care_family: S1_CARE_FAMILY, frequency: 'monthly', status: 'active', care_closed_reason: null, ...overrides });

describe('S1 suppression and completion parity (R-036, D-040)', () => {
  test.each([
    ['active recurring suppresses', [row({ status: 'active' })], true],
    ['paused recurring suppresses', [row({ status: 'paused' })], true],
    ['closed ended does not suppress', [row({ status: 'closed', care_closed_reason: 'ended' })], false],
    ['closed stopped_by_user does not suppress', [row({ status: 'closed', care_closed_reason: 'stopped_by_user' })], false],
    ['active one-off does not suppress', [row({ frequency: 'once', status: 'active' })], false],
    ['closed history plus paused suppresses', [row({ status: 'closed', care_closed_reason: 'ended' }), row({ status: 'paused' })], true],
  ])('%s', (_name, rows, suppressed) => {
    const offered = evaluateS1MissingRecurringCare(pet, rows, now) !== null;
    const completionWouldFire = hasCurrentRecurringCare(rows, S1_CARE_FAMILY);
    expect(offered).toBe(!suppressed);
    expect(completionWouldFire).toBe(suppressed);
  });

  test('completion targets the same dedupe key the evaluator emits', () => {
    const candidate = evaluateS1MissingRecurringCare(pet, [], now);
    expect(candidate.dedupeKey).toBe(buildS1DedupeKey(pet.id));
  });
});

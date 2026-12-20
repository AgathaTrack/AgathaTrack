import { evaluateS2WeightTrend } from '../../lib/suggestions/s2WeightTrend.js';

// CIM-24 unit checks for evaluateS2WeightTrend; scheduler coverage is in
// server/test/db/s2JobClockScheduler.integration.test.js (runSuggestionGeneration).
const dog = { id: 'p1', name: 'Rex', species: 'dog', passed_away: false };
// Newest first, as the scheduler loads them. Both entries fall in the 90 days before 2026-03-01.
const series = [
  { date: '2026-02-20', weight: 10 },
  { date: '2026-01-10', weight: 12 },
];

describe('S2 job clock (CIM-24, R-035)', () => {
  test('the series is judged as of the job clock', () => {
    const result = evaluateS2WeightTrend(dog, series, new Date('2026-03-01T00:00:00Z'));
    expect(result).not.toBeNull();
  });

  test('the same series is not judged once the job clock has moved past its window', () => {
    // A later clock puts both entries outside the 90-day window, so nothing is judged.
    const result = evaluateS2WeightTrend(dog, series, new Date('2026-12-20T00:00:00Z'));
    expect(result).toBeNull();
  });
});

import { ageMonthsAsOf } from '../../lib/careIntelligence/calendarAge.js';

// Calendar-month boundaries (R-035, D-029): day of month, month end, leap day, timezone-independent dates.
describe('calendar age boundaries (R-035)', () => {
  test('before, at and after the birthday threshold', () => {
    expect(ageMonthsAsOf('2024-06-15', '2025-06-14')).toBe(11);
    expect(ageMonthsAsOf('2024-06-15', '2025-06-15')).toBe(12);
    expect(ageMonthsAsOf('2024-06-15', '2025-06-16')).toBe(12);
  });

  test('month-end birth: the day-of-month rule holds across short months', () => {
    expect(ageMonthsAsOf('2025-01-31', '2025-02-28')).toBe(0);
    expect(ageMonthsAsOf('2025-01-31', '2025-03-30')).toBe(1);
    expect(ageMonthsAsOf('2025-01-31', '2025-03-31')).toBe(2);
  });

  test('leap-day birth completes its first year on 1 March in a non-leap year', () => {
    expect(ageMonthsAsOf('2024-02-29', '2025-02-28')).toBe(11);
    expect(ageMonthsAsOf('2024-02-29', '2025-03-01')).toBe(12);
  });

  test('a birth date equal to the clock is zero months, not unknown', () => {
    expect(ageMonthsAsOf('2026-06-01', '2026-06-01')).toBe(0);
  });

  test('a Date instance uses its UTC calendar day, so the result does not depend on the local zone', () => {
    // 2024-06-16T04:30Z is 2024-06-15 at 23:30 in UTC-5. Its UTC calendar day is 16 June.
    expect(ageMonthsAsOf(new Date('2024-06-16T04:30:00Z'), '2025-06-15')).toBe(11);
    expect(ageMonthsAsOf(new Date('2024-06-16T04:30:00Z'), '2025-06-16')).toBe(12);
  });
});

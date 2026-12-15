import { ageMonthsAsOf, parseCalendarDate } from '../../lib/careIntelligence/calendarAge.js';

describe('calendar age (R-035, D-029)', () => {
  test('born 31 January is 0 months on 1 February (CIM-23)', () => {
    expect(ageMonthsAsOf('2026-01-31', '2026-02-01')).toBe(0);
  });

  test('counts a completed month on the same day of month', () => {
    expect(ageMonthsAsOf('2026-01-15', '2026-02-15')).toBe(1);
    expect(ageMonthsAsOf('2026-01-15', '2026-02-14')).toBe(0);
  });

  test('missing, invalid or future dob is unknown (null), never zero', () => {
    expect(ageMonthsAsOf(null, '2026-02-01')).toBeNull();
    expect(ageMonthsAsOf('2026-02-31', '2026-03-01')).toBeNull();
    expect(ageMonthsAsOf('not-a-date', '2026-03-01')).toBeNull();
    expect(ageMonthsAsOf('2026-04-01', '2026-03-01')).toBeNull();
  });

  test('parseCalendarDate rejects impossible calendar dates', () => {
    expect(parseCalendarDate('2024-02-29')).toEqual({ y: 2024, m: 2, d: 29 });
    expect(parseCalendarDate('2025-02-29')).toBeNull();
  });
});

describe('calendar age strictness (review fixes)', () => {
  test('trailing garbage after a date is not a valid DOB', () => {
    expect(ageMonthsAsOf('2025-01-01garbage', '2026-06-01')).toBeNull();
    expect(parseCalendarDate('2025-01-01x')).toBeNull();
  });

  test('a full ISO timestamp is accepted', () => {
    expect(ageMonthsAsOf('2025-01-01T00:00:00Z', '2026-06-01')).toBe(17);
  });
});

/** Away plan and calendar projection on a date with a recorded dose (D-CSM-042). */
import { describe, expect, it } from '@jest/globals';

import { expandItemForWindow } from '../../lib/care/schedule/projectSchedule.js';

const entry = (times) => ({
  id: 'e1', frequency: 'daily', recurrence_anchor: 'from_due_date', next_due_date: '2027-01-05',
  schedule_times: times, status: 'active',
});

const row = (date, time, status = 'pending') => ({
  id: `${date}-${time}`, health_entry_id: 'e1', scheduled_date: date, series_date: date,
  scheduled_time: time, status,
});

const slots = (times, occurrences) => expandItemForWindow(
  entry(times), occurrences, '2027-01-05', '2027-01-07', '2027-01-05',
).items.map((i) => `${i.scheduled_date} ${i.scheduled_time}`).sort();

describe('projection on a date with a recorded dose', () => {
  it('adds no passed time to a day with several doses', () => {
    expect(slots(['09:00', '21:00'], [row('2027-01-05', '08:00', 'completed'), row('2027-01-05', '21:00')])).toEqual([
      '2027-01-05 08:00', '2027-01-05 21:00',
      '2027-01-06 09:00', '2027-01-06 21:00', '2027-01-07 09:00', '2027-01-07 21:00',
    ]);
  });

  it('keeps a recorded dose moved later as that dose on a day recorded early', () => {
    expect(slots(['09:00', '20:00'], [row('2027-01-06', '08:00', 'completed')])
      .filter((s) => s.startsWith('2027-01-06'))).toEqual(['2027-01-06 08:00', '2027-01-06 20:00']);
  });

  it('adds no second dose to a once-a-day date recorded early', () => {
    expect(slots(['09:00'], [row('2027-01-06', '08:00', 'completed'), row('2027-01-05', '09:00')])).toEqual([
      '2027-01-05 09:00', '2027-01-06 08:00', '2027-01-07 09:00',
    ]);
  });
});

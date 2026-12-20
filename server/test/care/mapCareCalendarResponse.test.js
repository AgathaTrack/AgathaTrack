import { mapCareCalendarResponse } from '../../lib/care/calendar/mapCareCalendarResponse.js';

describe('mapCareCalendarResponse', () => {
  const asOf = { todayIso: '2026-11-15', nowTimeIso: '12:00', timeZone: 'UTC' };

  it('marks projected slots before today as overdue in legacy view', () => {
    const payload = mapCareCalendarResponse({
      view: 'legacy',
      petId: 'pet-1',
      startsOn: '2026-11-01',
      endsOn: '2026-11-28',
      entries: [
        {
          id: 'entry-1',
          status: 'active',
          frequency: 'once',
          next_due_date: '2026-11-10',
        },
      ],
      projection: {
        projection_status: 'complete',
        items: [
          {
            health_entry_id: 'entry-1',
            scheduled_date: '2026-11-10',
            scheduled_time: null,
            source: 'projected',
            name: 'Past projected',
            status: 'pending',
          },
        ],
        uncertainties: [],
      },
      asOf,
    });

    expect(payload.before_month.items).toHaveLength(1);
    expect(payload.before_month.items[0].display_status).toBe('overdue');
    expect(payload.days.find((d) => d.date === '2026-11-10').items).toHaveLength(0);
  });

  it('places overdue materialised rows on their day in month view and omits the strip', () => {
    const payload = mapCareCalendarResponse({
      petId: 'pet-1',
      startsOn: '2026-11-01',
      endsOn: '2026-11-30',
      view: 'month',
      entries: [
        {
          id: 'entry-m',
          status: 'active',
          frequency: 'once',
        },
      ],
      projection: {
        projection_status: 'complete',
        items: [
          {
            health_entry_id: 'entry-m',
            occurrence_id: 'occ-1',
            scheduled_date: '2026-11-10',
            scheduled_time: null,
            source: 'materialised',
            name: 'Overdue dose',
            status: 'pending',
          },
        ],
        uncertainties: [],
      },
      asOf,
    });

    expect(payload.before_month.items).toHaveLength(0);
    const day = payload.days.find((d) => d.date === '2026-11-10');
    expect(day.items).toHaveLength(1);
    expect(day.items[0].display_status).toBe('overdue');
  });

  it('suppresses projected slots before the pet care date in month view', () => {
    const payload = mapCareCalendarResponse({
      petId: 'pet-1',
      startsOn: '2026-11-01',
      endsOn: '2026-11-30',
      view: 'month',
      entries: [
        {
          id: 'entry-1',
          status: 'active',
          frequency: 'once',
          next_due_date: '2026-11-10',
        },
      ],
      projection: {
        projection_status: 'complete',
        items: [
          {
            health_entry_id: 'entry-1',
            scheduled_date: '2026-11-10',
            scheduled_time: null,
            source: 'projected',
            name: 'Past projected',
            status: 'pending',
          },
        ],
        uncertainties: [],
      },
      asOf,
    });

    expect(payload.before_month.items).toHaveLength(0);
    expect(payload.days.find((d) => d.date === '2026-11-10').items).toHaveLength(0);
  });

  it('carries the care item cadence on each day item for the day sheet', () => {
    const payload = mapCareCalendarResponse({
      petId: 'pet-1',
      startsOn: '2026-11-01',
      endsOn: '2026-11-28',
      entries: [
        {
          id: 'entry-2',
          status: 'active',
          frequency: 'monthly',
          frequency_interval: 2,
          repeat_end_date: '2026-12-31',
        },
      ],
      projection: {
        projection_status: 'complete',
        items: [
          {
            health_entry_id: 'entry-2',
            scheduled_date: '2026-11-20',
            scheduled_time: '09:00',
            source: 'projected',
            name: 'Monthly tablet',
            status: 'pending',
          },
        ],
        uncertainties: [],
      },
      asOf,
    });

    const item = payload.days.find((d) => d.date === '2026-11-20').items[0];
    expect(item.display_status).toBe('coming_up');
    expect(item.recurrence).toEqual({
      frequency: 'monthly',
      frequency_interval: 2,
      repeat_end_date: '2026-12-31',
    });
  });

  it('defaults the cadence to a one-time item with no end date', () => {
    const payload = mapCareCalendarResponse({
      petId: 'pet-1',
      startsOn: '2026-11-01',
      endsOn: '2026-11-28',
      entries: [{ id: 'entry-3', status: 'active' }],
      projection: {
        projection_status: 'complete',
        items: [
          {
            health_entry_id: 'entry-3',
            scheduled_date: '2026-11-21',
            scheduled_time: null,
            source: 'projected',
            name: 'Once',
            status: 'pending',
          },
        ],
        uncertainties: [],
      },
      asOf,
    });

    const item = payload.days.find((d) => d.date === '2026-11-21').items[0];
    expect(item.recurrence).toEqual({
      frequency: 'once',
      frequency_interval: 1,
      repeat_end_date: null,
    });
  });
});
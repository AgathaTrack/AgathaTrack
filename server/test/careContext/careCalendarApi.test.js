import request from 'supertest';

import { createApp } from '../../bin/server.js';
import { addCalendarDaysIso } from '../../lib/calendarDate.js';
import { wallClockInTimeZone } from '../../lib/petHomeTimezone.js';
import { createMockPool, petId, token, userId } from '../pets/helpers.js';

function authHeader() {
  return { Authorization: `Bearer ${token}` };
}

describe('care calendar API', () => {
  let today;
  let startsOn;
  let endsOn;

  beforeEach(() => {
    // Pet home timezone is UTC in these mocks — not process TZ (see AC-TZ2 Paris job).
    today = wallClockInTimeZone('UTC').todayIso;
    startsOn = today;
    endsOn = addCalendarDaysIso(today, 27);
  });

  function createTestApp(handler) {
    return createApp(createMockPool(handler));
  }

  it('GET returns 401 without auth', async () => {
    const app = createTestApp(async () => ({ rows: [] }));
    const res = await request(app).get(
      `/api/pets/${petId}/care-calendar?starts_on=${startsOn}&ends_on=${endsOn}`
    );
    expect(res.statusCode).toBe(401);
  });

  it('GET returns 400 for span over 42 days', async () => {
    const app = createTestApp(async (sql) => {
      if (sql.includes('hasPetCapability') || sql.includes('FROM pets')) {
        return { rows: [{ id: petId }] };
      }
      if (sql.includes('SELECT timezone FROM users')) {
        return { rows: [{ timezone: 'UTC' }] };
      }
      return { rows: [] };
    });
    const tooFar = addCalendarDaysIso(today, 50);
    const res = await request(app)
      .get(`/api/pets/${petId}/care-calendar?starts_on=${today}&ends_on=${tooFar}`)
      .set(authHeader());
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('care_calendar_window_span');
  });

  it('GET returns 403 without HEALTH_VIEW access', async () => {
    const app = createTestApp(async () => ({ rows: [] }));
    const res = await request(app)
      .get(`/api/pets/${petId}/care-calendar?starts_on=${startsOn}&ends_on=${endsOn}`)
      .set(authHeader());
    expect(res.statusCode).toBe(403);
  });

  it('GET returns calendar payload for viewable pet', async () => {
    const app = createTestApp(async (sql) => {
      if (sql.includes('FROM pets WHERE id')) {
        return { rows: [{ id: petId, user_id: userId, home_timezone: 'UTC' }] };
      }
      if (sql.includes('FROM pet_access')) {
        return { rows: [{ pet_id: petId, user_id: userId }] };
      }
      if (sql.includes('SELECT timezone FROM users')) {
        return { rows: [{ timezone: 'UTC' }] };
      }
      if (sql.includes('FROM care_items WHERE pet_id')) {
        return {
          rows: [{
            id: 'entry-1',
            pet_id: petId,
            type: 'medication',
            name: 'Daily pill',
            frequency: 'monthly',
            frequency_interval: 1,
            recurrence_anchor: 'from_due_date',
            next_due_date: startsOn,
            status: 'active',
            schedule_times: null,
            care_family: 'medication',
          }],
        };
      }
      if (sql.includes('FROM care_occurrences')) {
        return { rows: [] };
      }
      return { rows: [] };
    });

    const res = await request(app)
      .get(`/api/pets/${petId}/care-calendar?starts_on=${startsOn}&ends_on=${endsOn}`)
      .set(authHeader());

    expect(res.statusCode).toBe(200);
    expect(res.body.pet_id).toBe(petId);
    expect(res.body.starts_on).toBe(startsOn);
    expect(res.body.ends_on).toBe(endsOn);
    expect(res.body.before_month).toEqual({ items: [] });
    expect(Array.isArray(res.body.days)).toBe(true);
    expect(res.body.days.length).toBe(28);
    expect(res.body.as_of).toMatchObject({ date: today, timezone: 'UTC' });
    expect(res.body.as_of.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.body.days.some((day) => day.date === res.body.as_of.date)).toBe(
      true,
    );
    expect(Array.isArray(res.body.planned_absence_overlays)).toBe(true);
  });

  it('GET view=month accepts an exact month before the legacy 70-day floor', async () => {
    const anchor = addCalendarDaysIso(today, -90);
    const [y, m] = anchor.split('-').map(Number);
    const monthStart = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const monthEnd = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const app = createTestApp(async (sql) => {
      if (sql.includes('FROM pets WHERE id')) {
        return { rows: [{ id: petId, user_id: userId, home_timezone: 'UTC' }] };
      }
      if (sql.includes('FROM pet_access')) {
        return { rows: [{ pet_id: petId, user_id: userId }] };
      }
      if (sql.includes('SELECT timezone FROM users')) {
        return { rows: [{ timezone: 'UTC' }] };
      }
      if (sql.includes('FROM care_items')) return { rows: [] };
      return { rows: [] };
    });

    const res = await request(app)
      .get(
        `/api/pets/${petId}/care-calendar?starts_on=${monthStart}&ends_on=${monthEnd}&view=month`,
      )
      .set(authHeader());

    expect(res.statusCode).toBe(200);
    expect(res.body.starts_on).toBe(monthStart);
    expect(res.body.ends_on).toBe(monthEnd);
    expect(res.body.account_today).toBe(today);
    expect(res.body.before_month).toEqual({ items: [] });
    expect(res.body.days.length).toBe(lastDay);
  });

  it('GET view=month rejects a non-exact calendar month', async () => {
    const app = createTestApp(async (sql) => {
      if (sql.includes('hasPetCapability') || sql.includes('FROM pets')) {
        return { rows: [{ id: petId }] };
      }
      if (sql.includes('SELECT timezone FROM users')) {
        return { rows: [{ timezone: 'UTC' }] };
      }
      return { rows: [] };
    });

    const monthStart = `${today.slice(0, 7)}-01`;
    const paddedEnd = addCalendarDaysIso(monthStart, 27);
    const res = await request(app)
      .get(
        `/api/pets/${petId}/care-calendar?starts_on=${monthStart}&ends_on=${paddedEnd}&view=month`,
      )
      .set(authHeader());

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('care_calendar_window_month_shape');
  });

  it('honours X-Care-As-Of in test env', async () => {
    const app = createTestApp(async (sql) => {
      if (sql.includes('FROM pets WHERE id')) {
        return { rows: [{ id: petId, user_id: userId, home_timezone: 'UTC' }] };
      }
      if (sql.includes('FROM pet_access')) {
        return { rows: [{ pet_id: petId, user_id: userId }] };
      }
      if (sql.includes('SELECT timezone FROM users')) {
        return { rows: [{ timezone: 'UTC' }] };
      }
      if (sql.includes('FROM care_items')) return { rows: [] };
      return { rows: [] };
    });

    const res = await request(app)
      .get(`/api/pets/${petId}/care-calendar?starts_on=${startsOn}&ends_on=${endsOn}`)
      .set(authHeader())
      .set('X-Care-As-Of', '2025-06-15T09:00');

    expect(res.statusCode).toBe(200);
    expect(res.body.as_of.date).toBe('2025-06-15');
  });
});
/**
 * Real-DB visibility matrix for the care-calendar planned-absence overlay
 * (D-CAL-010 / CARE-CALENDAR-R-017). The rules live in SQL, so the mock-pool
 * unit tests in careCalendarOverlay.test.js cannot prove them.
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { addCalendarDaysIso } from '../../lib/calendarDate.js';
import { loadPlannedAbsenceOverlays } from '../../lib/care/calendar/loadPlannedAbsenceOverlays.js';
import { CO_PARENT_ROLE } from '../../lib/petAccess.js';
import { createAppPool } from '../../lib/db/createPool.js';

/** Overlay SQL compares guest handover against "today" in the absence timezone (UTC here). */
function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

async function insertUser(pool, label) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name)
     VALUES ($1, $2, 'hash', $3, 'Overlay')`,
    [id, `overlay-${label}-${id}@example.com`, label],
  );
  return id;
}

async function insertAbsence(pool, { userId, petId, startsOn, endsOn, title, status = 'active' }) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO planned_absences (id, user_id, starts_on, ends_on, status, title, timezone)
     VALUES ($1, $2, $3, $4, $5, $6, 'UTC')`,
    [id, userId, startsOn, endsOn, status, title],
  );
  await pool.query(
    `INSERT INTO planned_absence_pets (planned_absence_id, pet_id) VALUES ($1, $2)`,
    [id, petId],
  );
  return id;
}

async function insertGuestGrant(pool, { absenceId, petId, granteeId, grantedById, status = 'active' }) {
  await pool.query(
    `INSERT INTO planned_absence_guest_grants
       (id, planned_absence_id, pet_id, grantee_user_id, granted_by_user_id, status)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [randomUUID(), absenceId, petId, granteeId, grantedById, status],
  );
}

describe('care calendar planned-absence overlay visibility matrix (real DB)', () => {
  const pool = createAppPool();
  const ids = {};

  const today = utcToday();
  const d = (offset) => addCalendarDaysIso(today, offset);
  const windowStart = d(-10);
  const windowEnd = d(30);

  beforeAll(async () => {
    ids.declarer = await insertUser(pool, 'declarer');
    ids.coParent = await insertUser(pool, 'coparent');
    ids.outsider = await insertUser(pool, 'outsider');
    ids.guest = await insertUser(pool, 'guest');
    ids.pet = randomUUID();
    await pool.query(
      `INSERT INTO pets (id, user_id, name, species, home_timezone)
       VALUES ($1, $2, 'Overlay Pet', 'dog', 'UTC')`,
      [ids.pet, ids.declarer],
    );
    await pool.query(
      `INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, $4)`,
      [randomUUID(), ids.pet, ids.coParent, CO_PARENT_ROLE],
    );

    // Active absence that contains today: visible to guest in handover.
    ids.current = await insertAbsence(pool, {
      userId: ids.declarer,
      petId: ids.pet,
      startsOn: d(-5),
      endsOn: d(5),
      title: 'Trip Alpha',
    });
    // Future absence: guest grant exists but today is outside the handover.
    ids.future = await insertAbsence(pool, {
      userId: ids.declarer,
      petId: ids.pet,
      startsOn: d(20),
      endsOn: d(25),
      title: 'Later',
    });
    // Cancelled absence: hidden from everyone, even with a live grant.
    ids.cancelled = await insertAbsence(pool, {
      userId: ids.declarer,
      petId: ids.pet,
      startsOn: d(10),
      endsOn: d(12),
      title: 'Cancelled trip',
      status: 'cancelled',
    });

    await insertGuestGrant(pool, {
      absenceId: ids.current,
      petId: ids.pet,
      granteeId: ids.guest,
      grantedById: ids.declarer,
    });
    await insertGuestGrant(pool, {
      absenceId: ids.future,
      petId: ids.pet,
      granteeId: ids.guest,
      grantedById: ids.declarer,
    });
    await insertGuestGrant(pool, {
      absenceId: ids.cancelled,
      petId: ids.pet,
      granteeId: ids.guest,
      grantedById: ids.declarer,
    });
  });

  afterAll(async () => {
    if (ids.pet) {
      await pool.query(
        `DELETE FROM planned_absence_guest_grants WHERE pet_id = $1`,
        [ids.pet],
      );
      await pool.query(`DELETE FROM planned_absence_pets WHERE pet_id = $1`, [ids.pet]);
      await pool.query(
        `DELETE FROM planned_absences WHERE id = ANY($1::uuid[])`,
        [[ids.current, ids.future, ids.cancelled].filter(Boolean)],
      );
      await pool.query(`DELETE FROM pet_access WHERE pet_id = $1`, [ids.pet]);
      await pool.query(`DELETE FROM pets WHERE id = $1`, [ids.pet]);
    }
    const userIds = [ids.declarer, ids.coParent, ids.outsider, ids.guest].filter(Boolean);
    if (userIds.length) {
      await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [userIds]);
    }
    await pool.end();
  });

  const load = (viewer, start = windowStart, end = windowEnd) =>
    loadPlannedAbsenceOverlays(pool, ids.pet, viewer, start, end);

  it('declarer sees own active absences with title and away-plan access, never the cancelled one', async () => {
    const overlays = await load(ids.declarer);
    const byId = new Map(overlays.map((o) => [o.absence_id, o]));

    expect(byId.has(ids.cancelled)).toBe(false);
    expect(byId.get(ids.current)).toMatchObject({
      declarer_is_viewer: true,
      can_open_away_plan: true,
      title: 'Trip Alpha',
    });
    expect(byId.get(ids.future)).toMatchObject({
      declarer_is_viewer: true,
      can_open_away_plan: true,
      title: 'Later',
    });
    expect(byId.get(ids.current)).not.toHaveProperty('declarer_display_name');
  });

  it('Full-access co-parent sees the declarer absences with declarer name and away-plan access', async () => {
    const overlays = await load(ids.coParent);
    const byId = new Map(overlays.map((o) => [o.absence_id, o]));

    expect(byId.has(ids.cancelled)).toBe(false);
    expect(byId.get(ids.current)).toMatchObject({
      declarer_is_viewer: false,
      can_open_away_plan: true,
      title: 'Trip Alpha',
    });
    expect(byId.get(ids.future)).toMatchObject({ declarer_is_viewer: false });
    expect(byId.get(ids.current).declarer_display_name).toBeTruthy();
  });

  it('outsider with no pet access sees no overlays', async () => {
    expect(await load(ids.outsider)).toEqual([]);
  });

  it('guest with an active grant sees the in-handover absence only, with no title, name or away-plan access', async () => {
    const overlays = await load(ids.guest);

    expect(overlays.map((o) => o.absence_id)).toEqual([ids.current]);
    expect(overlays[0]).toMatchObject({
      declarer_is_viewer: false,
      can_open_away_plan: false,
    });
    expect(overlays[0]).not.toHaveProperty('title');
    expect(overlays[0]).not.toHaveProperty('declarer_display_name');
  });

  it('guest grant on an absence whose handover is not yet active is omitted', async () => {
    const overlays = await load(ids.guest);
    expect(overlays.map((o) => o.absence_id)).not.toContain(ids.future);
  });

  it('a revoked guest grant removes the guest overlay', async () => {
    await pool.query(
      `UPDATE planned_absence_guest_grants SET status = 'revoked', revoked_at = now()
       WHERE planned_absence_id = $1 AND grantee_user_id = $2`,
      [ids.current, ids.guest],
    );
    try {
      expect(await load(ids.guest)).toEqual([]);
    } finally {
      await pool.query(
        `UPDATE planned_absence_guest_grants SET status = 'active', revoked_at = NULL
         WHERE planned_absence_id = $1 AND grantee_user_id = $2`,
        [ids.current, ids.guest],
      );
    }
  });

  it('clips overlays to a narrow request window', async () => {
    const overlays = await load(ids.declarer, d(3), d(7));

    expect(overlays.map((o) => o.absence_id)).toEqual([ids.current]);
    expect(overlays[0]).toMatchObject({
      starts_on: d(-5),
      ends_on: d(5),
      overlay_starts_on: d(3),
      overlay_ends_on: d(5),
    });
  });
});

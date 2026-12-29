/**
 * Care Item access matrix (PEOPLE-CARE-TEAM-R-053; care-detail-editing AC-06, AC-11).
 *
 * Managers: owner, co-parent, household Full access. Everyone else with a grant
 * logs care: household Can log care, care-only share, absence guest, foster.
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';

import {
  careApi,
  createOwner,
  invariantViolations,
  occurrenceRows,
  openStrictHarness,
  removeOwner,
} from './helpers/careHarness.js';

const NOTE = 'Hide the pill in cheese';
const DAY1 = '2027-01-06T09:00';
const LATE = '2027-01-12T09:00';

let harness;
let pool;
let owner;
let householdId;
const people = {};

/** API client for another person on the owner's pet. */
const as = (name) => careApi(harness.app, { ...people[name], petId: owner.petId });

const share = (userId, role) => pool.query(
  'INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, $4)',
  [randomUUID(), owner.petId, userId, role],
);
const joinHousehold = (userId, tier) => pool.query(
  'INSERT INTO household_members (household_id, user_id, access_tier) VALUES ($1, $2, $3)',
  [householdId, userId, tier],
);
async function absenceGuest(userId, { from = -1, to = 1 } = {}) {
  const absenceId = randomUUID();
  await pool.query(
    `INSERT INTO planned_absences (id, user_id, starts_on, ends_on)
     VALUES ($1, $2, CURRENT_DATE + $3::int, CURRENT_DATE + $4::int)`,
    [absenceId, owner.userId, from, to],
  );
  await pool.query(
    `INSERT INTO planned_absence_guest_grants
       (id, planned_absence_id, pet_id, grantee_user_id, granted_by_user_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), absenceId, owner.petId, userId, owner.userId],
  );
  return absenceId;
}

const MANAGERS = ['owner', 'coParent', 'fullAccess'];
const LOGGERS = ['householdLogger', 'careShare', 'absenceGuest', 'foster'];
const NO_ACCESS = ['stranger', 'expiredGuest', 'revokedShare'];

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool, { timeZone: 'UTC' });
  people.owner = owner;
  for (const name of [...MANAGERS, ...LOGGERS, ...NO_ACCESS, 'overlap']) {
    if (name !== 'owner') people[name] = await createOwner(pool);
  }
  householdId = randomUUID();
  await pool.query("INSERT INTO households (id, name) VALUES ($1, 'Home')", [householdId]);
  await pool.query('INSERT INTO household_pets (household_id, pet_id) VALUES ($1, $2)', [householdId, owner.petId]);
  await share(people.coParent.userId, 'co_parent');
  await joinHousehold(people.fullAccess.userId, 'full_access');
  await joinHousehold(people.householdLogger.userId, 'can_log_care');
  await share(people.careShare.userId, 'carer');
  await absenceGuest(people.absenceGuest.userId);
  await share(people.foster.userId, 'foster');
  await absenceGuest(people.expiredGuest.userId, { from: -9, to: -3 });
  await share(people.revokedShare.userId, 'carer');
  await pool.query('DELETE FROM pet_access WHERE user_id = $1', [people.revokedShare.userId]);
}, 60000);

afterAll(async () => {
  if (!pool) return;
  await pool.query('DELETE FROM weight_entries WHERE pet_id = $1', [owner.petId]);
  await pool.query('DELETE FROM planned_absences WHERE user_id = $1', [owner.userId]);
  await pool.query('DELETE FROM households WHERE id = $1', [householdId]);
  for (const person of Object.values(people).reverse()) await removeOwner(pool, person);
  await pool.end();
});

const WEEKLY = {
  name: 'Weekly dose',
  notes: NOTE,
  care_family: 'medication',
  frequency: 'weekly',
  recurrence_anchor: 'from_due_date',
  start_date: '2027-01-06',
  next_due_date: '2027-01-06',
};

async function weekly(extra = {}) {
  const res = await as('owner').at(DAY1).create({ ...WEEKLY, ...extra });
  expect(res.statusCode).toBe(201);
  return { id: res.body.id, first: res.body.open_occurrences[0].id };
}

const snapshot = async (id) => ({
  item: (await pool.query('SELECT * FROM care_items WHERE id = $1', [id])).rows[0],
  rows: await occurrenceRows(pool, id),
});

const settingsEdit = async (item) => ({
  fields: { care_importance: 'essential' },
  version: (await as('owner').at(DAY1).get(item.id)).body.version,
});

/** Every management request, on an item the owner created. */
const MANAGEMENT = {
  edit: (api, item) => api.put(item.id, { ...WEEKLY, name: 'Renamed' }),
  'preview settings': async (api, item) => api.previewSettings(item.id, await settingsEdit(item)),
  'save settings': async (api, item) => api.settings(item.id, await settingsEdit(item)),
  move: (api, item) => api.reschedule(item.id, item.first, { scheduled_date: '2027-01-08' }),
  'move the series': (api, item) => api.reschedule(item.id, item.first, {
    scheduled_date: '2027-01-08', scope: 'following',
  }),
  plan: (api, item) => api.plan(item.id, { scheduled_date: '2027-01-10' }),
  pause: (api, item) => api.postpone(item.id, {}),
  postpone: (api, item) => api.postpone(item.id, { until: '2027-01-20' }),
  'change the cadence': (api, item) => api.adjustCadence(item.id, {
    effective_from: '2027-01-06', frequency: 'daily',
  }),
};

describe('people who log care', () => {
  it.each(LOGGERS)('%s cannot manage an item, and nothing changes', async (name) => {
    const item = await weekly();
    const before = await snapshot(item.id);
    for (const [action, run] of Object.entries(MANAGEMENT)) {
      const res = await run(as(name).at(DAY1), item);
      expect([action, res.statusCode, res.body.code]).toEqual([action, 403, 'item_management_required']);
    }
    const created = await as(name).at(DAY1).create({ ...WEEKLY });
    expect([created.statusCode, created.body.code]).toEqual([403, 'item_management_required']);
    const deleted = await as(name).at(DAY1).remove(item.id);
    expect([deleted.statusCode, deleted.body.code]).toEqual([403, 'owner_only']);
    const closed = await as(name).at(DAY1).close(item.id);
    expect(closed.statusCode).toBe(403);
    expect(await snapshot(item.id)).toEqual(before);

    await as('owner').at(DAY1).postpone(item.id, {});
    const resumed = await as(name).at(DAY1).resume(item.id, {});
    expect([resumed.statusCode, resumed.body.code]).toEqual([403, 'item_management_required']);
  });

  it.each(LOGGERS)('%s records, skips and undoes their own care, with and without a token', async (name) => {
    const item = await weekly();
    const api = as(name).at(DAY1);
    const done = await api.complete(item.id, item.first, { notes: 'Took it well' });
    expect(done.statusCode).toBe(200);
    expect(JSON.stringify(done.body)).not.toContain(NOTE);
    expect((await api.undo(item.id, { undo_token: done.body.undo_token })).statusCode).toBe(200);

    expect((await api.complete(item.id, item.first)).statusCode).toBe(200);
    expect((await api.undo(item.id)).statusCode).toBe(200);

    expect((await api.complete(item.id, item.first)).statusCode).toBe(200);
    expect((await api.undoOccurrence(item.id, item.first)).statusCode).toBe(200);

    expect((await api.skip(item.id, item.first)).statusCode).toBe(200);
    expect((await api.undo(item.id)).statusCode).toBe(200);
    expect((await occurrenceRows(pool, item.id))[0].status).toBe('pending');
    expect(await invariantViolations(pool, item.id)).toEqual([]);
  });

  it.each(LOGGERS)("%s cannot undo or correct someone else's work", async (name) => {
    const item = await weekly();
    const moved = await as('owner').at(DAY1).reschedule(item.id, item.first, { scheduled_date: '2027-01-08' });
    const api = as(name).at('2027-01-09T09:00');
    for (const body of [{}, { undo_token: moved.body.undo_token }]) {
      const res = await api.undo(item.id, body);
      expect([res.statusCode, res.body.code]).toEqual([403, 'undo_not_allowed']);
    }
    const done = await as('owner').at('2027-01-09T09:00').complete(item.id, item.first);
    expect(done.statusCode).toBe(200);
    const before = await snapshot(item.id);
    for (const attempt of [
      () => api.undo(item.id),
      () => api.undo(item.id, { undo_token: done.body.undo_token }),
      () => api.undoOccurrence(item.id, item.first),
      () => api.patchOccurrence(item.id, item.first, { completed_on: '2027-01-08' }),
    ]) {
      const res = await attempt();
      expect(res.statusCode).toBe(403);
    }
    expect(await snapshot(item.id)).toEqual(before);
  });

  it.each(LOGGERS)('%s cannot choose what happens to the next date; the dose can then be recorded', async (name) => {
    const item = await weekly({ late_completion_choice: 'skip_next' });
    const api = as(name).at(LATE);
    const before = await snapshot(item.id);
    for (const body of [
      { next_choice: 'keep' },
      { remember_choice: true },
      { next_choice: 'shift_following', remember_choice: true },
    ]) {
      const res = await api.complete(item.id, item.first, body);
      expect([res.statusCode, res.body.code]).toEqual([403, 'late_choice_not_allowed']);
    }
    expect(await snapshot(item.id)).toEqual(before);

    const done = await api.complete(item.id, item.first, { completed_on: '2027-01-07' });
    expect([done.statusCode, done.body.next_due_date]).toEqual([200, '2027-01-13']);

    const refused = await api.patchOccurrence(item.id, item.first, {
      completed_on: '2027-01-12', next_choice: 'keep',
    });
    expect([refused.statusCode, refused.body.code]).toEqual([403, 'late_choice_not_allowed']);
    // Their own record: the saved rule runs again and skips the 13th.
    const corrected = await api.patchOccurrence(item.id, item.first, { completed_on: '2027-01-12' });
    expect([corrected.statusCode, corrected.body.next_due_date]).toEqual([200, '2027-01-20']);
    const { item: row } = await snapshot(item.id);
    expect(row.late_completion_choice).toBe('skip_next');
  });

  it.each(LOGGERS)('%s never reads item Notes', async (name) => {
    const item = await weekly();
    const api = as(name).at(DAY1);
    const read = await api.get(item.id);
    expect(read.statusCode).toBe(200);
    expect(read.body).toMatchObject({
      notes: '', permissions: { can_manage: false, can_close: false, can_delete: false },
    });
    const list = await api.list();
    expect(list.body.map((e) => e.id)).toContain(item.id);
    const csv = await api.exportCsv();
    expect(csv.text).toContain(item.id);
    const date = await api.occurrence(item.id, item.first);
    for (const text of [JSON.stringify(list.body), csv.text, JSON.stringify(date.body)]) {
      expect(text).not.toContain(NOTE);
    }
  });

  it.each(LOGGERS)('%s still logs weight, vet visits and health issues', async (name) => {
    const post = (path, body) => request(harness.app).post(path)
      .set('Authorization', `Bearer ${people[name].token}`).set('X-Care-As-Of', DAY1).send(body);
    const weighIn = await as('owner').at(DAY1).create({
      name: 'Weigh-in', care_family: 'weight_monitoring', frequency: 'monthly',
      recurrence_anchor: 'from_due_date', next_due_date: '2027-01-06',
    });
    const occId = weighIn.body.open_occurrences[0].id;
    const path = `/api/pets/${owner.petId}/care-rhythms/${weighIn.body.id}/occurrences/${occId}/complete-weight`;
    const weight = { weight: 12.4, unit: 'kg', date: '2027-01-06', completed_on: '2027-01-06' };
    const saved = await post(path, weight);
    expect(saved.statusCode).toBe(201);
    expect((await as(name).at(DAY1).undo(weighIn.body.id)).statusCode).toBe(200);

    const visit = await post(`/api/pets/${owner.petId}/vet-visits`, {
      visited_on: '2026-12-01',
    });
    expect(visit.statusCode).toBe(201);
    const issue = await post('/api/health-issues', { pet_id: owner.petId, title: 'Itchy ear' });
    expect(issue.statusCode).toBe(201);
  });
});

describe('people who manage care', () => {
  it.each(MANAGERS)('%s can run every management action and read Notes', async (name) => {
    for (const [action, run] of Object.entries(MANAGEMENT)) {
      const item = await weekly();
      const res = await run(as(name).at(DAY1), item);
      expect([action, res.statusCode < 300]).toEqual([action, true]);
    }
    const created = await as(name).at(DAY1).create({ ...WEEKLY });
    expect(created.statusCode).toBe(201);
    expect(created.body).toMatchObject({
      notes: NOTE,
      permissions: { can_manage: true, can_close: name === 'owner', can_delete: name === 'owner' },
    });
    expect((await as(name).at(DAY1).exportCsv()).text).toContain(NOTE);
  });

  it.each(MANAGERS)("%s undoes a logger's record, and chooses the next date", async (name) => {
    const item = await weekly();
    expect((await as('careShare').at(DAY1).complete(item.id, item.first)).statusCode).toBe(200);
    expect((await as(name).at(DAY1).undo(item.id)).statusCode).toBe(200);
    const res = await as(name).at(LATE).complete(item.id, item.first, {
      next_choice: 'skip_next', remember_choice: true,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.next_due_date).toBe('2027-01-20');
  });
});

describe('what a client is told it may do', () => {
  const petFor = (name, path) => request(harness.app).get(path)
    .set('Authorization', `Bearer ${people[name].token}`);

  it.each([...MANAGERS, ...LOGGERS])('%s sees the care-item permission on the pet', async (name) => {
    const expected = MANAGERS.includes(name);
    const all = await petFor(name, '/api/pets/all');
    // The home list has no household or absence pets; the pet itself does.
    for (const pet of all.body.filter((p) => p.id === owner.petId)) {
      expect(pet.can_manage_care_items).toBe(expected);
    }
    const one = await petFor(name, `/api/pets/${owner.petId}`);
    expect(one.body.can_manage_care_items).toBe(expected);
  });

  it('offers Undo and a new completion date to the person who logged, and to managers', async () => {
    const item = await weekly();
    const seenBy = async (name) => (await as(name).at(DAY1).occurrence(item.id, item.first)).body.permissions;
    expect(await seenBy('careShare')).toEqual({ can_undo_last_action: false, can_change_completed_on: false });
    expect((await as('careShare').at(DAY1).complete(item.id, item.first)).statusCode).toBe(200);
    const yes = { can_undo_last_action: true, can_change_completed_on: true };
    const no = { can_undo_last_action: false, can_change_completed_on: false };
    expect(await seenBy('careShare')).toEqual(yes);
    expect(await seenBy('coParent')).toEqual(yes);
    expect(await seenBy('foster')).toEqual(no);
  });

  it('still offers Undo when the last completion finished the care', async () => {
    const item = await weekly({ repeat_end_date: '2027-01-06' });
    expect((await as('careShare').at(DAY1).complete(item.id, item.first)).statusCode).toBe(200);
    const { body } = await as('careShare').at(DAY1).occurrence(item.id, item.first);
    expect(body.entry.status).toBe('closed');
    expect(body.last_action).toEqual({ type: 'completed', occurrence_id: item.first });
    expect(body.permissions.can_undo_last_action).toBe(true);
    expect((await as('careShare').at(DAY1).undo(item.id)).statusCode).toBe(200);
  });
});

describe('documents', () => {
  const documents = (name, itemId) => {
    const send = (method, path = '') => request(harness.app)[method](
      `/api/health-entries/${itemId}/photos${path}`,
    ).set('Authorization', `Bearer ${people[name].token}`);
    return {
      list: () => send('get'),
      add: (occurrenceId) => send('post').send({
        url: '/uploads/note.pdf', health_occurrence_id: occurrenceId,
      }),
      remove: (fileId) => send('delete', `/${fileId}`),
    };
  };
  const stored = async (itemId) => (await pool.query(
    'SELECT id FROM health_event_photos WHERE health_entry_id = $1 ORDER BY id', [itemId],
  )).rows.map((row) => row.id);
  /** An item carrying one file of its own and one on a date. */
  async function withFiles() {
    const item = await weekly();
    const onItem = await documents('owner', item.id).add();
    const onDate = await documents('owner', item.id).add(item.first);
    expect([onItem.statusCode, onDate.statusCode]).toEqual([201, 201]);
    return { ...item, onItem: onItem.body.id, onDate: onDate.body.id };
  }

  it.each(MANAGERS)('%s adds and deletes files on the item and on a date', async (name) => {
    const item = await withFiles();
    const api = documents(name, item.id);
    for (const occurrenceId of [undefined, item.first]) {
      const added = await api.add(occurrenceId);
      expect(added.statusCode).toBe(201);
      expect((await api.remove(added.body.id)).statusCode).toBe(200);
    }
    expect((await api.remove(item.onItem)).statusCode).toBe(200);
    expect((await api.remove(item.onDate)).statusCode).toBe(200);
    expect(await stored(item.id)).toEqual([]);
  });

  it.each(LOGGERS)('%s changes files on a date, not on the item', async (name) => {
    const item = await withFiles();
    const api = documents(name, item.id);
    const before = await stored(item.id);
    for (const res of [await api.add(), await api.remove(item.onItem)]) {
      expect([res.statusCode, res.body.code]).toEqual([403, 'item_management_required']);
    }
    expect(await stored(item.id)).toEqual(before);
    expect((await api.list()).body).toHaveLength(2);

    const added = await api.add(item.first);
    expect(added.statusCode).toBe(201);
    expect((await api.remove(added.body.id)).statusCode).toBe(200);
    expect((await api.remove(item.onDate)).statusCode).toBe(200);
    expect(await stored(item.id)).toEqual([item.onItem]);
  });

  it('refuses a logger whose file moves to the item while they delete it', async () => {
    const item = await withFiles();
    const client = await pool.connect();
    let pending;
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE health_event_photos SET health_occurrence_id = NULL WHERE id = $1', [item.onDate],
      );
      pending = documents('careShare', item.id).remove(item.onDate).then((res) => res);
      const blockedByUs = async () => (await pool.query(
        'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [client.processID],
      )).rows.length > 0;
      const deadline = Date.now() + 3000;
      while (!(await blockedByUs())) {
        if (Date.now() > deadline) throw new Error('the delete never waited for the date removal');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await client.query('COMMIT');
      expect((await pending).statusCode).toBe(403);
    } finally {
      await client.query('ROLLBACK'); // no-op once committed
      client.release();
      await pending;
    }
    expect(await stored(item.id)).toContain(item.onDate);
  });

  it.each(NO_ACCESS)('%s can neither read nor change files', async (name) => {
    const item = await withFiles();
    const api = documents(name, item.id);
    const before = await stored(item.id);
    for (const res of [
      await api.list(), await api.add(), await api.add(item.first),
      await api.remove(item.onItem), await api.remove(item.onDate),
    ]) {
      expect(res.statusCode).toBe(404);
    }
    expect(await stored(item.id)).toEqual(before);
  });
});

describe('Delete care', () => {
  it('only the owner deletes, and never closed care', async () => {
    const item = await weekly();
    for (const name of ['coParent', 'fullAccess']) {
      const res = await as(name).remove(item.id);
      expect([res.statusCode, res.body.code]).toEqual([403, 'owner_only']);
    }
    const closed = await weekly();
    expect((await as('owner').at(DAY1).close(closed.id)).statusCode).toBe(200);
    const refused = await as('owner').remove(closed.id);
    expect([refused.statusCode, refused.body.code]).toEqual([409, 'care_item_closed']);
    expect((await as('owner').get(closed.id)).body.permissions.can_delete).toBe(false);
    expect((await as('owner').remove(item.id)).statusCode).toBe(200);
    expect((await as('owner').get(item.id)).statusCode).toBe(404);
  });
});

describe('ended and overlapping grants', () => {
  it.each(NO_ACCESS)('%s gets nothing', async (name) => {
    const item = await weekly();
    const api = as(name).at(DAY1);
    const before = await snapshot(item.id);
    for (const attempt of [
      () => api.get(item.id),
      () => api.complete(item.id, item.first),
      () => api.undo(item.id),
      () => api.remove(item.id),
      ...Object.values(MANAGEMENT).map((run) => () => run(api, item)),
    ]) {
      expect((await attempt()).statusCode).toBe(404);
    }
    expect((await api.create({ ...WEEKLY })).statusCode).toBe(403);
    expect((await api.exportCsv()).text).not.toContain(item.id);
    expect(await snapshot(item.id)).toEqual(before);
  });

  it('uses the grant that remains when another one ends', async () => {
    const item = await weekly();
    const { userId } = people.overlap;
    const api = as('overlap').at(DAY1);
    await joinHousehold(userId, 'full_access');
    await absenceGuest(userId);
    const moved = await api.reschedule(item.id, item.first, { scheduled_date: '2027-01-08' });
    expect(moved.statusCode).toBe(200);
    expect((await api.get(item.id)).body.permissions.can_manage).toBe(true);

    await pool.query('DELETE FROM household_members WHERE user_id = $1', [userId]);
    const undo = await api.undo(item.id, { undo_token: moved.body.undo_token });
    expect([undo.statusCode, undo.body.code]).toEqual([403, 'undo_not_allowed']);
    expect((await api.get(item.id)).body).toMatchObject({ notes: '', permissions: { can_manage: false } });
    expect((await api.complete(item.id, item.first)).statusCode).toBe(200);

    await pool.query(
      "UPDATE planned_absence_guest_grants SET status = 'revoked', revoked_at = NOW() WHERE grantee_user_id = $1",
      [userId],
    );
    expect((await api.undo(item.id)).statusCode).toBe(404);
    expect((await api.get(item.id)).statusCode).toBe(404);
  });
});

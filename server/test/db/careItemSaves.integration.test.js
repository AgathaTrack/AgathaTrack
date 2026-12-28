/**
 * Versioned full saves and partial saves (CARE-SCHEDULE-MANAGEMENT-R-015; care-detail-editing AC-01, AC-09).
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import {
  careApi, createOwner, occurrenceRows, openStrictHarness, removeOwner,
} from './helpers/careHarness.js';

const DAY1 = '2027-01-06T09:00';
const base = {
  name: 'Tablet', care_family: 'medication', frequency: 'weekly', next_due_date: '2027-01-06', notes: 'With food', remind_days_before: 1,
};

let harness;
let pool;
let owner;
let logger;
let api;

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool);
  logger = await createOwner(pool);
  await pool.query(
    "INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, 'carer')",
    [randomUUID(), owner.petId, logger.userId],
  );
  api = careApi(harness.app, owner).at(DAY1);
}, 30000);

afterAll(async () => {
  if (!harness?.pool) return;
  await pool.query('DELETE FROM pet_access WHERE pet_id = $1', [owner.petId]);
  await removeOwner(pool, logger);
  await removeOwner(pool, owner);
  await pool.end();
});

async function created(overrides = {}) {
  const res = await api.create({ start_date: '2027-01-06', ...base, ...overrides });
  expect(res.statusCode).toBe(201);
  return (await api.get(res.body.id)).body;
}
const read = async (id) => (await api.get(id)).body;
const firstOpen = (item) => item.open_occurrences[0].id;

describe('partial save', () => {
  it('writes only what was sent, and clears notes', async () => {
    const item = await created();
    const rows = await occurrenceRows(pool, item.id);
    const res = await api.patch(item.id, { name: '  Heart tablet ', notes: '' }, item.field_versions);
    expect(res.statusCode).toBe(200);
    const after = await read(item.id);
    expect(after).toEqual({
      ...item,
      name: 'Heart tablet',
      notes: '',
      updated_at: after.updated_at,
      version: after.version,
      field_versions: after.field_versions,
    });
    expect(after.field_versions.remind_days_before).toBe(item.field_versions.remind_days_before);
    expect(await occurrenceRows(pool, item.id)).toEqual(rows);
  });

  it('survives a dose recorded and a date moved since the screen opened', async () => {
    const item = await created();
    expect((await api.complete(item.id, firstOpen(item))).statusCode).toBe(200);
    const next = await read(item.id);
    expect((await api.reschedule(item.id, firstOpen(next), { scheduled_date: '2027-01-14' })).statusCode).toBe(200);
    const res = await api.patch(item.id, { name: 'Renamed' }, item.field_versions);
    expect(res.statusCode).toBe(200);
    expect([res.body.entry.name, res.body.entry.next_due_date]).toEqual(['Renamed', '2027-01-14']);
    expect((await occurrenceRows(pool, item.id)).filter((r) => r.status === 'completed')).toHaveLength(1);
  });

  it('refuses both fields when one was changed by someone else', async () => {
    const item = await created();
    expect((await api.patch(item.id, { notes: 'Newer' }, item.field_versions)).statusCode).toBe(200);
    const res = await api.patch(item.id, { name: 'Mine', notes: 'Mine' }, item.field_versions);
    expect([res.statusCode, res.body.code, res.body.fields]).toEqual([409, 'fields_changed', ['notes']]);
    const after = await read(item.id);
    expect([after.name, after.notes]).toEqual(['Tablet', 'Newer']);
  });

  it('answers a retried save without a second change', async () => {
    const item = await created();
    const send = () => api.patch(item.id, { name: 'Once' }, item.field_versions);
    const first = await send();
    const second = await send();
    expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
    expect(second.body.entry.updated_at).toBe(first.body.entry.updated_at);
  });

  it('changes the reminder without touching dates', async () => {
    const item = await created();
    const res = await api.patch(item.id, { remind_days_before: 7 }, item.field_versions);
    expect(res.body.entry.remind_days_before).toBe(7);
    expect(res.body.entry.open_occurrences).toEqual(item.open_occurrences);
    expect(res.body.undo_token).toBeNull();
  });

  it.each([
    [{ name: ' ' }, 400, 'name_required'],
    [{ name: 5 }, 400, 'invalid_field'],
    [{ remind_days_before: null }, 400, 'invalid_reminder'],
    [{ remind_days_before: -1 }, 400, 'invalid_reminder'],
    [{ next_due_date: '2027-02-01' }, 400, 'unsupported_field'],
    [{ name: 'Fine', frequency: 'daily' }, 400, 'unsupported_field'],
    [{}, 400, 'fields_required'],
  ])('refuses %j', async (fields, status, code) => {
    const item = await created();
    const res = await api.patch(item.id, fields, item.field_versions);
    expect([res.statusCode, res.body.code]).toEqual([status, code]);
    expect((await read(item.id)).version).toBe(item.version);
  });

  it('care that was only recorded is finished, and stays as recorded (AC-02)', async () => {
    const res = await api.create({
      name: 'Rabies', care_family: 'vaccination', frequency: 'once', care_planning: 'unplanned', completed_on: '2027-01-05',
    });
    expect(res.statusCode).toBe(201);
    const item = await read(res.body.id);
    expect(item.status).toBe('closed');
    const refused = await api.patch(item.id, { name: 'Other' }, item.field_versions);
    expect([refused.statusCode, refused.body.code]).toEqual([409, 'care_item_closed']);
    expect(await read(item.id)).toEqual(item);
  });

  it('needs the version of each field', async () => {
    const item = await created();
    const res = await api.patch(item.id, { name: 'X' }, { notes: item.field_versions.notes });
    expect([res.statusCode, res.body.code]).toEqual([409, 'version_required']);
  });

  it('is for people who manage care, on open care', async () => {
    const item = await created();
    const loggerApi = careApi(harness.app, { ...logger, petId: owner.petId }).at(DAY1);
    expect((await loggerApi.patch(item.id, { name: 'X' }, item.field_versions)).statusCode).toBe(403);
    const seen = (await loggerApi.get(item.id)).body;
    expect([seen.version, seen.field_versions]).toEqual([undefined, undefined]);
    await api.close(item.id);
    expect((await api.patch(item.id, { name: 'X' }, item.field_versions)).body.code).toBe('care_item_closed');
  });
});

describe('full save', () => {
  it('renames recorded care without moving its start date, whatever the client sends', async () => {
    const item = await created();
    await api.complete(item.id, firstOpen(item));
    const before = await read(item.id);
    const res = await api.put(item.id, {
      ...base, name: 'Renamed', next_due_date: before.next_due_date, start_date: before.next_due_date,
    });
    expect(res.statusCode).toBe(200);
    for (const field of ['start_date', 'next_due_date', 'frequency', 'recurrence_anchor', 'open_occurrences', 'last_done']) {
      expect([field, res.body[field]]).toEqual([field, before[field]]);
    }
    expect(before.start_date).toBe('2027-01-06');
  });

  it('refuses a save without a version, or from a screen older than a date move', async () => {
    const item = await created();
    const missing = await api.rawPut(item.id, { ...base, name: 'Old app' });
    expect([missing.statusCode, missing.body.code]).toEqual([409, 'version_required']);
    await api.reschedule(item.id, firstOpen(item), { scheduled_date: '2027-01-08' });
    const stale = await api.rawPut(item.id, { ...base, name: 'Stale', version: item.version });
    expect([stale.statusCode, stale.body.code]).toEqual([409, 'care_item_changed']);
    const after = await read(item.id);
    expect([after.name, after.next_due_date]).toEqual(['Tablet', '2027-01-08']);
  });

  it('refuses a repeated save instead of applying it twice', async () => {
    const item = await created();
    const save = () => api.rawPut(item.id, { ...base, name: 'Once', version: item.version });
    expect((await save()).statusCode).toBe(200);
    expect((await save()).body.code).toBe('care_item_changed');
  });

  it('lets a date move name the version it was made against', async () => {
    const item = await created();
    await api.patch(item.id, { name: 'Newer' }, item.field_versions);
    const res = await api.reschedule(item.id, firstOpen(item), { scheduled_date: '2027-01-08', version: item.version });
    expect([res.statusCode, res.body.code]).toEqual([409, 'care_item_changed']);
  });
});

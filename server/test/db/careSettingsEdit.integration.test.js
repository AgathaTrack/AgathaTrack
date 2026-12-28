/**
 * Settings edits with a server preview (CARE-SCHEDULE-MANAGEMENT-R-018;
 * care-detail-editing AC-02, AC-03, AC-10).
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import {
  careApi, createOwner, invariantViolations, occurrenceRows, openStrictHarness, removeOwner,
} from './helpers/careHarness.js';

const BEFORE = '2027-01-05T09:00';

let harness;
let pool;
let owner;
let coParent;
let carer;

const as = (person, clock = BEFORE) => careApi(harness.app, { ...person, petId: owner.petId }).at(clock);

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool);
  coParent = await createOwner(pool);
  carer = await createOwner(pool);
  for (const [person, role] of [[coParent, 'co_parent'], [carer, 'carer']]) {
    await pool.query(
      'INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, $4)',
      [randomUUID(), owner.petId, person.userId, role],
    );
  }
}, 30000);

afterAll(async () => {
  if (!harness?.pool) return;
  await pool.query('DELETE FROM pet_access WHERE pet_id = $1', [owner.petId]);
  await removeOwner(pool, carer);
  await removeOwner(pool, coParent);
  await removeOwner(pool, owner);
  await pool.end();
});

async function created(overrides = {}, clock = BEFORE) {
  const res = await as(owner, clock).create({
    name: 'Tablet', care_family: 'medication', frequency: 'weekly', next_due_date: '2027-01-06', ...overrides,
  });
  expect(res.statusCode).toBe(201);
  return res.body;
}

const snapshot = async (id) => ({
  item: (await pool.query('SELECT * FROM care_items WHERE id = $1', [id])).rows[0],
  rows: await occurrenceRows(pool, id),
  events: (await pool.query('SELECT id FROM care_schedule_events WHERE health_entry_id = $1 ORDER BY id', [id])).rows,
});

const day = (date, extra = {}) => ({ date, times: [], estimated: false, ...extra });
const estimated = (date) => day(date, { estimated: true });
const open = (item) => item.open_occurrences.map((o) => [o.scheduled_date, o.scheduled_time ?? null].filter(Boolean).join(' '));

/** Preview, then save exactly what was previewed. */
async function edited(item, fields, { person = owner, clock = BEFORE } = {}) {
  const api = as(person, clock);
  const preview = await api.previewSettings(item.id, { fields, version: item.version });
  expect(preview.body.code).toBeUndefined();
  expect(preview.statusCode).toBe(200);
  const saved = await api.settings(item.id, {
    fields, version: preview.body.version, preview_token: preview.body.preview_token,
  });
  expect(saved.body.code).toBeUndefined();
  expect(saved.statusCode).toBe(200);
  expect(await invariantViolations(pool, item.id)).toEqual([]);
  return { preview: preview.body, item: saved.body };
}

describe('schedule preview and save', () => {
  it('previews without saving anything', async () => {
    const item = await created();
    const before = await snapshot(item.id);
    const res = await as(owner).previewSettings(item.id, {
      fields: { frequency: 'daily', frequency_interval: 3 }, version: item.version,
    });
    expect(res.body).toMatchObject({
      previous_dates: [day('2027-01-06'), day('2027-01-13')],
      dates: [day('2027-01-06'), day('2027-01-09')],
      closes_care: false,
    });
    expect(await snapshot(item.id)).toEqual(before);
  });

  it.each([
    ['cadence', { frequency: 'monthly' }, [day('2027-01-06'), day('2027-02-06')]],
    ["fixed to after it's done", { recurrence_anchor: 'from_completion' }, [day('2027-01-06'), estimated('2027-01-13')]],
    ['several times', { schedule_times: ['20:00', '08:00'] }, [
      day('2027-01-06', { times: ['08:00', '20:00'] }), day('2027-01-13', { times: ['08:00', '20:00'] }),
    ]],
    ['an end date', { repeat_end_date: '2027-01-10' }, [day('2027-01-06')]],
    ['no longer repeating', { frequency: 'once' }, [day('2027-01-06')]],
  ])('%s: the save gives the previewed dates', async (_, fields, expected) => {
    const item = await created();
    const out = await edited(item, fields);
    expect(out.preview.dates).toEqual(expected);
    expect(out.item.next_due_date).toBe(expected[0].date);
    // Preview again after the save: nothing left to change, same dates.
    const again = await as(owner).previewSettings(item.id, { fields, version: out.item.version });
    expect(again.body.dates).toEqual(expected);
    expect(again.body.previous_dates).toEqual(expected);
  });

  it('care that stops repeating keeps its next date, also after a recorded one', async () => {
    const item = await created();
    await as(owner).complete(item.id, item.open_occurrences[0].id);
    const current = (await as(owner).get(item.id)).body;
    expect(current.open_occurrences.map((o) => o.scheduled_date)).toEqual(['2027-01-13']);
    const { preview, item: after } = await edited(current, { frequency: 'once' });
    expect(preview).toMatchObject({ dates: [day('2027-01-13')], closes_care: false });
    expect(after).toMatchObject({ status: 'active', frequency: 'once' });
    expect(open(after)).toEqual(['2027-01-13']);
  });

  it('month end is clamped, not chained', async () => {
    const item = await created({ next_due_date: '2027-01-31' });
    const { preview } = await edited(item, { frequency: 'monthly' });
    expect(preview.dates).toEqual([day('2027-01-31'), day('2027-02-28')]);
  });

  it("uses the pet's day, not the server's", async () => {
    const pacific = await createOwner(pool, { timeZone: 'Pacific/Auckland' });
    try {
      const api = careApi(harness.app, pacific).at('2027-01-06T00:30');
      const item = (await api.create({
        care_family: 'medication', frequency: 'daily', next_due_date: '2027-01-06',
      })).body;
      const res = await api.previewSettings(item.id, { fields: { frequency_interval: 2 }, version: item.version });
      // In UTC it is still 5 January, and the date of the 6th would not have started.
      expect(res.body.dates).toEqual([day('2027-01-06'), day('2027-01-07')]);
    } finally {
      await removeOwner(pool, pacific);
    }
  });

  it.each([
    ['fixed', {}],
    ["after it's done", { care_family: 'parasite_prevention' }],
    ['one-time', { care_family: 'vaccination', frequency: 'once' }],
  ])('%s: a time can be set, changed and cleared', async (_, overrides) => {
    let item = await created(overrides);
    for (const [times, expected] of [[['08:00'], '2027-01-06 08:00'], [['09:30'], '2027-01-06 09:30'], [null, '2027-01-06']]) {
      ({ item } = await edited(item, { schedule_times: times }));
      expect(open(item)[0]).toBe(expected);
      expect(item.schedule_times ?? null).toEqual(times);
    }
  });

  it.each([
    ['the other dose moves', ['08:00', '21:00'], ['21:00']],
    ['the recorded dose moves', ['09:00', '20:00'], ['20:00']],
    ['both move', ['09:00', '21:00'], ['21:00']],
    ['only the other dose stays, moved', ['21:00'], ['21:00']],
    ['a dose is added', ['08:00', '12:00', '20:00'], ['12:00', '20:00']],
  ])('one-time care never asks again for a recorded dose: %s', async (_, times, left) => {
    const item = await created({ care_family: 'medication', frequency: 'once', schedule_times: ['08:00', '20:00'] });
    const morning = item.open_occurrences.find((o) => o.scheduled_time === '08:00').id;
    const clock = '2027-01-06T08:05';
    expect((await as(owner, clock).complete(item.id, morning)).statusCode).toBe(200);
    const current = (await as(owner, clock).get(item.id)).body;
    const { item: after } = await edited(current, { schedule_times: times }, { clock });
    expect(open(after)).toEqual(left.map((time) => `2027-01-06 ${time}`));
  });

  it('one-time care keeps one open date per time', async () => {
    let item = await created({ care_family: 'medication', frequency: 'once', schedule_times: ['08:00', '20:00'] });
    expect(open(item)).toEqual(['2027-01-06 08:00', '2027-01-06 20:00']);
    ({ item } = await edited(item, { schedule_times: ['08:00', '12:00', '21:00'] }));
    expect(open(item)).toEqual(['2027-01-06 08:00', '2027-01-06 12:00', '2027-01-06 21:00']);
    ({ item } = await edited(item, { schedule_times: null }));
    expect(open(item)).toEqual(['2027-01-06']);
  });

  it('refuses several times without a fixed schedule', async () => {
    const item = await created();
    const res = await as(owner).previewSettings(item.id, {
      fields: { recurrence_anchor: 'from_completion', schedule_times: ['08:00', '20:00'] }, version: item.version,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('times_require_fixed_schedule');
  });
});

describe('what is left out stays', () => {
  it('a details edit keeps the schedule, the dates and every other value', async () => {
    const item = await created({
      schedule_times: ['08:00'], repeat_end_date: '2027-03-01', late_completion_choice: null,
      notes: 'With food', provider_typed_name: 'Dr Vet', remind_days_before: 3, care_importance: 'optional',
    });
    const before = await snapshot(item.id);
    const { item: after } = await edited(item, { dosage: '5 mg' });
    const later = await snapshot(item.id);
    expect(after.dosage).toBe('5 mg');
    const ignore = { dosage: 0, updated_at: 0, care_blocks: 0 };
    expect({ ...later.item, ...ignore }).toEqual({ ...before.item, ...ignore });
    expect(later.events).toEqual(before.events);
    expect(open(after)).toEqual(open(item));
  });

  it('a new category keeps the schedule type', async () => {
    const item = await created();
    const { item: after } = await edited(item, {
      care_family: 'grooming', care_setting: 'home', care_importance: 'optional',
    });
    expect(after).toMatchObject({ care_family: 'grooming', recurrence_anchor: 'from_due_date' });
  });

  it('a provider is set and cleared only when asked', async () => {
    let item = await created({ provider_typed_name: 'Dr Vet' });
    ({ item } = await edited(item, { dosage: '1' }));
    expect(item.provider_typed_name).toBe('Dr Vet');
    ({ item } = await edited(item, { provider_contact_id: null, provider_typed_name: null }));
    expect(item.provider_typed_name ?? null).toBeNull();
  });
});

describe('guards', () => {
  it('closing the care needs the owner and their confirmation', async () => {
    const item = await created();
    const body = { fields: { repeat_end_date: '2027-01-05' }, version: item.version };
    const co = await as(coParent).previewSettings(item.id, body);
    expect(co.body).toMatchObject({ dates: [], closes_care: true, can_close: false, closure_confirmation: null });
    const refused = await as(coParent).settings(item.id, { ...body, preview_token: co.body.preview_token });
    expect(refused.body.code).toBe('closure_owner_only');

    const own = await as(owner).previewSettings(item.id, body);
    const save = { ...body, preview_token: own.body.preview_token };
    const before = await snapshot(item.id);
    expect((await as(owner).settings(item.id, save)).body.code).toBe('closure_confirmation_required');
    expect(await snapshot(item.id)).toEqual(before);
    // The confirmation belongs to this edit only.
    const other = await as(owner).settings(item.id, {
      ...save, fields: { repeat_end_date: '2027-01-04' }, closure_confirmation: own.body.closure_confirmation,
    });
    expect(other.statusCode).toBe(409);
    const closed = await as(owner).settings(item.id, { ...save, closure_confirmation: own.body.closure_confirmation });
    expect(closed.body.status).toBe('closed');
    expect((await as(owner).settings(item.id, { fields: { dosage: 'x' }, version: closed.body.version })).body.code)
      .toBe('care_item_closed');
  });

  it('a newer item or another effect refuses the save', async () => {
    const item = await created();
    const fields = { frequency: 'monthly' };
    const seen = await as(owner).previewSettings(item.id, { fields, version: item.version });
    const wrong = await as(owner).settings(item.id, { fields: { frequency: 'daily' }, version: item.version, preview_token: seen.body.preview_token });
    expect(wrong.statusCode).toBe(409);
    await as(coParent).reschedule(item.id, item.open_occurrences[0].id, { scheduled_date: '2027-01-08' });
    const before = await snapshot(item.id);
    const stale = await as(owner).settings(item.id, { fields, version: item.version, preview_token: seen.body.preview_token });
    expect(stale.body.code).toBe('care_item_changed');
    expect(await snapshot(item.id)).toEqual(before);
  });

  it('someone who can only log care, or has no access, changes nothing', async () => {
    const item = await created();
    const body = { fields: { frequency: 'daily' }, version: item.version };
    const stranger = await createOwner(pool);
    try {
      for (const [person, status] of [[carer, 403], [stranger, 404]]) {
        expect((await as(person).previewSettings(item.id, body)).statusCode).toBe(status);
        expect((await as(person).settings(item.id, body)).statusCode).toBe(status);
      }
    } finally {
      await removeOwner(pool, stranger);
    }
  });

  it.each([
    [{ fields: {} }, 'fields_required'],
    [{ fields: { name: 'x' } }, 'unsupported_field'],
    [{ fields: { next_due_date: '2027-02-01' } }, 'unsupported_field'],
    [{ fields: { frequency: 'custom' } }, 'invalid_field'],
    [{ fields: { frequency_interval: 0 } }, 'invalid_field'],
    [{ fields: { schedule_times: ['25:00'] } }, 'invalid_field'],
    [{ fields: { repeat_end_date: 'soon' } }, 'invalid_field'],
    [{ fields: { care_blocks: [] } }, 'invalid_field'],
    [{ fields: { frequency: 'daily' }, version: null }, 'version_required'],
  ])('refuses %j', async (body, code) => {
    const item = await created();
    const res = await as(owner).settings(item.id, { version: item.version, ...body });
    expect(res.body.code).toBe(code);
  });
});

describe('paused care', () => {
  it('can be edited, stays paused and has no dates to show', async () => {
    const item = await created();
    await as(owner).postpone(item.id, { until: '2027-02-01' });
    const paused = (await as(owner).get(item.id)).body;
    expect(paused.status).toBe('paused');
    const { preview, item: after } = await edited(paused, { frequency_interval: 2 });
    expect(preview).toMatchObject({ dates: [], closes_care: false });
    expect(after).toMatchObject({ status: 'paused', frequency_interval: 2, next_due_date: null });
  });
});

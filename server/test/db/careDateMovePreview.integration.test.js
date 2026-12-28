/**
 * Date-move preview and the Undo of that move (CARE-SCHEDULE-MANAGEMENT-R-016;
 * care-detail-editing AC-04 and AC-10).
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
let other;

const as = (person) => careApi(harness.app, { ...person, petId: owner.petId });

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool);
  other = await createOwner(pool);
  await pool.query(
    "INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, 'co_parent')",
    [randomUUID(), owner.petId, other.userId],
  );
}, 30000);

afterAll(async () => {
  if (!harness?.pool) return;
  await pool.query('DELETE FROM pet_access WHERE pet_id = $1', [owner.petId]);
  await removeOwner(pool, other);
  await removeOwner(pool, owner);
  await pool.end();
});

async function created(overrides = {}, clock = BEFORE) {
  const res = await as(owner).at(clock).create({
    name: 'Tablet', care_family: 'medication', frequency: 'weekly', next_due_date: '2027-01-06', ...overrides,
  });
  expect(res.statusCode).toBe(201);
  return res.body;
}

const snapshot = async (id) => ({
  item: (await pool.query('SELECT * FROM care_items WHERE id = $1', [id])).rows[0],
  rows: await occurrenceRows(pool, id),
  events: (await pool.query('SELECT id, undone_at FROM care_schedule_events WHERE health_entry_id = $1 ORDER BY id', [id])).rows,
});

const day = (date, extra = {}) => ({ date, times: [], estimated: false, ...extra });
const estimated = (date) => day(date, { estimated: true });
const dates = (item) => item.open_occurrences.map((o) => o.scheduled_date);

function mover(item, { person = owner, clock = BEFORE, occurrence = item.open_occurrences[0].id } = {}) {
  const api = as(person).at(clock);
  return {
    preview: (body) => api.previewReschedule(item.id, occurrence, body),
    save: (body) => api.reschedule(item.id, occurrence, body),
    undo: (token, at = clock) => as(person).at(at).undo(item.id, { undo_token: token }),
  };
}

/** Preview, then save exactly what was previewed. */
async function moved(item, body, options) {
  const move = mover(item, options);
  const preview = await move.preview(body);
  expect(preview.statusCode).toBe(200);
  const saved = await move.save({
    ...body, version: preview.body.version, preview_token: preview.body.preview_token,
  });
  expect(saved.statusCode).toBe(200);
  return { ...move, preview: preview.body, saved: saved.body };
}

describe('the preview', () => {
  it.each([
    ['this', ['2027-01-08', '2027-01-13']],
    ['following', ['2027-01-08', '2027-01-15']],
  ])('weekly 6 Jan to 8 Jan, %s, gives %j and saves nothing', async (scope, expected) => {
    const item = await created();
    const before = await snapshot(item.id);
    const res = await mover(item).preview({ scheduled_date: '2027-01-08', scope });
    expect(res.statusCode).toBe(200);
    expect(res.body.previous_dates).toEqual([day('2027-01-06'), day('2027-01-13')]);
    expect(res.body.dates).toEqual(expected.map((d) => day(d)));
    expect(res.body.warnings.map((w) => w.code)).toEqual(['outside_flexibility']);
    expect(res.body.closes_care).toBe(false);
    expect(await snapshot(item.id)).toEqual(before);
  });

  it.each(['this', 'following'])('matches the dates the engine creates later (%s)', async (scope) => {
    const item = await created();
    const { preview } = await moved(item, { scheduled_date: '2027-01-08', scope });
    const later = await as(owner).at('2027-01-08T09:00').get(item.id);
    expect(dates(later.body)).toEqual(preview.dates.map((d) => d.date));
    expect(await invariantViolations(pool, item.id)).toEqual([]);
  });

  it.each([
    ['later', '2027-01-21', estimated('2027-01-28')],
    ['earlier', '2027-01-18', estimated('2027-01-25')],
  ])("after it's done: starts at the date that moves when others come first (%s)", async (_, to, second) => {
    const item = await created({ recurrence_anchor: 'from_completion' });
    const api = as(owner).at(BEFORE);
    for (const date of ['2027-01-13', '2027-01-20']) {
      expect((await api.plan(item.id, { scheduled_date: date })).statusCode).toBeLessThan(300);
    }
    const now = (await api.get(item.id)).body;
    expect(dates(now)).toEqual(['2027-01-06', '2027-01-13', '2027-01-20']);
    const { preview } = await moved(now, { scheduled_date: to }, { occurrence: now.open_occurrences[2].id });
    expect(preview.previous_dates).toEqual([day('2027-01-20'), estimated('2027-01-27')]);
    expect(preview.dates).toEqual([day(to), second]);
  });

  it('fixed schedule: starts at an extra date that moves, then gives the next regular one', async () => {
    const item = await created();
    const api = as(owner).at(BEFORE);
    await api.plan(item.id, { scheduled_date: '2027-01-22' });
    const now = (await api.get(item.id)).body;
    const extra = now.open_occurrences.find((o) => o.scheduled_date === '2027-01-22').id;
    const { preview } = await moved(now, { scheduled_date: '2027-01-23' }, { occurrence: extra });
    expect(preview.previous_dates).toEqual([day('2027-01-22'), day('2027-01-27')]);
    expect(preview.dates).toEqual([day('2027-01-23'), day('2027-01-27')]);
  });

  it("after it's done: the second date is an estimate from the first", async () => {
    const item = await created({ care_family: 'parasite_prevention', frequency: 'monthly', next_due_date: '2027-01-31' });
    const res = await mover(item).preview({ scheduled_date: '2027-01-30', scope: 'this' });
    expect(res.body.previous_dates).toEqual([day('2027-01-31'), estimated('2027-02-28')]);
    expect(res.body.dates).toEqual([day('2027-01-30'), estimated('2027-02-28')]);
  });

  it('one-off care has one date', async () => {
    const item = await created({ care_family: 'vaccination', frequency: 'once' });
    const res = await mover(item).preview({ scheduled_date: '2027-01-08' });
    expect(res.body.dates).toEqual([day('2027-01-08')]);
  });

  it('keeps times apart when one dose of a day moves', async () => {
    const item = await created({
      frequency: 'daily', next_due_date: '2027-01-05', schedule_times: ['08:00', '20:00'],
    }, '2027-01-05T07:00');
    const evening = item.open_occurrences.find((o) => o.scheduled_time === '20:00').id;
    const res = await mover(item, { clock: '2027-01-05T07:00', occurrence: evening })
      .preview({ scheduled_date: '2027-01-05', scope: 'this' });
    expect(res.body.code).toBe('invalid_date');
    const later = await mover(item, { clock: '2027-01-05T07:00', occurrence: evening })
      .preview({ scheduled_date: '2027-01-06', scope: 'following' });
    expect(later.body.dates).toEqual([
      day('2027-01-05', { times: ['08:00'] }), day('2027-01-06', { times: ['08:00', '20:00'] }),
    ]);
  });

  it('shows the overdue date that moves, and stops at the end date', async () => {
    const item = await created({ repeat_end_date: '2027-01-14' });
    const res = await mover(item, { clock: '2027-01-07T09:00' }).preview({ scheduled_date: '2027-01-08', scope: 'following' });
    expect(res.body.previous_dates).toEqual([day('2027-01-06'), day('2027-01-13')]);
    expect(res.body.dates).toEqual([day('2027-01-08')]);
  });

  it('says a move would close the care, and only the owner gets the confirmation', async () => {
    const item = await created({ repeat_end_date: '2027-01-10' });
    const body = { scheduled_date: '2027-01-12', scope: 'following' };
    const co = await mover(item, { person: other }).preview(body);
    expect(co.body).toMatchObject({ dates: [], closes_care: true, can_close: false, closure_confirmation: null });

    const own = await mover(item).preview(body);
    expect(own.body).toMatchObject({ dates: [], closes_care: true, can_close: true });
    const save = {
      ...body, version: own.body.version, preview_token: own.body.preview_token,
    };
    expect((await mover(item).save(save)).body.code).toBe('closure_confirmation_required');
    const closed = await mover(item).save({ ...save, closure_confirmation: own.body.closure_confirmation });
    expect(closed.statusCode).toBe(200);
    expect(closed.body.entry.status).toBe('closed');
    expect(closed.body.undo_token).toBeNull();
  });

  it('is refused like the move itself', async () => {
    const item = await created();
    const past = await mover(item).preview({ scheduled_date: '2027-01-04' });
    expect([past.statusCode, past.body.code]).toEqual([400, 'invalid_date']);
    const tooFar = await mover(item).preview({ scheduled_date: '2027-01-13', scope: 'this' });
    expect([tooFar.statusCode, tooFar.body.code]).toEqual([400, 'invalid_date']);
    await pool.query("UPDATE pet_access SET role = 'carer' WHERE user_id = $1", [other.userId]);
    const logger = await mover(item, { person: other }).preview({ scheduled_date: '2027-01-08' });
    await pool.query("UPDATE pet_access SET role = 'co_parent' WHERE user_id = $1", [other.userId]);
    expect([logger.statusCode, logger.body.code]).toEqual([403, 'item_management_required']);
  });
});

describe('saving a previewed move', () => {
  it('is refused when the item changed since the preview', async () => {
    const item = await created();
    const body = { scheduled_date: '2027-01-08', scope: 'this' };
    const { version, preview_token } = (await mover(item).preview(body)).body;
    await as(owner).at(BEFORE).plan(item.id, { scheduled_date: '2027-01-20' });
    const before = await snapshot(item.id);
    const res = await mover(item).save({ ...body, version, preview_token });
    expect([res.statusCode, res.body.code]).toEqual([409, 'care_item_changed']);
    expect(await snapshot(item.id)).toEqual(before);
  });

  it('is refused when the effect is not the one that was shown', async () => {
    const item = await created();
    const seen = (await mover(item).preview({ scheduled_date: '2027-01-08', scope: 'this' })).body;
    const before = await snapshot(item.id);
    const res = await mover(item).save({
      scheduled_date: '2027-01-08', scope: 'following', version: seen.version, preview_token: seen.preview_token,
    });
    expect([res.statusCode, res.body.code]).toEqual([409, 'preview_changed']);
    expect(await snapshot(item.id)).toEqual(before);
  });

  it('happens once when it is sent twice', async () => {
    const item = await created();
    const body = { scheduled_date: '2027-01-08', scope: 'following' };
    const { version, preview_token } = (await mover(item).preview(body)).body;
    const save = { ...body, version, preview_token };
    const both = await Promise.all([mover(item).save(save), mover(item).save(save)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(dates((await as(owner).at(BEFORE).get(item.id)).body)).toEqual(['2027-01-08']);
  });
});

describe('undoing a move', () => {
  it('restores the series after a later shifted date was generated', async () => {
    const item = await created();
    const { saved, undo } = await moved(item, { scheduled_date: '2027-01-08', scope: 'following' });
    const generated = await as(owner).at('2027-01-08T09:00').get(item.id);
    expect(dates(generated.body)).toEqual(['2027-01-08', '2027-01-15']);
    const undone = await undo(saved.undo_token, '2027-01-08T09:05');
    expect(undone.statusCode).toBe(200);
    expect(dates(undone.body.entry)).toEqual(['2027-01-06', '2027-01-13']);
    expect(await invariantViolations(pool, item.id)).toEqual([]);
  });

  it.each(['this', 'following'])('is refused once the moved date is recorded (%s)', async (scope) => {
    const item = await created();
    const { saved, undo } = await moved(item, { scheduled_date: '2027-01-08', scope });
    const done = await as(owner).at('2027-01-08T09:00').complete(item.id, saved.entry.open_occurrences[0].id, {});
    expect(done.statusCode).toBe(200);
    const before = await snapshot(item.id);
    const refused = await undo(saved.undo_token, '2027-01-08T09:05');
    expect([refused.statusCode, refused.body.code]).toEqual([409, 'undo_unavailable']);
    expect(await snapshot(item.id)).toEqual(before);

    // Undoing the record first makes the move undoable again.
    expect((await undo(done.body.undo_token, '2027-01-08T09:06')).statusCode).toBe(200);
    expect((await undo(saved.undo_token, '2027-01-08T09:07')).statusCode).toBe(200);
    expect(dates((await as(owner).at('2027-01-08T09:08').get(item.id)).body)).toEqual(['2027-01-06', '2027-01-13']);
  });

  it('never undoes another person\'s later action, and a used token does nothing', async () => {
    const item = await created();
    const { saved, undo } = await moved(item, { scheduled_date: '2027-01-08', scope: 'following' });
    const planned = await as(other).at(BEFORE).plan(item.id, { scheduled_date: '2027-01-20' });
    expect(planned.statusCode).toBe(201);
    expect((await undo(saved.undo_token)).body.code).toBe('undo_unavailable');
    expect(dates((await as(owner).at(BEFORE).get(item.id)).body)).toEqual(['2027-01-08', '2027-01-20']);
    expect((await undo(planned.body.undo_token)).statusCode).toBe(200);
    expect((await undo(saved.undo_token)).statusCode).toBe(200);
    expect((await undo(saved.undo_token)).body.code).toBe('undo_stale');
  });

  it('is refused when the first date has been taken since', async () => {
    const item = await created();
    const { saved, undo } = await moved(item, { scheduled_date: '2027-01-08', scope: 'this' });
    await as(owner).at(BEFORE).plan(item.id, { scheduled_date: '2027-01-06' });
    const before = await snapshot(item.id);
    expect((await undo(saved.undo_token)).body.code).toBe('undo_unavailable');
    expect(await snapshot(item.id)).toEqual(before);
  });
});

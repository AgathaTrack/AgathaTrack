/**
 * Correcting a completion date runs the item's "done after the due date" rule
 * again (D-CSM-034, D-CSM-026; care-detail-editing AC-06).
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import {
  careApi,
  createOwner,
  invariantViolations,
  occurrenceRows,
  openStrictHarness,
  removeOwner,
} from './helpers/careHarness.js';

let harness;
let owner;
let api;

beforeAll(async () => {
  harness = await openStrictHarness();
  owner = await createOwner(harness.pool, { timeZone: 'Europe/Paris' });
  api = careApi(harness.app, owner);
}, 30000);

afterAll(async () => {
  if (harness?.pool) {
    await removeOwner(harness.pool, owner);
    await harness.pool.end();
  }
});

/** Weekly on Wednesdays from 6 Jan 2027, with a saved rule. */
async function weekly(rule) {
  const res = await api.at('2027-01-06T08:00').create({
    name: 'Weekly dose',
    care_family: 'medication',
    frequency: 'weekly',
    recurrence_anchor: 'from_due_date',
    next_due_date: '2027-01-06',
    start_date: '2027-01-06',
  });
  expect(res.statusCode).toBe(201);
  if (rule) {
    await harness.pool.query('UPDATE care_items SET late_completion_choice = $1 WHERE id = $2', [rule, res.body.id]);
  }
  return { id: res.body.id, first: res.body.open_occurrences[0].id };
}

const slots = async (id) => (await occurrenceRows(harness.pool, id)).map((r) => `${r.date}:${r.status}`);
const consistent = async (id) => expect(await invariantViolations(harness.pool, id)).toEqual([]);

async function done(item, on, clock, extra = {}) {
  const res = await api.at(clock).complete(item.id, item.first, { completed_on: on, ...extra });
  expect(res.statusCode).toBe(200);
  return res.body;
}

async function correct(item, on, clock) {
  const res = await api.at(clock).patchOccurrence(item.id, item.first, { completed_on: on });
  expect(res.statusCode).toBe(200);
  return res.body;
}

describe('completion date correction and the saved late-completion rule', () => {
  it('Skip next: a later date now skips the waiting date, and undo brings it back', async () => {
    const item = await weekly('skip_next');
    await done(item, '2027-01-07', '2027-01-12T09:00');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-13:pending']);

    const body = await correct(item, '2027-01-12', '2027-01-12T09:05');
    expect(body).toMatchObject({ next_due_date: '2027-01-20', next_unchanged: false });
    expect(await slots(item.id)).toEqual([
      '2027-01-06:completed', '2027-01-13:skipped', '2027-01-20:pending',
    ]);

    const undone = await api.at('2027-01-12T09:06').undo(item.id, { undo_token: body.undo_token });
    expect(undone.statusCode).toBe(200);
    expect(undone.body.next_due_date ?? undone.body.entry?.next_due_date).toBe('2027-01-13');
    await consistent(item.id);
  });

  it('Skip next: an earlier date gives the skipped date back, and undo skips it again', async () => {
    const item = await weekly('skip_next');
    await done(item, '2027-01-12', '2027-01-12T09:00');
    expect((await slots(item.id)).slice(0, 2)).toEqual(['2027-01-06:completed', '2027-01-13:skipped']);

    const body = await correct(item, '2027-01-07', '2027-01-12T09:05');
    expect(body.next_due_date).toBe('2027-01-13');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-13:pending']);
    await consistent(item.id);

    await api.at('2027-01-12T09:06').undo(item.id, { undo_token: body.undo_token });
    const rows = await slots(item.id);
    expect(rows.slice(0, 2)).toEqual(['2027-01-06:completed', '2027-01-13:skipped']);
    const read = await api.at('2027-01-12T09:07').get(item.id);
    expect(read.body.next_due_date).toBe('2027-01-20');
    await consistent(item.id);
  });

  it('Move this and following: the shift is recomputed from the corrected date', async () => {
    const item = await weekly('shift_following');
    await done(item, '2027-01-11', '2027-01-12T09:00');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-18:pending']);

    const later = await correct(item, '2027-01-12', '2027-01-12T09:05');
    expect(later.next_due_date).toBe('2027-01-19');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-19:pending']);

    const onTime = await correct(item, '2027-01-06', '2027-01-12T09:06');
    expect(onTime.next_due_date).toBe('2027-01-13');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-13:pending']);
    await consistent(item.id);

    await api.at('2027-01-12T09:07').undo(item.id, { undo_token: onTime.undo_token });
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-19:pending']);
    await api.at('2027-01-12T09:08').undo(item.id, { undo_token: later.undo_token });
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-18:pending']);
    await consistent(item.id);
  });

  it('keeps the choice made at completion instead of the saved rule', async () => {
    const item = await weekly('skip_next');
    await done(item, '2027-01-11', '2027-01-12T09:00', { next_choice: 'keep' });
    const body = await correct(item, '2027-01-12', '2027-01-12T09:05');
    expect(body.next_due_date).toBe('2027-01-13');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-13:pending']);
  });

  it('keeps the waiting date when no rule is saved', async () => {
    const item = await weekly(null);
    await done(item, '2027-01-07', '2027-01-12T09:00');
    await correct(item, '2027-01-12', '2027-01-12T09:05');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-13:pending']);
  });

  it('leaves the schedule alone, and says so, once the waiting date has started', async () => {
    const item = await weekly('skip_next');
    await done(item, '2027-01-12', '2027-01-12T09:00');
    const body = await correct(item, '2027-01-07', '2027-01-14T09:00');
    expect(body.next_unchanged).toBe(true);
    expect((await slots(item.id))[1]).toBe('2027-01-13:skipped');
    await consistent(item.id);
  });

  it('leaves the schedule alone after another action', async () => {
    const item = await weekly('shift_following');
    const after = await done(item, '2027-01-12', '2027-01-12T09:00');
    const next = after.entry.open_occurrences[0];
    expect(next.scheduled_date).toBe('2027-01-19');
    await api.at('2027-01-12T09:01').reschedule(item.id, next.id, { scheduled_date: '2027-01-20' });
    const body = await correct(item, '2027-01-07', '2027-01-12T09:05');
    expect(body.next_unchanged).toBe(true);
    expect(await slots(item.id)).toEqual(expect.arrayContaining(['2027-01-20:pending']));
    await consistent(item.id);
  });

  it('leaves the schedule alone after the repeat was changed', async () => {
    const item = await weekly('skip_next');
    await done(item, '2027-01-12', '2027-01-12T09:00');
    const { version } = (await api.at('2027-01-12T09:01').get(item.id)).body;
    const saved = await api.at('2027-01-12T09:01').settings(item.id, { version, fields: { frequency: 'monthly' } });
    expect(saved.statusCode).toBe(200);
    const before = (await slots(item.id)).slice(1);

    const body = await correct(item, '2027-01-07', '2027-01-12T09:05');
    expect(body.next_unchanged).toBe(true);
    expect((await slots(item.id)).slice(1)).toEqual(before);
    expect(before).toContain('2027-01-13:skipped');
    await consistent(item.id);
  });

  it("After it's done: a planned waiting date follows the saved rule", async () => {
    const created = await api.at('2027-01-06T08:00').create({
      name: 'Flea', care_family: 'parasite_prevention', frequency: 'monthly',
      next_due_date: '2027-01-06', start_date: '2027-01-06',
    });
    const item = { id: created.body.id, first: created.body.open_occurrences[0].id };
    await api.at('2027-01-06T08:01').plan(item.id, { scheduled_date: '2027-01-16' });
    await harness.pool.query("UPDATE care_items SET late_completion_choice = 'shift_following' WHERE id = $1", [item.id]);
    await done(item, '2027-01-07', '2027-01-14T09:00');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-16:pending']);

    const body = await correct(item, '2027-01-13', '2027-01-14T09:05');
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-23:pending']);
    await api.at('2027-01-14T09:06').undo(item.id, { undo_token: body.undo_token });
    expect(await slots(item.id)).toEqual(['2027-01-06:completed', '2027-01-16:pending']);
    await consistent(item.id);
  });
});

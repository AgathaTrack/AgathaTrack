/**
 * Changes that would close care at once (CARE-SCHEDULE-MANAGEMENT-R-014; care-detail-editing AC-10).
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { runCareTick } from '../../lib/care/occurrence/index.js';
import {
  careApi, createOwner, invariantViolations, occurrenceRows, openStrictHarness, removeOwner,
} from './helpers/careHarness.js';

const BEFORE = '2027-01-05T09:00';

let harness;
let pool;
let owner;
let coParent;

const as = (person) => careApi(harness.app, { ...person, petId: owner.petId });

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool);
  coParent = await createOwner(pool);
  await pool.query(
    "INSERT INTO pet_access (id, pet_id, user_id, role) VALUES ($1, $2, $3, 'co_parent')",
    [randomUUID(), owner.petId, coParent.userId],
  );
}, 30000);

afterAll(async () => {
  if (!harness?.pool) return;
  await pool.query('DELETE FROM pet_access WHERE pet_id = $1', [owner.petId]);
  await removeOwner(pool, coParent);
  await removeOwner(pool, owner);
  await pool.end();
});

const base = {
  name: 'Tablet', care_family: 'medication', frequency: 'weekly', next_due_date: '2027-01-06', repeat_end_date: '2027-01-10',
};

async function weekly(overrides = {}) {
  const res = await as(owner).at(BEFORE).create({ ...base, ...overrides });
  expect(res.statusCode).toBe(201);
  return res.body;
}

async function snapshot(id) {
  const item = (await pool.query(
    'SELECT status, repeat_end_date, schedule_anchor_date, paused_until, updated_at FROM care_items WHERE id = $1',
    [id],
  )).rows[0];
  return { item, rows: await occurrenceRows(pool, id) };
}

async function tick(clock) {
  const [todayIso, time] = clock.split('T');
  return runCareTick(pool, { clock: { todayIso, nowTimeIso: time } });
}

/** Every request that closes care now: refused for a co-parent, confirmed by the owner. */
const closing = {
  'an end date before the next date': {
    send: (api, id, extra) => api.put(id, { ...base, repeat_end_date: '2027-01-05', ...extra }),
  },
  'a next date past the end date in the form': {
    send: (api, id, extra) => api.put(id, { ...base, next_due_date: '2027-01-12', ...extra }),
  },
  'This and following past the end date': {
    send: (api, id, extra, item) => api.reschedule(id, item.open_occurrences[0].id, {
      scheduled_date: '2027-01-12', scope: 'following', ...extra,
    }),
  },
  'resuming on a date past the end date': {
    before: (id) => as(owner).at(BEFORE).postpone(id, { until: null }),
    send: (api, id, extra) => api.resume(id, { date: '2027-01-12', ...extra }),
  },
};

describe.each(Object.entries(closing))('%s', (_name, { before, send }) => {
  it('needs the owner and a confirmation of that change', async () => {
    const item = await weekly();
    if (before) expect((await before(item.id)).statusCode).toBe(200);
    const start = await snapshot(item.id);

    const refused = await send(as(coParent).at(BEFORE), item.id, {}, item);
    expect([refused.statusCode, refused.body.code]).toEqual([403, 'closure_owner_only']);
    const unconfirmed = await send(as(owner).at(BEFORE), item.id, {}, item);
    expect([unconfirmed.statusCode, unconfirmed.body.code]).toEqual([409, 'closure_confirmation_required']);
    expect(unconfirmed.body.closes_care).toBe(true);
    const token = unconfirmed.body.closure_confirmation;
    const borrowed = await send(as(coParent).at(BEFORE), item.id, { closure_confirmation: token }, item);
    expect(borrowed.statusCode).toBe(403);
    expect(await snapshot(item.id)).toEqual(start);

    const confirmed = await send(as(owner).at(BEFORE), item.id, { closure_confirmation: token }, item);
    expect(confirmed.statusCode).toBe(200);
    expect((confirmed.body.entry ?? confirmed.body).status).toBe('closed');
    expect(confirmed.body.undo_token ?? null).toBeNull();
    expect((await as(owner).at(BEFORE).undo(item.id)).statusCode).toBe(409);
    expect(await invariantViolations(pool, item.id)).toEqual([]);
  });
});

describe('the confirmation', () => {
  it('covers only the change it was given for', async () => {
    const item = await weekly();
    const move = (date, extra = {}) => as(owner).at(BEFORE).reschedule(item.id, item.open_occurrences[0].id, {
      scheduled_date: date, scope: 'following', ...extra,
    });
    const { closure_confirmation: token } = (await move('2027-01-12')).body;
    const other = await move('2027-01-13', { closure_confirmation: token });
    expect(other.body.code).toBe('closure_confirmation_required');
    expect(other.body.closure_confirmation).not.toBe(token);
  });

  it('goes stale when the item changes before the save', async () => {
    const item = await weekly();
    const occId = item.open_occurrences[0].id;
    const move = (extra = {}) => as(owner).at(BEFORE).reschedule(item.id, occId, {
      scheduled_date: '2027-01-12', scope: 'following', ...extra,
    });
    const { closure_confirmation: token } = (await move()).body;
    expect((await as(coParent).at(BEFORE).reschedule(item.id, occId, { scheduled_date: '2027-01-07' })).statusCode).toBe(200);
    // The moved date stays open, so the same request no longer closes the care.
    const start = await snapshot(item.id);
    const res = await move({ closure_confirmation: token });
    expect([res.statusCode, res.body.code]).toEqual([409, 'closure_no_longer_applies']);
    expect(await snapshot(item.id)).toEqual(start);
  });

  it('goes stale when only the name changed, too', async () => {
    const item = await weekly();
    const move = (extra = {}) => as(owner).at(BEFORE).reschedule(item.id, item.open_occurrences[0].id, {
      scheduled_date: '2027-01-12', scope: 'following', ...extra,
    });
    const { closure_confirmation: token } = (await move()).body;
    const { field_versions: versions } = (await as(owner).at(BEFORE).get(item.id)).body;
    await as(coParent).at(BEFORE).patch(item.id, { name: 'Other' }, versions);
    expect((await move({ closure_confirmation: token })).body.code).toBe('closure_confirmation_required');
  });
});

describe('after an edit closed the care', () => {
  it('a recorded date does not offer Undo', async () => {
    const item = await weekly({ repeat_end_date: '2027-01-31' });
    const occId = item.open_occurrences[0].id;
    const api = () => as(owner).at('2027-01-06T09:00');
    expect((await api().complete(item.id, occId)).statusCode).toBe(200);
    expect((await api().occurrence(item.id, occId)).body.permissions.can_undo_last_action).toBe(true);
    const end = (extra = {}) => api().put(item.id, { ...base, next_due_date: '2027-01-13', repeat_end_date: '2027-01-08', ...extra });
    const { closure_confirmation: token } = (await end()).body;
    expect((await end({ closure_confirmation: token })).body.status).toBe('closed');
    expect((await api().occurrence(item.id, occId)).body.permissions.can_undo_last_action).toBe(false);
  });
});

describe('what still works as before', () => {
  it('a move that keeps a date open needs no confirmation', async () => {
    const item = await weekly();
    const res = await as(coParent).at(BEFORE).reschedule(item.id, item.open_occurrences[0].id, {
      scheduled_date: '2027-01-08', scope: 'following',
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.entry.status).toBe('active');
  });

  it.each(['complete', 'skip'])('%s on the last date finishes the care', async (action) => {
    const item = await weekly();
    const res = await as(coParent).at('2027-01-06T09:00')[action](item.id, item.open_occurrences[0].id);
    expect(res.statusCode).toBe(200);
    expect(res.body.entry.status).toBe('closed');
  });

  it('postponing After it’s done care past the end date moves the date and stays active', async () => {
    const item = await weekly({ recurrence_anchor: 'from_completion' });
    const res = await as(coParent).at(BEFORE).postpone(item.id, { until: '2027-01-15' });
    expect(res.statusCode).toBe(200);
    expect(res.body.entry.status).toBe('active');
    expect(res.body.entry.next_due_date).toBe('2027-01-15');
    await tick('2027-01-15T09:00');
    expect((await as(owner).at('2027-01-15T10:00').get(item.id)).body.status).toBe('active');
  });
});

describe('an automatic resume that would close care', () => {
  async function heldItem(overrides = {}) {
    const item = await weekly({ recurrence_anchor: 'from_due_date', ...overrides });
    const res = await as(coParent).at(BEFORE).postpone(item.id, { until: '2027-01-12' });
    expect([res.statusCode, res.body.entry.status, res.body.entry.resume_held]).toEqual([200, 'paused', false]);
    return item;
  }
  const events = async (id) => (await pool.query(
    "SELECT event_type FROM care_schedule_events WHERE health_entry_id = $1 AND event_type <> 'postponed'",
    [id],
  )).rows;

  it('stays paused through repeated checks, reads and commands', async () => {
    const item = await heldItem();
    for (const clock of ['2027-01-12T00:15', '2027-01-12T00:30', '2027-01-13T09:00']) await tick(clock);
    const read = (await as(owner).at('2027-01-13T09:00').get(item.id)).body;
    expect([read.status, read.resume_held]).toEqual(['paused', true]);
    const listed = (await as(coParent).at('2027-01-12T00:01').list()).body.find((e) => e.id === item.id);
    expect(listed.resume_held).toBe(true);
    // A command runs the same catch-up first.
    const patched = await as(owner).at('2027-01-13T09:00').patch(item.id, { name: 'Pill' }, read.field_versions);
    expect([patched.statusCode, patched.body.entry.status]).toEqual([200, 'paused']);
    expect(await events(item.id)).toEqual([]);
  });

  it('is held when the next series date falls after the end, even if the pause ended before it', async () => {
    const item = await weekly({ recurrence_anchor: 'from_due_date' });
    await as(owner).at(BEFORE).postpone(item.id, { until: '2027-01-09' });
    await tick('2027-01-09T09:00');
    const read = (await as(owner).at('2027-01-09T10:00').get(item.id)).body;
    expect([read.status, read.resume_held]).toEqual(['paused', true]);
    // A manager can still resume on a date that keeps the care open.
    const resumed = await as(coParent).at('2027-01-09T10:00').resume(item.id, { date: '2027-01-10' });
    expect([resumed.statusCode, resumed.body.entry.status]).toEqual([200, 'active']);
  });

  it('resumes once the owner moves the end date', async () => {
    const item = await heldItem();
    await tick('2027-01-12T09:00');
    const res = await as(owner).at('2027-01-12T10:00').put(item.id, {
      ...base, recurrence_anchor: 'from_due_date', repeat_end_date: '2027-03-01', next_due_date: '2027-01-12',
    });
    expect(res.statusCode).toBe(200);
    expect([res.body.status, res.body.resume_held]).toEqual(['active', false]);
    expect(await invariantViolations(pool, item.id)).toEqual([]);
  });

  it('clears when the owner closes the care', async () => {
    const item = await heldItem();
    await tick('2027-01-12T09:00');
    expect((await as(owner).at('2027-01-12T10:00').close(item.id)).statusCode).toBe(200);
    const read = (await as(owner).at('2027-01-12T10:00').get(item.id)).body;
    expect([read.status, read.resume_held]).toEqual(['closed', false]);
  });

  it('still resumes on its own when a date is left', async () => {
    const item = await heldItem({ repeat_end_date: '2027-02-01' });
    await tick('2027-01-12T09:00');
    const read = (await as(owner).at('2027-01-12T10:00').get(item.id)).body;
    expect([read.status, read.resume_held, read.next_due_date]).toEqual(['active', false, '2027-01-13']);
  });
});

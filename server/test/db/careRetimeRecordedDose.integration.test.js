/**
 * New times of day after a dose was recorded (CARE-SCHEDULE-MANAGEMENT-R-019,
 * D-CSM-042; issue 3263). A recorded dose whose time changes is still that
 * dose. Once a day: the new time starts the next date. Several times a day:
 * other new times are due when still to come.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { runCareTick } from '../../lib/care/occurrence/index.js';

import {
  careApi, createOwner, invariantViolations, occurrenceRows, openStrictHarness, removeOwner,
} from './helpers/careHarness.js';

let harness;
let pool;
let owner;

const as = (clock) => careApi(harness.app, { ...owner, petId: owner.petId }).at(clock);

beforeAll(async () => {
  harness = await openStrictHarness();
  ({ pool } = harness);
  owner = await createOwner(pool);
}, 30000);

afterAll(async () => {
  if (!harness?.pool) return;
  await removeOwner(pool, owner);
  await pool.end();
});

const runTick = (at) => {
  const [todayIso, nowTimeIso] = at.split('T');
  return runCareTick(pool, { clock: { todayIso, nowTimeIso } });
};

/** Daily medication on 5 January, at the given times. */
async function daily(times, extra = {}, clock = '2027-01-05T07:00') {
  const res = await as(clock).create({
    name: 'Tablet', care_family: 'medication', frequency: 'daily', next_due_date: '2027-01-05',
    schedule_times: times, ...extra,
  });
  expect(res.statusCode).toBe(201);
  return res.body;
}

const slot = (row) => [row.scheduled_date ?? row.date, row.scheduled_time ?? row.time].filter(Boolean).join(' ');

async function record(item, at, clock) {
  const occurrence = item.open_occurrences.find((o) => slot(o) === at);
  expect(occurrence).toBeDefined();
  const res = await as(clock).complete(item.id, occurrence.id);
  expect(res.statusCode).toBe(200);
  return (await as(clock).get(item.id)).body;
}

/** Preview, then save exactly what was previewed. */
async function retime(item, fields, clock) {
  const api = as(clock);
  const preview = await api.previewSettings(item.id, { fields, version: item.version });
  expect(preview.statusCode).toBe(200);
  const saved = await api.settings(item.id, {
    fields, version: preview.body.version, preview_token: preview.body.preview_token,
  });
  expect(saved.statusCode).toBe(200);
  expect(await invariantViolations(pool, item.id)).toEqual([]);
  return { preview: preview.body, item: saved.body };
}

const openSlots = (item) => item.open_occurrences.map(slot);

async function openRows(id) {
  return (await occurrenceRows(pool, id)).filter((r) => r.status === 'pending').map(slot);
}

describe('once a day', () => {
  it('a later time does not make the recorded dose due again', async () => {
    const item = await record(await daily(['08:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    const out = await retime(item, { schedule_times: ['09:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-06 09:00']);
    expect(out.preview.dates.map((d) => d.date)).toEqual(['2027-01-06', '2027-01-07']);
  });

  it('an earlier time starts the next day too', async () => {
    const item = await record(await daily(['08:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    const out = await retime(item, { schedule_times: ['07:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-06 07:00']);
  });

  it('a later catch-up and the care tick do not bring the day back', async () => {
    const item = await record(await daily(['08:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    await retime(item, { schedule_times: ['09:00'] }, '2027-01-05T08:10');
    await runTick('2027-01-05T23:00');
    expect(await openRows(item.id)).toEqual(['2027-01-06 09:00']);
    await runTick('2027-01-06T10:00');
    expect(await openRows(item.id)).toEqual(['2027-01-06 09:00', '2027-01-07 09:00']);
  });

  it('a skipped dose counts as recorded', async () => {
    const item = await daily(['08:00']);
    const clock = '2027-01-05T08:05';
    expect((await as(clock).skip(item.id, item.open_occurrences[0].id)).statusCode).toBe(200);
    const out = await retime((await as(clock).get(item.id)).body, { schedule_times: ['09:00'] }, clock);
    expect(openSlots(out.item)).toEqual(['2027-01-06 09:00']);
  });

  it('a dose without a time counts when a time is added', async () => {
    const item = await record(await daily([]), '2027-01-05', '2027-01-05T08:05');
    const out = await retime(item, { schedule_times: ['20:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-06 20:00']);
  });

  it('tomorrow’s dose recorded early is not due again either', async () => {
    let item = await record(await daily(['08:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    item = await record(item, '2027-01-06 08:00', '2027-01-05T08:06');
    const out = await retime(item, { schedule_times: ['09:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-07 09:00']);
  });

  it('with nothing recorded today, the new time still applies today', async () => {
    const item = await daily(['08:00']);
    const out = await retime(item, { schedule_times: ['09:00'] }, '2027-01-05T07:30');
    expect(openSlots(out.item)).toEqual(['2027-01-05 09:00', '2027-01-06 09:00']);
  });
});

describe('several times a day', () => {
  const twice = async () => record(await daily(['08:00', '20:00']), '2027-01-05 08:00', '2027-01-05T08:05');

  it('a recorded dose moved later is not due again', async () => {
    const out = await retime(await twice(), { schedule_times: ['09:00', '20:00'] }, '2027-01-05T08:10');
    const expected = ['2027-01-05 20:00', '2027-01-06 09:00', '2027-01-06 20:00'];
    expect(openSlots(out.item)).toEqual(expected);
    expect(out.preview.dates[0]).toMatchObject({ date: '2027-01-05', times: ['20:00'] });
    await runTick('2027-01-05T08:30');
    expect(await openRows(out.item.id)).toEqual(expected);
  });

  it('a second change of the same time does not make it due either', async () => {
    const first = await retime(await twice(), { schedule_times: ['09:00', '20:00'] }, '2027-01-05T08:10');
    const out = await retime(first.item, { schedule_times: ['10:00', '20:00'] }, '2027-01-05T08:15');
    expect(openSlots(out.item)[0]).toBe('2027-01-05 20:00');
  });

  it('only the recorded dose is replaced when a time is added too', async () => {
    const out = await retime(await twice(), { schedule_times: ['09:00', '14:00', '20:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item).filter((s) => s.startsWith('2027-01-05'))).toEqual(['2027-01-05 14:00', '2027-01-05 20:00']);
  });

  it('removing the recorded time keeps the doses still to give', async () => {
    const created = await daily(['08:00', '14:00', '20:00']);
    const recorded = await record(created, '2027-01-05 08:00', '2027-01-05T08:05');
    const out = await retime(recorded, { schedule_times: ['14:00', '20:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item).slice(0, 2)).toEqual(['2027-01-05 14:00', '2027-01-05 20:00']);
  });

  it('a new time already past is not due today, then or later', async () => {
    const out = await retime(await twice(), { schedule_times: ['09:00', '21:00'] }, '2027-01-05T10:00');
    const expected = ['2027-01-05 21:00', '2027-01-06 09:00', '2027-01-06 21:00'];
    expect(openSlots(out.item)).toEqual(expected);
    expect(out.preview.dates[0]).toMatchObject({ date: '2027-01-05', times: ['21:00'] });
    await runTick('2027-01-05T23:00');
    expect(await openRows(out.item.id)).toEqual(expected);
  });

  it('a new time equal to now counts as past', async () => {
    const out = await retime(await twice(), { schedule_times: ['08:00', '09:00', '20:00'] }, '2027-01-05T09:00');
    expect(openSlots(out.item)[0]).toBe('2027-01-05 20:00');
  });

  it('a dose still waiting from earlier today stays', async () => {
    const created = await daily(['08:00', '14:00', '20:00']);
    const recorded = await record(created, '2027-01-05 08:00', '2027-01-05T08:05');
    const out = await retime(recorded, { schedule_times: ['09:00', '14:00', '20:00'] }, '2027-01-05T15:00');
    expect(openSlots(out.item).filter((s) => s.startsWith('2027-01-05'))).toEqual(['2027-01-05 14:00', '2027-01-05 20:00']);
  });

  it('a time added after the morning dose applies today', async () => {
    const item = await record(await daily(['08:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    const out = await retime(item, { schedule_times: ['08:00', '20:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-05 20:00', '2027-01-06 08:00', '2027-01-06 20:00']);
  });

  it('a new time applies today when every earlier dose is recorded', async () => {
    let item = await record(await daily(['08:00', '14:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    item = await record(item, '2027-01-05 14:00', '2027-01-05T14:05');
    const out = await retime(item, { schedule_times: ['08:00', '14:00', '20:00'] }, '2027-01-05T15:00');
    expect(openSlots(out.item)[0]).toBe('2027-01-05 20:00');
  });

  it('an evening dose given early and moved later is not due again', async () => {
    const item = await record(await daily(['08:00', '20:00']), '2027-01-05 20:00', '2027-01-05T08:05');
    const out = await retime(item, { schedule_times: ['08:00', '21:00'] }, '2027-01-05T08:10');
    const expected = ['2027-01-05 08:00', '2027-01-06 08:00', '2027-01-06 21:00'];
    expect(openSlots(out.item)).toEqual(expected);
    await runTick('2027-01-05T20:30');
    expect(await openRows(item.id)).toEqual(expected);
  });

  it('a day with all its doses recorded gets no more', async () => {
    let item = await record(await daily(['08:00', '14:00']), '2027-01-05 08:00', '2027-01-05T08:05');
    item = await record(item, '2027-01-05 14:00', '2027-01-05T08:06');
    const out = await retime(item, { schedule_times: ['09:00', '15:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-06 09:00', '2027-01-06 15:00']);
  });

  it('a month-end series keeps its day of the month', async () => {
    const created = await daily(['08:00'], { frequency: 'monthly', next_due_date: '2027-01-31' }, '2027-01-31T07:00');
    const january = await record(created, '2027-01-31 08:00', '2027-01-31T08:05');
    const february = await record(january, '2027-02-28 08:00', '2027-02-28T08:05');
    const out = await retime(february, { schedule_times: ['08:00', '20:00'] }, '2027-02-28T08:10');
    expect(openSlots(out.item)).toEqual(['2027-02-28 20:00', '2027-03-31 08:00', '2027-03-31 20:00']);
  });

  it('going down to once a day after a dose starts the next day', async () => {
    const out = await retime(await twice(), { schedule_times: ['20:00'] }, '2027-01-05T08:10');
    expect(openSlots(out.item)).toEqual(['2027-01-06 20:00']);
  });
});

/**
 * The next dates of a care item, as the engine would create them
 * (CARE-SCHEDULE-MANAGEMENT-R-016). Read-only: open rows first, then the dates
 * the schedule adds later, from the same series rules as the sync.
 */

import { dateToIsoDate } from '../../calendarDate.js';
import { isItemClosed } from '../item/itemStatus.js';
import { isFixedSchedule, scheduleAnchorIso, slotKey } from '../schedule/fixedSlots.js';
import { scheduleTimesFromEntry } from '../schedule/scheduleTimes.js';
import { addSteps, seriesDateAfter, seriesDateOnOrAfter, seriesStep } from '../schedule/seriesDates.js';
import { existingSeriesSlotKeys, listOpenRows } from './occurrenceRepository.js';

const SHOWN_DATES = 2;
/** Dates a person already closed or moved are passed over; this bounds the search. */
const MAX_SERIES_STEPS = 60;

async function laterFixedSlots(db, entry, asOf) {
  const anchor = scheduleAnchorIso(entry);
  if (!anchor) return [];
  const floor = [anchor, asOf.todayIso, dateToIsoDate(entry.series_resumed_on)].filter(Boolean).sort().pop();
  const endIso = dateToIsoDate(entry.repeat_end_date);
  const existing = await existingSeriesSlotKeys(db, entry.id, floor);
  const times = scheduleTimesFromEntry(entry);
  const slots = [];
  const dates = new Set();
  let date = seriesDateOnOrAfter(anchor, entry, floor);
  for (let i = 0; i < MAX_SERIES_STEPS && dates.size < SHOWN_DATES; i += 1) {
    if (endIso && date > endIso) break;
    for (const time of times) {
      const slot = { date, time };
      if (existing.has(slotKey(slot))) continue;
      slots.push(slot);
      dates.add(date);
    }
    date = seriesDateAfter(anchor, entry, date);
  }
  return slots;
}

function groupByDate(slots) {
  const byDate = new Map();
  for (const { date, time } of slots) {
    if (!byDate.has(date)) byDate.set(date, new Set());
    if (time) byDate.get(date).add(time);
  }
  return [...byDate.keys()].sort().map((date) => ({
    date, times: [...byDate.get(date)].sort(), estimated: false,
  }));
}

/**
 * @param {import('pg').PoolClient} db
 * @param {object} entry item after its sync
 * @param {{ todayIso: string }} asOf
 * @param {{ occurrenceId?: string|null }} [options] a date to include even when it is overdue
 * @returns {Promise<{ date: string, times: string[], estimated: boolean }[]>}
 */
export async function projectNextDates(db, entry, asOf, { occurrenceId = null } = {}) {
  if (isItemClosed(entry) || entry.status === 'paused') return [];
  const open = await listOpenRows(db, entry.id);
  const slots = open
    .filter((row) => row.scheduled_date >= asOf.todayIso || row.id === occurrenceId)
    .map((row) => ({ date: row.scheduled_date, time: row.scheduled_time }));
  if (isFixedSchedule(entry)) slots.push(...await laterFixedSlots(db, entry, asOf));
  const dates = groupByDate(slots);

  // After it's done: the date after the last open one depends on when that one is done.
  const last = open.at(-1)?.scheduled_date;
  if (!isFixedSchedule(entry) && seriesStep(entry) && last && dates.length < SHOWN_DATES) {
    const date = addSteps(last > asOf.todayIso ? last : asOf.todayIso, entry, 1);
    const endIso = dateToIsoDate(entry.repeat_end_date);
    if (!endIso || date <= endIso) dates.push({ date, times: [], estimated: true });
  }
  return dates.slice(0, SHOWN_DATES);
}

/**
 * Apply Keep / Skip next / Move this and following (D-CSM-026).
 */

import { dateToIsoDate } from '../../../calendarDate.js';
import { isFixedSchedule } from '../../schedule/fixedSlots.js';
import { instantMinutes } from '../../schedule/lateCompletion.js';
import { scheduleTimesFromEntry } from '../../schedule/scheduleTimes.js';
import { addDaysIso } from '../../schedule/seriesDates.js';
import { updateEntryFields } from '../entryRepository.js';
import {
  deleteOpenOccurrences,
  markSkipped,
  moveOpenOccurrence,
} from '../occurrenceRepository.js';
import { placementFields } from './seriesPlacement.js';

function addMinutesToTime(time, minutes) {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  const dayShift = Math.floor(total / 1440);
  const t = ((total % 1440) + 1440) % 1440;
  return {
    time: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`,
    dayShift,
  };
}

/**
 * Fixed schedule: move the series phase; open future slots are rebuilt by sync.
 */
async function shiftFixedSchedule(ctx, { waiting, shift, completedOn }) {
  const { db, entry, trace } = ctx;
  const anchor = dateToIsoDate(entry.schedule_anchor_date) || waiting.scheduled_date;
  const anchorBefore = placementFields(entry);
  const fields = { series_resumed_on: addDaysIso(completedOn, 1) };
  if (shift.minutes != null) {
    const times = scheduleTimesFromEntry(entry);
    const moved = addMinutesToTime(times[0], shift.minutes);
    fields.schedule_times = [moved.time];
    fields.schedule_anchor_date = addDaysIso(anchor, moved.dayShift);
  } else {
    fields.schedule_anchor_date = addDaysIso(anchor, shift.days);
  }
  const waitingAt = instantMinutes(waiting.scheduled_date, waiting.scheduled_time);
  const futureSlots = ctx.openRows.filter((o) => o.origin === 'schedule'
    && instantMinutes(o.scheduled_date, o.scheduled_time) >= waitingAt);
  // Undo restores the anchor; the sync then rebuilds these slots.
  await deleteOpenOccurrences(db, entry.id, futureSlots.map((o) => o.id), 'schedule');
  const updated = await updateEntryFields(db, entry.id, fields);
  trace.markEntryChanged();
  return { anchor_before: anchorBefore, anchor_after: placementFields(updated) };
}

/**
 * After it's done: shift every waiting planned date after the closed one.
 */
async function shiftPlannedDates(ctx, { closed, shift, remainingOpen }) {
  const { db, entry, trace } = ctx;
  const days = shift.days ?? Math.round((shift.minutes ?? 0) / 1440);
  const moved = [];
  if (!days) return moved;
  const closedAt = instantMinutes(closed.scheduled_date, closed.scheduled_time);
  const later = remainingOpen.filter((o) => o.origin === 'planned'
    && instantMinutes(o.scheduled_date, o.scheduled_time) > closedAt)
    .sort((a, b) => instantMinutes(b.scheduled_date, b.scheduled_time)
      - instantMinutes(a.scheduled_date, a.scheduled_time));
  for (const row of later) {
    trace.movedRow(row);
    moved.push(openSlot(row));
    await moveOpenOccurrence(db, {
      entryId: entry.id,
      occurrenceId: row.id,
      date: addDaysIso(row.scheduled_date, days),
    });
  }
  return moved;
}

function openSlot(row) {
  return {
    id: row.id,
    scheduled_date: row.scheduled_date,
    scheduled_time: row.scheduled_time ?? null,
    origin: row.origin,
    series_date: row.series_date ?? null,
    status: 'pending',
  };
}

/** What a rule changed, kept on the ledger so a date correction can re-apply it. */
const NO_EFFECTS = Object.freeze({ skipped: [], moved: [], anchor_before: null, anchor_after: null });

/**
 * @param {object} ctx
 * @param {object} params
 * @returns {Promise<{ skipped: object[], moved: object[], anchor_before: object|null, anchor_after: object|null }>}
 */
export async function applyNextChoice(ctx, {
  choice, closed, waiting, shift, completedOn, remainingOpen,
}) {
  if (choice === 'keep') return NO_EFFECTS;
  if (choice === 'skip_next') {
    await markSkipped(ctx.db, {
      entryId: ctx.entry.id,
      occurrenceId: waiting.id,
      userId: ctx.userId,
    });
    ctx.trace.closedRow(waiting);
    return { ...NO_EFFECTS, skipped: [openSlot(waiting)] };
  }
  if (isFixedSchedule(ctx.entry)) {
    return { ...NO_EFFECTS, ...await shiftFixedSchedule(ctx, { waiting, shift, completedOn }) };
  }
  const moved = await shiftPlannedDates(ctx, { closed, shift, remainingOpen });
  return { ...NO_EFFECTS, moved };
}

/**
 * Ledger record of how the rule ran, read back by a completion date correction.
 *
 * @param {{ explicit?: string|null, waiting?: object|null, effects?: object|null }} params
 */
export function lateRuleRecord({ explicit = null, waiting = null, effects = null }) {
  return {
    explicit: explicit || null,
    waiting: waiting
      ? { scheduled_date: waiting.scheduled_date, scheduled_time: waiting.scheduled_time ?? null }
      : null,
    effects: effects || NO_EFFECTS,
  };
}

/**
 * Create, edit reconciliation, and close (D-CSM-019, D-CSM-032).
 * None of these is undoable; they write no primary ledger event.
 */

import { dateToIsoDate } from '../../../calendarDate.js';
import { isFixedSchedule } from '../../schedule/fixedSlots.js';
import { slotHasStarted } from '../../schedule/occurrenceStatus.js';
import { normalizeTime, scheduleTimesFromEntry } from '../../schedule/scheduleTimes.js';
import { isSeriesDate, seriesStep } from '../../schedule/seriesDates.js';
import { insertCareScheduleEvent } from '../../schedule/scheduleEventLedger.js';
import {
  CARE_CLOSED_REASON_STOPPED,
  CARE_ITEM_STATUS_CLOSED,
  isItemClosed,
} from '../../item/itemStatus.js';
import { assertItemOpen } from './assertItemOpen.js';
import { CareCommandError } from '../careCommandError.js';
import { updateEntryFields } from '../entryRepository.js';
import {
  applyOpenOccurrencePauseCloseRule,
  closeAllOpen,
  deleteOpenOccurrences,
  insertOpenOccurrence,
  listClosedTimesOn,
  listOpenRows,
  moveOpenOccurrence,
} from '../occurrenceRepository.js';
import { recordedSeriesDays } from '../recordedSeriesDays.js';

/**
 * First occurrences of a new planned item — same transaction as the insert.
 *
 * @param {object} ctx
 * @param {{ firstDate: string, plannedDates?: string[] }} params
 */
export async function createInitialOccurrences(ctx, { firstDate: requested, plannedDates = [] }) {
  const { db, entry, trace, asOf } = ctx;
  const firstDate = requested || asOf.todayIso;
  if ((entry.care_planning || 'planned') === 'unplanned' || isItemClosed(entry)) {
    return { event: null, closesCare: true };
  }
  const times = scheduleTimesFromEntry(entry);
  if (!seriesStep(entry)) {
    for (const time of times) {
      trace.createdRow(await insertOpenOccurrence(db, {
        entryId: entry.id, date: firstDate, time, origin: 'planned',
      }), 'planned');
    }
  } else if (isFixedSchedule(entry)) {
    await updateEntryFields(db, entry.id, { schedule_anchor_date: firstDate });
  } else {
    trace.createdRow(await insertOpenOccurrence(db, {
      entryId: entry.id, date: firstDate, time: times.length === 1 ? times[0] : null, origin: 'computed',
    }), 'computed');
  }
  for (const date of plannedDates) {
    if (!date || date === firstDate) continue;
    trace.createdRow(await insertOpenOccurrence(db, {
      entryId: entry.id, date, time: times.length === 1 ? times[0] : null, origin: 'planned',
    }), 'planned');
  }
  // New care dated entirely after its end is born finished; nothing is lost.
  return { event: null, closesCare: true };
}

function sameTimes(a, b) {
  return JSON.stringify(scheduleTimesFromEntry(a)) === JSON.stringify(scheduleTimesFromEntry(b));
}

function cadenceChanged(before, after) {
  return (before.frequency || 'once') !== (after.frequency || 'once')
    || Number(before.frequency_interval ?? 1) !== Number(after.frequency_interval ?? 1)
    || Number(before.frequency_days ?? 0) !== Number(after.frequency_days ?? 0);
}

/**
 * Care that stops repeating keeps one day: the next one to come, or the latest
 * one still open. Without it the care would be left with no date at all.
 */
function dayKeptWithoutRepeat(openRows, hasStarted) {
  const day = (openRows.find((o) => !hasStarted(o)) || openRows.at(-1))?.scheduled_date;
  return openRows.filter((o) => o.scheduled_date === day);
}

/**
 * New times of day when dates are not generated from a fixed series. Booked
 * extra dates keep their own time, and so does a date that has started.
 */
async function applyTimes({ db, entry, trace }, hasStarted) {
  const times = scheduleTimesFromEntry(entry);
  const openRows = await listOpenRows(db, entry.id);
  if (seriesStep(entry)) {
    if (times.length !== 1) return;
    for (const row of openRows.filter((o) => o.origin === 'computed' && !hasStarted(o))) {
      await moveOpenOccurrence(db, {
        entryId: entry.id, occurrenceId: row.id, date: row.scheduled_date, time: times[0],
      });
    }
    return;
  }
  // One-time care: its day holds one dose per time, open or recorded.
  const day = openRows[0]?.scheduled_date;
  const rows = openRows.filter((o) => o.scheduled_date === day);
  if (!rows.length) return;
  const held = new Set(rows.map((o) => normalizeTime(o.scheduled_time)));
  const recorded = (await listClosedTimesOn(db, entry.id, day)).filter((t) => !held.has(t));
  const missing = times.filter((t) => !held.has(t) && !recorded.includes(t));
  const surplus = rows.filter((o) => !times.includes(normalizeTime(o.scheduled_time)));
  // A recorded dose whose time changed is still that dose, so it is not due again.
  const retimed = recorded.filter((t) => !times.includes(t)).length;
  missing.splice(0, Math.min(retimed, Math.max(0, missing.length - surplus.length)));
  for (const row of surplus) {
    if (missing.length) {
      await moveOpenOccurrence(db, {
        entryId: entry.id, occurrenceId: row.id, date: day, time: missing.shift(),
      });
    } else {
      await deleteOpenOccurrences(db, entry.id, [row.id]);
    }
  }
  for (const time of missing) {
    trace.createdRow(await insertOpenOccurrence(db, {
      entryId: entry.id, date: day, time, origin: 'planned',
    }), 'planned');
  }
}

/**
 * New times after a dose was recorded today: the series has to carry on from
 * today, not from its next open date, so a time still to come is not lost. The
 * sync leaves out what the recorded doses cover (D-CSM-042).
 */
async function restartsToday({ db, entry, asOf }, before) {
  const anchor = dateToIsoDate(before.schedule_anchor_date);
  if (sameTimes(before, entry) || !anchor || !isSeriesDate(anchor, before, asOf.todayIso)) return false;
  const day = (await recordedSeriesDays(db, entry.id, asOf.todayIso)).get(asOf.todayIso);
  return Boolean(day?.recorded.length);
}

/**
 * Apply schedule edits made through PUT as commands (D-CSM-032).
 *
 * @param {object} ctx context after the row update (entry = new values)
 * @param {{ before: object, requestedNextDate?: string|null }} params
 */
export async function reconcileScheduleEdit(ctx, { before, requestedNextDate = null }) {
  assertItemOpen(ctx.entry);
  const { db, entry, openRows, asOf, trace } = ctx;
  const changes = [];
  if ((entry.care_planning || 'planned') === 'unplanned' || isItemClosed(entry)) {
    return { event: null, result: { changes } };
  }
  const wasFixed = isFixedSchedule(before);
  const isFixed = isFixedSchedule(entry);
  const nowStarted = (o) => slotHasStarted({ date: o.scheduled_date, time: o.scheduled_time }, asOf);
  let anchorFields = null;

  if (wasFixed && !isFixed) {
    const kept = seriesStep(entry) ? [] : dayKeptWithoutRepeat(openRows, nowStarted);
    await applyOpenOccurrencePauseCloseRule(db, {
      entryId: entry.id,
      rows: openRows.filter((o) => !kept.includes(o)),
      asOf,
      trace,
      onlyOrigin: 'schedule',
    });
    for (const row of kept) {
      await moveOpenOccurrence(db, {
        entryId: entry.id, occurrenceId: row.id, date: row.scheduled_date, origin: 'planned',
      });
    }
    changes.push(seriesStep(entry) ? 'fixed_to_after_done' : 'repeat_removed');
  } else if (!wasFixed && isFixed) {
    const computed = openRows.filter((o) => o.origin === 'computed');
    const anchor = requestedNextDate || openRows[0]?.scheduled_date || asOf.todayIso;
    await deleteOpenOccurrences(db, entry.id, computed.map((o) => o.id), 'computed');
    anchorFields = { schedule_anchor_date: anchor, series_resumed_on: null };
    changes.push('after_done_to_fixed');
  } else if (isFixed) {
    const future = openRows.filter((o) => o.origin === 'schedule' && !nowStarted(o));
    const rebuild = cadenceChanged(before, entry) || !sameTimes(before, entry)
      || (requestedNextDate && requestedNextDate !== openRows[0]?.scheduled_date);
    if (rebuild) {
      // A time that stays keeps its date, unless that day has all its doses:
      // the sync reads it to tell which new time a recorded dose moved to
      // (D-CSM-042).
      const dateMoved = requestedNextDate && requestedNextDate !== openRows[0]?.scheduled_date;
      const times = scheduleTimesFromEntry(entry);
      const days = await recordedSeriesDays(db, entry.id, asOf.todayIso);
      const isFull = (date) => (days.get(date)?.recorded.length ?? 0) >= times.length;
      const replaced = future.filter((o) => dateMoved || cadenceChanged(before, entry)
        || !times.includes(o.scheduled_time) || isFull(o.scheduled_date));
      await deleteOpenOccurrences(db, entry.id, replaced.map((o) => o.id), 'schedule');
      let anchor = future[0]?.scheduled_date || dateToIsoDate(entry.schedule_anchor_date) || asOf.todayIso;
      let resumedOn = null;
      if (dateMoved) {
        anchor = requestedNextDate;
      } else if (await restartsToday(ctx, before)) {
        if (cadenceChanged(before, entry)) {
          anchor = asOf.todayIso;
        } else {
          // Same repeat: keep the anchor (a month-end series stays on the 31st)
          // and only stop earlier days from being generated again.
          anchor = dateToIsoDate(before.schedule_anchor_date);
          resumedOn = asOf.todayIso;
        }
      }
      anchorFields = { schedule_anchor_date: anchor, series_resumed_on: resumedOn };
      changes.push('fixed_rebuilt');
    }
  } else if (requestedNextDate && openRows.length && requestedNextDate !== openRows[0].scheduled_date) {
    const target = openRows[0];
    const moved = await moveOpenOccurrence(db, {
      entryId: entry.id,
      occurrenceId: target.id,
      date: requestedNextDate,
      origin: target.origin === 'computed' ? 'planned' : target.origin,
    });
    if (!moved) {
      throw new CareCommandError(409, 'date_already_planned', 'Another open date already uses that day');
    }
    changes.push('next_date_moved');
  }

  if (!isFixed && !sameTimes(before, entry)) {
    await applyTimes(ctx, nowStarted);
  }

  const endIso = dateToIsoDate(entry.repeat_end_date);
  if (endIso) {
    await applyOpenOccurrencePauseCloseRule(db, {
      entryId: entry.id,
      rows: openRows.filter((o) => o.scheduled_date > endIso),
      asOf,
      trace,
    });
  }
  if (anchorFields) await updateEntryFields(db, entry.id, anchorFields);
  if (changes.length) {
    await insertCareScheduleEvent(db, {
      healthEntryId: entry.id,
      eventType: 'schedule_changed',
      actorUserId: ctx.userId,
      payload: { changes },
    });
  }
  return { event: null, result: { changes } };
}

/**
 * Close a care item and every open date (Archive / legacy Close).
 *
 * @param {object} ctx
 */
export async function closeSeriesCommand(ctx) {
  assertItemOpen(ctx.entry);
  const { db, entry, userId, asOf, trace } = ctx;
  await closeAllOpen(db, entry.id, userId, 'system', { asOf, trace });
  const once = !seriesStep(entry);
  await db.query(
    `UPDATE care_items SET status = $4,
       care_closed_reason = $5,
       completed_on = CASE WHEN $1 THEN COALESCE(completed_on, $2::date) ELSE completed_on END,
       completed_at = CASE WHEN $1 THEN COALESCE(completed_at, NOW()) ELSE completed_at END,
       repeat_end_date = CASE WHEN $1 THEN NULL ELSE ($2::date - 1) END,
       next_due_date = NULL, paused_since = NULL, paused_until = NULL, updated_at = NOW()
     WHERE id = $3`,
    [once, asOf.todayIso, entry.id, CARE_ITEM_STATUS_CLOSED, CARE_CLOSED_REASON_STOPPED],
  );
  return { event: null, closesCare: true };
}

/** @deprecated Reopen removed (CARE-STATUS-R-011); route deleted — stub for barrel export. */
export async function reopenSeriesCommand() {
  throw new CareCommandError(404, 'route_removed', 'Reopen is not available');
}


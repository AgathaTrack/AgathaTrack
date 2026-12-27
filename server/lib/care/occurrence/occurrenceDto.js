/**
 * Wire shapes for open occurrences and care item read additions
 * (`open_occurrences`, `as_of`, `estimated_next`) — D-CIE-028.
 */

import { dateToIsoDate } from '../../calendarDate.js';
import { expectedFixedSlots, isFixedSchedule } from '../schedule/fixedSlots.js';
import { estimatedNextWhileOverdue } from '../schedule/nextComputed.js';
import {
  OCCURRENCE_STATUS_OVERDUE,
  occurrenceStatus,
} from '../schedule/occurrenceStatus.js';
import { seriesStep } from '../schedule/seriesDates.js';
import { asOfToWire } from './careAsOf.js';
import { defaultResumeDate } from './commands/postpone.js';
import { resumedCandidate } from './syncOpenOccurrences.js';

/**
 * @param {object} row normalized open row
 * @param {object} entry
 * @param {{ todayIso: string, nowTimeIso: string }} asOf
 */
export function openOccurrenceToWire(row, entry, asOf) {
  return {
    id: row.id,
    scheduled_date: row.scheduled_date,
    scheduled_time: row.scheduled_time,
    status: occurrenceStatus({ occurrence: row, entry, asOf }),
    origin: row.origin || 'computed',
  };
}

/**
 * An automatic resume fell due but would have ended the care, so it is waiting
 * for the owner (D-CSM-037). A single read has already run the catch-up, and by
 * the next day the tick has, so a pause that is still there is held. On the day
 * itself a list read may be ahead of the tick and checks the dates.
 */
function isResumeHeld(entry, openRows, asOf, caughtUp) {
  const candidate = resumedCandidate(entry, asOf);
  if (!candidate) return false;
  if (caughtUp || candidate.series_resumed_on < asOf.todayIso) return true;
  return openRows.length === 0
    && isFixedSchedule(candidate)
    && expectedFixedSlots({ entry: candidate, todayIso: asOf.todayIso }).length === 0;
}

/**
 * Read additions for one care item.
 *
 * @param {object} entry health_entries row
 * @param {object[]} openRows normalized open rows (ascending)
 * @param {{ todayIso: string, nowTimeIso: string, timeZone: string }} asOf
 * @param {{ caughtUp?: boolean }} [options] true when the item was synced for this read
 */
export function careItemReadAdditions(entry, openRows, asOf, { caughtUp = false } = {}) {
  const visible = (entry.status || 'active') === 'active' || entry.status === 'paused';
  const open = visible ? openRows.map((row) => openOccurrenceToWire(row, entry, asOf)) : [];
  let estimatedNext = null;
  if (
    entry.status === 'active'
    && seriesStep(entry)
    && !isFixedSchedule(entry)
    && open.length === 1
    && open[0].status === OCCURRENCE_STATUS_OVERDUE
  ) {
    estimatedNext = {
      date: estimatedNextWhileOverdue({ entry, todayIso: asOf.todayIso }),
      basis: 'done_today',
    };
  }
  return {
    open_occurrences: open,
    as_of: asOfToWire(asOf),
    estimated_next: estimatedNext,
    schedule_anchor_date: dateToIsoDate(entry.schedule_anchor_date),
    late_completion_choice: entry.late_completion_choice ?? null,
    paused_until: dateToIsoDate(entry.paused_until),
    paused_since: dateToIsoDate(entry.paused_since),
    resume_held: isResumeHeld(entry, openRows, asOf, caughtUp),
    resume_default_date: entry.status === 'paused' ? defaultResumeDate(entry, openRows, asOf) : null,
  };
}

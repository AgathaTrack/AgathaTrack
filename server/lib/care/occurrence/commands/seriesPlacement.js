/**
 * Where a Fixed schedule's dates fall, and the generated dates that follow it.
 */

import { dateToIsoDate } from '../../../calendarDate.js';
import { instantMinutes } from '../../schedule/lateCompletion.js';
import { deleteOpenOccurrences, listOpenRows } from '../occurrenceRepository.js';

/** @param {object} entry @returns {object} the fields that place the series */
export function placementFields(entry) {
  return {
    schedule_anchor_date: dateToIsoDate(entry.schedule_anchor_date),
    series_resumed_on: dateToIsoDate(entry.series_resumed_on),
    schedule_times: entry.schedule_times ?? null,
  };
}

/** Field by field: a snapshot read back from jsonb does not keep key order. */
export function samePlacement(entry, snapshot) {
  return Object.entries(placementFields(entry))
    .every(([key, value]) => JSON.stringify(value) === JSON.stringify(snapshot[key] ?? null));
}

/** Drop open generated dates after `fromAt`; the next sync rebuilds what is due. */
export async function dropGeneratedAfter(db, entryId, fromAt) {
  const later = (await listOpenRows(db, entryId)).filter(
    (o) => (o.origin === 'schedule' || o.origin === 'computed')
      && instantMinutes(o.scheduled_date, o.scheduled_time) > fromAt,
  );
  return deleteOpenOccurrences(db, entryId, later.map((o) => o.id));
}

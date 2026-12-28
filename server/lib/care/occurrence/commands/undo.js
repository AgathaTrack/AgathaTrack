/**
 * Undo reverses a whole command (D-CSM-029).
 *
 * Reversal is defensive: it only touches rows still in the state the command
 * left them in. A created next date is deleted only while it is still an open
 * `computed` date; `planned` and `schedule` dates are never deleted (unless
 * the command itself created them as its product, e.g. Plan another date).
 */

import { dateToIsoDate } from '../../../calendarDate.js';
import {
  SCHEDULE_EVENT_RESCHEDULED,
  SCHEDULE_EVENT_SCOPE_CHANGED,
  SCHEDULE_EVENT_UNDONE,
  UNDOABLE_EVENT_TYPES,
} from '../../schedule/scheduleEventLedger.js';
import { CareCommandError, badRequest } from '../careCommandError.js';
import { assertCanCorrectRecord, assertCanUndoEvent } from '../commandAccess.js';
import { updateEntryFields } from '../entryRepository.js';
import { runObservationUndoHooks } from '../../observations/observationCompletionHooks.js';
import {
  deleteOpenOccurrences,
  findOccurrence,
  moveOpenOccurrence,
  reopenClosedOccurrence,
  restoreOccurrence,
} from '../occurrenceRepository.js';
import {
  CARE_CLOSED_REASON_ENDED,
  CARE_CLOSED_REASON_STOPPED,
  isItemClosed,
} from '../../item/itemStatus.js';
import { instantMinutes } from '../../schedule/lateCompletion.js';
import { assertItemOpen } from './assertItemOpen.js';
import { dropGeneratedAfter, samePlacement } from './seriesPlacement.js';

async function loadUndoableEvents(db, entryId) {
  const result = await db.query(
    `SELECT * FROM care_schedule_events
     WHERE health_entry_id = $1 AND event_type = ANY($2::text[])
       AND undone_at IS NULL AND payload IS NOT NULL
     ORDER BY occurred_at DESC, created_at DESC`,
    [entryId, UNDOABLE_EVENT_TYPES],
  );
  return result.rows;
}

/** Date moves are undone whole or not at all (CARE-SCHEDULE-MANAGEMENT-R-016). */
const PLACEMENT_EVENT_TYPES = new Set([SCHEDULE_EVENT_RESCHEDULED, SCHEDULE_EVENT_SCOPE_CHANGED]);

function undoUnavailable() {
  return new CareCommandError(
    409,
    'undo_unavailable',
    'This care has changed since the move, so it can no longer be undone. Nothing has changed.',
  );
}

async function assertMoveStillStands(ctx, event) {
  const { db, entry } = ctx;
  if (event.event_type === SCHEDULE_EVENT_SCOPE_CHANGED) {
    // Anything since then was done on the moved series; its own undo clears the way.
    const later = await db.query(
      `SELECT 1 FROM care_schedule_events
       WHERE health_entry_id = $1 AND id <> $2 AND undone_at IS NULL AND event_type <> $3
         AND (occurred_at, created_at) >= ($4, $5) LIMIT 1`,
      [entry.id, event.id, SCHEDULE_EVENT_UNDONE, event.occurred_at, event.created_at],
    );
    if (later.rows.length > 0) throw undoUnavailable();
    return;
  }
  for (const moved of event.payload.moved || []) {
    const row = await findOccurrence(db, entry.id, moved.id);
    if (row?.status !== 'pending' || row.scheduled_date !== dateToIsoDate(event.to_date)) throw undoUnavailable();
  }
}

async function reverse(ctx, event, { restoreEntry }) {
  const { db, entry, asOf } = ctx;
  const payload = event.payload || {};
  const created = payload.created || [];
  const primary = created.filter((c) => c.primary).map((c) => c.id);
  const computed = created.filter((c) => !c.primary && c.origin === 'computed').map((c) => c.id);
  const rebuilt = created.filter((c) => !c.primary && c.origin === 'schedule').map((c) => c.id);
  await deleteOpenOccurrences(db, entry.id, primary);
  await deleteOpenOccurrences(db, entry.id, computed, 'computed');
  if (payload.entry_before && restoreEntry) {
    await deleteOpenOccurrences(db, entry.id, rebuilt, 'schedule');
  }

  for (const moved of payload.moved || []) {
    const back = await moveOpenOccurrence(db, {
      entryId: entry.id,
      occurrenceId: moved.id,
      date: moved.scheduled_date,
      origin: moved.origin,
    });
    if (!back && PLACEMENT_EVENT_TYPES.has(event.event_type)) throw undoUnavailable();
  }

  const restored = [];
  for (const before of [...(payload.closed || []), ...(payload.recorded || [])]) {
    const current = await findOccurrence(db, entry.id, before.id);
    if (!current || current.status === 'pending') continue;
    const row = await restoreOccurrence(db, entry.id, before);
    if (row) restored.push(row);
  }
  for (const before of payload.reopened || []) {
    const current = await findOccurrence(db, entry.id, before.id);
    if (current?.status === 'pending') await restoreOccurrence(db, entry.id, before);
  }

  if (payload.entry_before && restoreEntry) {
    // A slot this command both rebuilt and closed was reopened just above.
    await deleteOpenOccurrences(db, entry.id, rebuilt, 'schedule');
    // Upcoming dates generated since belong to the series being undone.
    if (!samePlacement(entry, payload.entry_before)) {
      await dropGeneratedAfter(db, entry.id, instantMinutes(asOf.todayIso, asOf.nowTimeIso ?? '00:00'));
    }
    await updateEntryFields(db, entry.id, payload.entry_before);
    if ((payload.entry_before.status || 'active') === 'active') {
      await db.query(
        'UPDATE care_items SET care_closed_reason = NULL WHERE id = $1',
        [entry.id],
      );
    }
  }
  await runObservationUndoHooks(ctx, event);
  return restored;
}

/**
 * @param {object} ctx command context
 * @param {{ undoToken?: string|null, occurrenceId?: string|null }} params
 */
function assertUndoAllowedOnClosedItem(entry, event, isLatest) {
  if (isLatest && undoReopensCare(entry, event)) return;
  throw new CareCommandError(409, 'care_item_closed', 'This care is closed');
}

/** Only a completion that finished the care can be undone once it is closed. */
export function undoReopensCare(entry, event) {
  const reason = entry.care_closed_reason || CARE_CLOSED_REASON_ENDED;
  return reason !== CARE_CLOSED_REASON_STOPPED
    && event.event_type === 'completed'
    && Boolean(event.payload?.entry_before)
    && (event.payload.entry_before.status || 'active') === 'active';
}

export async function undoCommand(ctx, { undoToken = null, occurrenceId = null } = {}) {
  const { db } = ctx;
  const events = await loadUndoableEvents(db, ctx.entry.id);
  let event = events[0] || null;
  if (undoToken) {
    event = events.find((e) => e.id === undoToken) || null;
    if (!event) throw new CareCommandError(409, 'undo_stale', 'This action can no longer be undone');
  } else if (occurrenceId) {
    event = events.find((e) => e.health_occurrence_id === occurrenceId
      && e.event_type === 'completed') || null;
  }
  if (!event) {
    if (isItemClosed(ctx.entry)) {
      throw new CareCommandError(409, 'care_item_closed', 'This care is closed');
    }
    throw badRequest('nothing_to_undo', 'No schedule action to undo');
  }

  await assertCanUndoEvent(ctx, event);

  const isLatest = events[0]?.id === event.id;
  if (isItemClosed(ctx.entry)) {
    assertUndoAllowedOnClosedItem(ctx.entry, event, isLatest);
  }
  if (PLACEMENT_EVENT_TYPES.has(event.event_type)) await assertMoveStillStands(ctx, event);
  const restored = await reverse(ctx, event, { restoreEntry: isLatest });
  await db.query('UPDATE care_schedule_events SET undone_at = NOW() WHERE id = $1', [event.id]);
  const stillThere = event.health_occurrence_id
    ? await findOccurrence(db, ctx.entry.id, event.health_occurrence_id)
    : null;

  return {
    event: {
      type: SCHEDULE_EVENT_UNDONE,
      occurrenceId: stillThere ? event.health_occurrence_id : null,
      extra: { undone_event_id: event.id, undone_type: event.event_type },
    },
    result: {
      undoneType: event.event_type,
      occurrence: restored[0] || null,
    },
  };
}

/**
 * Deleting a weigh-in's weight entry undoes that completion (UN-5).
 *
 * @param {object} ctx
 * @param {{ occurrenceId: string }} params
 */
export async function undoCompletionOfOccurrence(ctx, { occurrenceId }) {
  assertItemOpen(ctx.entry);
  const events = await loadUndoableEvents(ctx.db, ctx.entry.id);
  const event = events.find((e) => e.health_occurrence_id === occurrenceId
    && e.event_type === 'completed');
  if (event) return undoCommand(ctx, { undoToken: event.id });
  const row = await findOccurrence(ctx.db, ctx.entry.id, occurrenceId);
  if (row) await assertCanCorrectRecord(ctx, row);
  const reopened = await reopenClosedOccurrence(ctx.db, occurrenceId);
  return { event: null, result: { undoneType: null, occurrence: reopened } };
}

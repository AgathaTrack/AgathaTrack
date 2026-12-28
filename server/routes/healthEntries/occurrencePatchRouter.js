/**
 * One occurrence: read it for the occurrence screen (§18.7.1) and edit a
 * completed one — notes, provider, and when it was done (D-CSM-034).
 */

import { asyncHandler } from '../../lib/http/asyncHandler.js';
import { dateToIsoDate, normalizeCalendarDateInput } from '../../lib/calendarDate.js';
import {
  changeCompletionDateCommand,
  normalizeOccurrenceRow,
  openOccurrenceToWire,
  resolveCareAsOfForRead,
  syncCareItemForRead,
  undoReopensCare,
  updateCompletedDetails,
} from '../../lib/care/occurrence/index.js';
import { assertCanChooseLateRule, occurrencePermissions } from '../../lib/care/occurrence/commandAccess.js';
import { isItemClosed } from '../../lib/care/item/itemStatus.js';
import { UNDOABLE_EVENT_TYPES } from '../../lib/care/schedule/scheduleEventLedger.js';
import { resolveProviderUsedPatch } from '../../lib/care/providerUsed.js';
import { occurrenceNeighborsForRead } from '../../lib/health/occurrenceNeighbors.js';
import { careItemWire, commandResponse, occurrenceToMap } from '../../lib/care/item/index.js';
import { extractUserId } from './shared.js';
import { handleCommand, loadEntry, loadOccurrence } from './occurrencesRouter.js';

const DETAIL_FIELDS = [
  'notes', 'provider_contact_id', 'providerContactId', 'provider_typed_name', 'providerTypedName',
];

/**
 * Closed rows: done, skipped, or Not recorded. Open rows: the live status.
 */
function occurrenceStatusFor(row, entry, asOf) {
  if (row.status === 'completed') return 'done';
  if (row.status === 'not_recorded') return 'not_recorded';
  if (row.status === 'skipped') return 'skipped';
  return openOccurrenceToWire(normalizeOccurrenceRow(row), entry, asOf).status;
}

async function lastUndoableEvent(pool, entryId) {
  const result = await pool.query(
    `SELECT event_type, health_occurrence_id, actor_user_id, payload FROM care_schedule_events
     WHERE health_entry_id = $1 AND event_type = ANY($2::text[])
       AND undone_at IS NULL AND payload IS NOT NULL
     ORDER BY occurred_at DESC, created_at DESC
     LIMIT 1`,
    [entryId, UNDOABLE_EVENT_TYPES],
  );
  return result.rows[0] || null;
}

async function linkedWeight(pool, occurrenceId) {
  const result = await pool.query(
    `SELECT id, weight, unit, date, measurement_source
     FROM weight_entries WHERE health_occurrence_id = $1 LIMIT 1`,
    [occurrenceId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    value: Number(row.weight),
    unit: row.unit || 'kg',
    date: dateToIsoDate(row.date),
    measurement_source: row.measurement_source || 'guardian',
  };
}

async function skipReasonForOccurrence(pool, entryId, occurrenceId) {
  const result = await pool.query(
    `SELECT reason_code, reason_note FROM care_schedule_events
     WHERE health_entry_id = $1 AND health_occurrence_id = $2
       AND event_type = 'skipped' AND undone_at IS NULL
     ORDER BY occurred_at DESC, created_at DESC
     LIMIT 1`,
    [entryId, occurrenceId],
  );
  const row = result.rows[0];
  if (!row?.reason_code) return null;
  return { code: row.reason_code, note: row.reason_note || null };
}

/** The date correction applies the item's saved rule; a request cannot pick another. */
const LATE_RULE_FIELDS = [
  'next_choice', 'nextChoice', 'remember_choice', 'rememberChoice',
  'late_completion_choice', 'lateCompletionChoice',
];

function updateCompletedOn(pool, req, res, completedOn) {
  const occurrenceId = req.params.occId;
  const choosesLateRule = LATE_RULE_FIELDS.some((key) => Boolean(req.body?.[key]));
  return handleCommand(pool, req, res, {
    command: async (ctx) => {
      if (choosesLateRule) await assertCanChooseLateRule(ctx);
      return changeCompletionDateCommand(ctx, { occurrenceId, completedOn });
    },
    audit: (out) => ({
      action: 'health_occurrence.completed_on_changed',
      metadata: {
        occurrence_id: occurrenceId,
        moved_next_id: out.movedNextId,
        next_unchanged: out.nextUnchanged,
      },
    }),
    respond: async (out) => {
      const occurrence = occurrenceToMap(out.occurrence);
      return {
        body: {
          ...occurrence,
          ...(await commandResponse(pool, out, req, {
            occurrence,
            moved_next_id: out.movedNextId,
            next_unchanged: out.nextUnchanged,
          })),
        },
      };
    },
  });
}

export function registerOccurrencePatchRoutes(router, pool) {
  router.get('/:id/occurrences/:occId', asyncHandler(async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const entry = await loadEntry(pool, req.params.id, userId);
      if (!entry) return res.status(404).json({ error: 'Entry not found' });
      let occ = await loadOccurrence(pool, entry.id, req.params.occId);
      if (!occ) return res.status(404).json({ error: 'Occurrence not found', code: 'occurrence_not_found' });
      const synced = await syncCareItemForRead(pool, entry.id, req);
      const freshEntry = synced?.entry ?? entry;
      const asOf = synced?.asOf ?? await resolveCareAsOfForRead(pool, freshEntry, req);
      if (synced) {
        occ = await loadOccurrence(pool, entry.id, req.params.occId) ?? occ;
      }
      const entryWire = await careItemWire(pool, freshEntry, req, {
        openRows: synced?.openRows,
        asOf,
      });
      const last = await lastUndoableEvent(pool, entry.id);
      const event = last && isItemClosed(freshEntry) && !undoReopensCare(freshEntry, last) ? null : last;
      const body = {
        occurrence: { ...occurrenceToMap(occ), occurrence_status: occurrenceStatusFor(occ, freshEntry, asOf) },
        entry: entryWire,
        last_action: event
          ? { type: event.event_type, occurrence_id: event.health_occurrence_id || null }
          : null,
        permissions: occurrencePermissions({
          userId, canManage: entryWire.permissions.can_manage, event, row: occ,
        }),
      };
      const weight = await linkedWeight(pool, occ.id);
      if (weight) body.linked_weight = weight;
      body.skip_reason = await skipReasonForOccurrence(pool, entry.id, occ.id);
      const neighbors = await occurrenceNeighborsForRead(pool, freshEntry, occ.id, asOf);
      body.previous_occurrence = neighbors.previous_occurrence;
      body.next_occurrence = neighbors.next_occurrence;
      return res.json(body);
    } catch (err) {
      throw err;
    }
  }));

  router.patch('/:id/occurrences/:occId', asyncHandler(async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = req.body || {};
    const hasCompletedOn =
      Object.prototype.hasOwnProperty.call(body, 'completed_on')
      || Object.prototype.hasOwnProperty.call(body, 'completedOn');
    const rawCompletedOn = body.completed_on ?? body.completedOn;
    if (hasCompletedOn) {
      const completedOn = normalizeCalendarDateInput(rawCompletedOn);
      if (!completedOn) {
        return res.status(400).json({
          error: 'completed_on must be a date (YYYY-MM-DD)', code: 'invalid_completed_on',
        });
      }
      if (DETAIL_FIELDS.some((key) => body[key] !== undefined)) {
        return res.status(400).json({
          error: 'Change completed_on on its own', code: 'completed_on_with_other_fields',
        });
      }
      return updateCompletedOn(pool, req, res, completedOn);
    }

    try {
      const entryId = req.params.id;
      const entry = await loadEntry(pool, entryId, userId);
      if (!entry) return res.status(404).json({ error: 'Entry not found' });
      const occ = await loadOccurrence(pool, entryId, req.params.occId);
      if (!occ || occ.status !== 'completed') {
        return res.status(404).json({ error: 'Occurrence not found' });
      }
      const notes = typeof body.notes === 'string' ? body.notes : occ.notes || '';
      const providerPatch = await resolveProviderUsedPatch(pool, userId, body, entry.pet_id);
      if (providerPatch?.error) {
        return res.status(400).json({
          error: providerPatch.error,
          ...(providerPatch.code ? { code: providerPatch.code } : {}),
        });
      }
      const updatedRow = await updateCompletedDetails(pool, {
        entryId,
        occurrenceId: req.params.occId,
        notes,
        provider: providerPatch || null,
      });
      if (!updatedRow) {
        return res.status(404).json({ error: 'Occurrence not found' });
      }
      updatedRow.marked_by_name = occ.marked_by_name || null;
      return res.json(occurrenceToMap(updatedRow));
    } catch (err) {
      throw err;
    }
  }));
}

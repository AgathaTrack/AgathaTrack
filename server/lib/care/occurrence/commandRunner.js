/**
 * Shared frame for every care command (D-CSM-033):
 * catch-up sync → action → sync → one ledger event whose payload lets undo
 * reverse the whole command (D-CSM-029).
 */

import { assertCurrentVersion, careItemVersion, digest } from '../item/version.js';
import { CareCommandError } from './careCommandError.js';
import { assertMayCloseCare, closureImpact, closureRequest } from './closureGuard.js';
import { insertCareScheduleEvent } from '../schedule/scheduleEventLedger.js';
import { entrySnapshot, reloadEntry } from './entryRepository.js';
import { listOpenRows } from './occurrenceRepository.js';
import { projectNextDates } from './projectDates.js';
import { syncOpenOccurrences } from './syncOpenOccurrences.js';

function rowSnapshot(row) {
  return JSON.parse(JSON.stringify(row));
}

/** Records what a command changed, for undo. */
export class CommandTrace {
  /** @param {object} entry */
  constructor(entry) {
    this.entryBefore = entrySnapshot(entry);
    this.entryChanged = false;
    this.closed = [];
    this.created = [];
    this.moved = [];
    this.recorded = [];
    this.reopened = [];
  }

  /** @param {object} openRowBefore row before it was closed */
  closedRow(openRowBefore) {
    this.closed.push(rowSnapshot(openRowBefore));
  }

  /** @param {object} closedRowBefore Not recorded row before it was recorded */
  recordedRow(closedRowBefore) {
    this.recorded.push(rowSnapshot(closedRowBefore));
  }

  /** @param {object} closedRowBefore closed row the command opened again */
  reopenedRow(closedRowBefore) {
    this.reopened.push(rowSnapshot(closedRowBefore));
  }

  /**
   * @param {string} id
   * @param {string} origin
   * @param {boolean} [primary] the command's own product (deleted by undo whatever its origin)
   */
  createdRow(id, origin, primary = false) {
    if (id) this.created.push({ id, origin, primary });
  }

  /** @param {object} openRowBefore */
  movedRow(openRowBefore) {
    // Undo returns to the slot held before the command, not to a step inside it.
    if (this.moved.some((m) => m.id === openRowBefore.id)) return;
    this.moved.push({
      id: openRowBefore.id,
      scheduled_date: openRowBefore.scheduled_date,
      scheduled_time: openRowBefore.scheduled_time,
      origin: openRowBefore.origin,
    });
  }

  markEntryChanged() {
    this.entryChanged = true;
  }

  toPayload(extra = {}) {
    return {
      closed: this.closed,
      created: this.created,
      moved: this.moved,
      recorded: this.recorded,
      reopened: this.reopened,
      entry_before: this.entryChanged ? this.entryBefore : null,
      ...extra,
    };
  }
}

/** What the person saw in a preview, so the save can check it still holds. */
function previewToken({ dates, warnings, closesCare }) {
  return digest(['preview', dates, warnings ?? [], closesCare]);
}

/**
 * @typedef {object} CommandEvent
 * @property {string} type ledger event type
 * @property {string|null} [occurrenceId]
 * @property {string|null} [fromDate]
 * @property {string|null} [toDate]
 * @property {string|null} [reasonCode]
 * @property {string|null} [reasonNote]
 * @property {object} [extra] payload additions
 */

/**
 * @template T
 * @param {object} params
 * @param {import('pg').PoolClient} params.db
 * @param {object} params.entry locked health_entries row
 * @param {{ todayIso: string, nowTimeIso: string, timeZone?: string }} params.asOf
 * @param {string|null} params.userId
 * @param {{ proposal: unknown, confirmation: string|null }} [params.closure] what the request proposes (closureGuard.js)
 * @param {string|null} [params.expectedVersion] refuse when the item is newer than this
 * @param {string|null} [params.expectedPreview] refuse when the effect differs from this preview
 * @param {{ occurrenceId?: string|null }|null} [params.preview] describe the effect instead of
 *   saving it. The caller must roll back (previewCommand.js).
 * @param {(ctx: { db: any, entry: object, initialDates: { next_due_date: unknown, start_date: unknown }, asOf: object, userId: string|null, trace: CommandTrace, openRows: object[] }) => Promise<{ event: CommandEvent|null, result?: T }>} fn
 * @returns {Promise<T & { entry: object, openOccurrences: object[], undoToken: string|null }>}
 */
export async function executeCareCommand({
  db, entry, asOf, userId, closure = closureRequest(null), expectedVersion = null,
  expectedPreview = null, preview = null,
}, fn) {
  const initialDates = rowSnapshot({
    next_due_date: entry.next_due_date,
    start_date: entry.start_date,
  });
  const caughtUp = await syncOpenOccurrences(db, entry, asOf);
  const fresh = caughtUp.entry || await reloadEntry(db, entry.id);
  const trace = new CommandTrace(fresh);
  const openRows = await listOpenRows(db, fresh.id);
  const version = careItemVersion(fresh, openRows);
  if (expectedVersion != null) assertCurrentVersion(expectedVersion, version);
  const previousDates = preview ? await projectNextDates(db, fresh, asOf, {
    ...preview,
    fromIso: openRows.find((row) => row.id === preview.occurrenceId)?.scheduled_date ?? null,
  }) : null;
  const { event, result = {}, closesCare = false } = await fn({
    db, entry: fresh, initialDates, asOf, userId, trace, openRows,
  });

  const afterAction = await reloadEntry(db, fresh.id);
  const synced = await syncOpenOccurrences(db, afterAction, asOf);
  const computed = new Set(synced.createdComputed);
  for (const id of synced.created) trace.createdRow(id, computed.has(id) ? 'computed' : 'schedule');
  // The sync may finish the item (one-off done, end date reached); undo restores it.
  if ((synced.entry?.status || 'active') !== (fresh.status || 'active')) trace.markEntryChanged();

  if (preview) {
    const impact = await closureImpact({
      db, before: fresh, after: synced.entry, userId, version, request: closure,
    });
    const dates = await projectNextDates(db, synced.entry, asOf, { fromIso: result.previewFrom });
    return {
      version,
      previousDates,
      dates,
      warnings: result.warnings ?? [],
      ...impact,
      token: previewToken({ dates, warnings: result.warnings, closesCare: impact.closesCare }),
    };
  }

  const closedByChange = await assertMayCloseCare({
    db, before: fresh, after: synced.entry, event, closesCare, userId, version, request: closure,
  });
  if (expectedPreview !== null && expectedPreview !== previewToken({
    dates: await projectNextDates(db, synced.entry, asOf, { fromIso: result.previewFrom }),
    warnings: result.warnings,
    closesCare: closedByChange,
  })) {
    throw new CareCommandError(
      409,
      'preview_changed',
      'The dates changed while you were editing. Review the change again. Nothing has been saved.',
    );
  }

  let undoToken = null;
  if (event) {
    undoToken = await insertCareScheduleEvent(db, {
      healthEntryId: fresh.id,
      healthOccurrenceId: event.occurrenceId ?? null,
      eventType: event.type,
      fromDate: event.fromDate ?? null,
      toDate: event.toDate ?? null,
      reasonCode: event.reasonCode ?? null,
      reasonNote: event.reasonNote ?? null,
      actorUserId: userId,
      payload: trace.toPayload(event.extra),
    });
  }

  return {
    ...result,
    entry: synced.entry,
    openOccurrences: await listOpenRows(db, fresh.id),
    // Closing by an edit or a move is permanent (D-CSM-037).
    undoToken: closedByChange ? null : undoToken,
  };
}

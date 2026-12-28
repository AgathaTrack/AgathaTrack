/**
 * Care item responses with open occurrences, `as_of` and `estimated_next`
 * (D-CIE-028). List reads use one query for all open occurrences.
 */

import { normalizePetHomeTimezone, wallClockInTimeZone } from '../../petHomeTimezone.js';
import {
  careAsOfForZone,
  careItemReadAdditions,
  filterOpenRowsForListRead,
  listCompletionsTodayByEntry,
  listLastDoneByEntry,
  listOpenRows,
  listOpenRowsByEntry,
  resolveCareAsOf,
} from '../occurrence/index.js';
import { careClockFromRequest } from '../occurrence/careAsOf.js';
import { careItemManagementByPet } from '../../petAccess.js';
import { extractUserId } from '../../requireAuth.js';
import { healthEntryToMap } from './entryMap.js';
import { isItemClosed } from './itemStatus.js';
import { careFieldVersions, careItemVersion } from './version.js';

/**
 * `last_done { occurrence_id, completed_on, time }` — time is when it was
 * marked, in the pet's home zone (agenda "Done · 08:12", D-CIE-025).
 */
function lastDoneToWire(row, timeZone) {
  if (!row) return null;
  return {
    occurrence_id: row.id,
    completed_on: row.completed_on,
    time: row.marked_at ? wallClockInTimeZone(timeZone, new Date(row.marked_at)).nowTimeIso : null,
  };
}

/**
 * One slot completed on the item's pet-home today (multi-line care cards).
 *
 * @param {object} row normalized completed occurrence
 * @param {string} timeZone pet home timezone
 */
function completionTodayToWire(row, timeZone) {
  return {
    occurrence_id: row.id,
    scheduled_date: row.scheduled_date,
    scheduled_time: row.scheduled_time,
    completed_on: row.completed_on,
    time: row.marked_at ? wallClockInTimeZone(timeZone, new Date(row.marked_at)).nowTimeIso : null,
  };
}

function completionsTodayToWire(rows, timeZone) {
  return (rows || []).map((row) => completionTodayToWire(row, timeZone));
}

/**
 * What the caller may do with this item, and item Notes only for people who
 * manage it (PEOPLE-CARE-TEAM-R-053). No caller means no management access.
 */
function viewerFields(entry, { manageable, owned }) {
  const canManage = manageable.has(entry.pet_id);
  const ownsOpenItem = owned.has(entry.pet_id) && !isItemClosed(entry);
  return {
    ...(canManage ? {} : { notes: '' }),
    permissions: {
      can_manage: canManage,
      can_close: ownsOpenItem,
      can_delete: ownsOpenItem,
    },
  };
}

function callerId(req) {
  return req?.headers ? extractUserId(req) : null;
}

/**
 * @param {import('pg').Pool|import('pg').PoolClient} db
 * @param {object} entry health_entries row
 * @param {import('express').Request|null} req
 * @param {object} [options]
 * @param {object[]} [options.openRows]
 * @param {object} [options.asOf]
 */
export async function careItemWire(db, entry, req, { openRows = null, asOf = null } = {}) {
  const clock = asOf || await resolveCareAsOf(db, entry, req);
  const rows = openRows || await listOpenRows(db, entry.id);
  const lastDone = (await listLastDoneByEntry(db, [entry.id])).get(entry.id);
  const completionsToday = (
    await listCompletionsTodayByEntry(db, [{ id: entry.id, todayIso: clock.todayIso }])
  ).get(entry.id);
  const access = await careItemManagementByPet(db, [entry.pet_id], callerId(req));
  return {
    ...healthEntryToMap(entry),
    ...viewerFields(entry, access),
    ...careItemReadAdditions(entry, rows, clock, { caughtUp: true }),
    ...(access.manageable.has(entry.pet_id) ? {
      version: careItemVersion(entry, rows),
      field_versions: careFieldVersions(entry),
    } : {}),
    last_done: lastDoneToWire(lastDone, clock.timeZone),
    completions_today: completionsTodayToWire(completionsToday, clock.timeZone),
  };
}

/**
 * @param {import('pg').Pool} db
 * @param {object[]} entries rows joined with `pet_home_timezone`
 * @param {import('express').Request} req
 */
export async function careItemsWire(db, entries, req) {
  const ids = entries.map((e) => e.id);
  const openByEntry = await listOpenRowsByEntry(db, ids);
  const lastDoneByEntry = await listLastDoneByEntry(db, ids);
  const requestClock = careClockFromRequest(req);
  const now = new Date();
  const byZone = new Map();
  const entryToday = entries.map((entry) => {
    const zone = normalizePetHomeTimezone(entry.pet_home_timezone);
    if (!byZone.has(zone)) byZone.set(zone, careAsOfForZone(zone, requestClock, now));
    const zoneClock = byZone.get(zone);
    return { id: entry.id, todayIso: zoneClock.todayIso };
  });
  const completionsTodayByEntry = await listCompletionsTodayByEntry(db, entryToday);
  const access = await careItemManagementByPet(db, entries.map((e) => e.pet_id), callerId(req));
  return entries.map((entry) => {
    const zone = normalizePetHomeTimezone(entry.pet_home_timezone);
    const zoneClock = byZone.get(zone);
    const openRows = filterOpenRowsForListRead(
      entry,
      openByEntry.get(entry.id) || [],
      zoneClock,
    );
    return {
      ...healthEntryToMap(entry),
      ...viewerFields(entry, access),
      ...careItemReadAdditions(entry, openRows, zoneClock),
      last_done: lastDoneToWire(lastDoneByEntry.get(entry.id), zone),
      completions_today: completionsTodayToWire(completionsTodayByEntry.get(entry.id), zone),
    };
  });
}

/**
 * Standard command response body.
 *
 * @param {import('pg').Pool} db
 * @param {object} out runCareCommand result
 * @param {import('express').Request} req
 * @param {object} [extra]
 */
export async function commandResponse(db, out, req, extra = {}) {
  const entry = await careItemWire(db, out.entry, req, { openRows: out.openOccurrences, asOf: out.asOf });
  return {
    ...extra,
    entry,
    next_due_date: entry.next_due_date,
    undo_token: out.undoToken ?? null,
  };
}

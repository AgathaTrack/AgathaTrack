/**
 * Read-only care schedule projection for a date window.
 *
 * Materialised health_occurrences win over simulated slots. from_completion rhythms
 * do not guess dates beyond an unresolved completion-dependent hop.
 */

import { dateToIsoDate } from '../../calendarDate.js';
import {
  isEntrySeriesClosed,
  isOccurrenceDateWithinSeries,
} from '../item/seriesLifecycle.js';
import { advanceByFrequency } from '../../recurrenceHelper.js';
import { scheduleTimesFromEntry } from '../item/scheduling.js';
import { isSlotCoveredByRecord } from './recordedDays.js';
export const PROJECTION_STATUS_COMPLETE = 'complete';
export const PROJECTION_STATUS_PARTIALLY_INDETERMINATE = 'partially_indeterminate';

export const CERTAINTY_COMPLETE = 'complete';
export const CERTAINTY_CONDITIONAL_ON_FUTURE_COMPLETION = 'conditional_on_future_completion';

export const UNCERTAINTY_REASON_FROM_COMPLETION_PENDING = 'from_completion_pending';
export const UNCERTAINTY_REASON_FROM_COMPLETION_CHAIN = 'from_completion_chain';

/**
 * @param {string} dateIso
 * @param {string} startsOn
 * @param {string} endsOn
 */
export function isDateInCareWindow(dateIso, startsOn, endsOn) {
  return dateIso >= startsOn && dateIso <= endsOn;
}

/**
 * @param {string|null|undefined} time
 */
function slotKey(dateIso, time) {
  const t = time == null || time === '' ? '__all_day__' : String(time).slice(0, 5);
  return `${dateIso}|${t}`;
}

/**
 * @param {object} entry
 */
function entryCareFamily(entry) {
  return entry.care_family ?? null;
}

/**
 * @param {object} entry
 * @param {'materialised'|'projected'} source
 */
function certaintyForItem(entry, source) {
  if (source === 'materialised') {
    return CERTAINTY_COMPLETE;
  }
  const anchor = entry.recurrence_anchor || 'from_completion';
  return anchor === 'from_completion'
    ? CERTAINTY_CONDITIONAL_ON_FUTURE_COMPLETION
    : CERTAINTY_COMPLETE;
}

/**
 * @param {object} entry
 * @param {string} dateIso
 * @param {string|null} time
 * @param {'materialised'|'projected'} source
 * @param {string} status
 * @param {string|null} occurrenceId
 */
function buildItem(entry, dateIso, time, source, status, occurrenceId = null) {
  return {
    health_entry_id: entry.id,
    occurrence_id: occurrenceId,
    scheduled_date: dateIso,
    scheduled_time: time == null || time === '' ? null : String(time).slice(0, 5),
    status,
    source,
    certainty: certaintyForItem(entry, source),
    name: entry.name || '',
    type: entry.type,
    care_family: entryCareFamily(entry),
  };
}

/**
 * @param {object} entry
 * @param {object} occurrence
 */
function materialisedItem(entry, occurrence) {
  const dateIso = dateToIsoDate(occurrence.scheduled_date);
  const time = occurrence.scheduled_time
    ? String(occurrence.scheduled_time).slice(0, 5)
    : null;
  return buildItem(
    entry,
    dateIso,
    time,
    'materialised',
    occurrence.status || 'pending',
    occurrence.id
  );
}

/**
 * @param {object[]} occurrences
 */
function sortOccurrences(occurrences) {
  return [...occurrences].sort((a, b) => {
    const da = dateToIsoDate(a.scheduled_date) || '';
    const db = dateToIsoDate(b.scheduled_date) || '';
    if (da !== db) return da.localeCompare(db);
    const ta = a.scheduled_time ? String(a.scheduled_time) : '';
    const tb = b.scheduled_time ? String(b.scheduled_time) : '';
    return ta.localeCompare(tb);
  });
}

/**
 * @param {object} entry
 */
function isEntryPaused(entry) {
  return entry.status === 'paused';
}

/**
 * @param {object[]} occurrences
 * @returns {object|null}
 */
function findEarliestPendingOccurrence(occurrences) {
  const pending = sortOccurrences(
    occurrences.filter((occ) => (occ.status || 'pending') === 'pending')
  );
  return pending[0] ?? null;
}

/**
 * Materialise the open occurrence when it falls before the absence window (D-ACP-001).
 *
 * @returns {object|null} the open occurrence row, if any
 */
function maybeMaterialiseBeforeWindowOpen(entry, occurrences, startsOn, items, knownSlots) {
  if (isEntryPaused(entry)) return null;
  const open = findEarliestPendingOccurrence(occurrences);
  if (!open) return null;
  const openDate = dateToIsoDate(open.scheduled_date);
  if (!openDate || openDate >= startsOn) return null;

  const time = open.scheduled_time
    ? String(open.scheduled_time).slice(0, 5)
    : null;
  const key = slotKey(openDate, time);
  if (knownSlots.has(key)) return open;

  const item = materialisedItem(entry, open);
  item.window_relation = 'before_window';
  items.push(item);
  knownSlots.add(key);
  return open;
}

/**
 * Expand one care item into projected/materialised slots for an absence window (child E1).
 *
 * @param {object} entry
 * @param {object[]} occurrences all occurrences for this entry (in-window + pending)
 * @param {string} startsOn
 * @param {string} endsOn
 * @param {string} todayIso
 * @returns {{ items: object[], uncertainties: object[] }}
 */
export function expandItemForWindow(entry, occurrences, startsOn, endsOn, todayIso) {
  const items = [];
  const uncertainties = [];
  const knownSlots = new Set();

  const inWindowOccurrences = sortOccurrences(
    occurrences.filter((occ) => {
      const dateIso = dateToIsoDate(occ.scheduled_date);
      return dateIso && isDateInCareWindow(dateIso, startsOn, endsOn);
    })
  );

  for (const occ of inWindowOccurrences) {
    const item = materialisedItem(entry, occ);
    items.push(item);
    knownSlots.add(slotKey(item.scheduled_date, item.scheduled_time));
  }

  if (isEntrySeriesClosed(entry, todayIso)) {
    return { items, uncertainties };
  }

  const frequency = entry.frequency || 'once';
  const anchor = entry.recurrence_anchor || 'from_completion';

  if (frequency === 'once') {
    maybeMaterialiseBeforeWindowOpen(entry, occurrences, startsOn, items, knownSlots);
    const candidates = [
      dateToIsoDate(entry.next_due_date),
      dateToIsoDate(entry.start_date),
    ].filter(Boolean);
    for (const dateIso of candidates) {
      if (!isDateInCareWindow(dateIso, startsOn, endsOn)) continue;
      for (const time of scheduleTimesFromEntry(entry)) {
        const key = slotKey(dateIso, time);
        if (knownSlots.has(key)) continue;
        items.push(buildItem(entry, dateIso, time, 'projected', 'pending'));
        knownSlots.add(key);
      }
    }
    return { items, uncertainties };
  }

  if (anchor === 'from_due_date') {
    const open = maybeMaterialiseBeforeWindowOpen(
      entry,
      occurrences,
      startsOn,
      items,
      knownSlots
    );

    let cursor = open
      ? dateToIsoDate(open.scheduled_date)
      : dateToIsoDate(entry.next_due_date) || dateToIsoDate(entry.start_date);
    if (!cursor) return { items, uncertainties };

    let guard = 0;
    while (cursor < startsOn && guard < 5000) {
      if (!isOccurrenceDateWithinSeries(entry, cursor)) {
        return { items, uncertainties };
      }
      const next = advanceByFrequency(cursor, entry);
      if (!next || next <= cursor) break;
      cursor = next;
      guard += 1;
    }

    const recordedDays = new Map();
    for (const occ of occurrences) {
      const dateIso = dateToIsoDate(occ.series_date);
      if (!dateIso || (occ.status !== 'completed' && occ.status !== 'skipped')) continue;
      recordedDays.set(dateIso, (recordedDays.get(dateIso) ?? 0) + 1);
    }

    guard = 0;
    while (
      cursor
      && cursor <= endsOn
      && isOccurrenceDateWithinSeries(entry, cursor)
      && guard < 5000
    ) {
      const times = scheduleTimesFromEntry(entry);
      // No clock here: today's slots still to come are already stored.
      const covered = isSlotCoveredByRecord({
        recordedDays, date: cursor, dosesPerDay: times.length, hasStarted: cursor <= todayIso,
      });
      if (!covered && isDateInCareWindow(cursor, startsOn, endsOn)) {
        for (const time of times) {
          const key = slotKey(cursor, time);
          if (!knownSlots.has(key)) {
            items.push(buildItem(entry, cursor, time, 'projected', 'pending'));
            knownSlots.add(key);
          }
        }
      }
      const next = advanceByFrequency(cursor, entry);
      if (!next || next <= cursor) break;
      cursor = next;
      guard += 1;
    }
    return { items, uncertainties };
  }

  maybeMaterialiseBeforeWindowOpen(entry, occurrences, startsOn, items, knownSlots);

  const pending = findEarliestPendingOccurrence(occurrences);
  if (pending) {
    const pendingDate = dateToIsoDate(pending.scheduled_date);
    if (pendingDate) {
      let chainBase = pendingDate;
      if (pendingDate < startsOn) {
        chainBase = pendingDate >= todayIso ? pendingDate : todayIso;
        let guard = 0;
        while (chainBase < startsOn && guard < 5000) {
          if (!isOccurrenceDateWithinSeries(entry, chainBase)) break;
          const next = advanceByFrequency(chainBase, entry);
          if (!next || next <= chainBase) break;
          chainBase = next;
          guard += 1;
        }
      }
      const secondHop = advanceByFrequency(chainBase, entry);
      if (
        secondHop
        && secondHop <= endsOn
        && isOccurrenceDateWithinSeries(entry, secondHop)
        && isDateInCareWindow(secondHop, startsOn, endsOn)
      ) {
        uncertainties.push({
          health_entry_id: entry.id,
          reason: UNCERTAINTY_REASON_FROM_COMPLETION_CHAIN,
        });
      }
    }
    return { items, uncertainties };
  }

  return { items, uncertainties };
}

/** @deprecated Use expandItemForWindow — kept for care-period projection callers. */
export function projectEntryForPeriod(entry, occurrences, startsOn, endsOn, todayIso) {
  return expandItemForWindow(entry, occurrences, startsOn, endsOn, todayIso);
}

/**
 * @param {object[]} entries
 * @param {Map<string, object[]>} occurrencesByEntryId
 * @param {string} startsOn
 * @param {string} endsOn
 * @param {string} todayIso
 */
export function projectSchedule(entries, occurrencesByEntryId, startsOn, endsOn, todayIso) {
  const allItems = [];
  const allUncertainties = [];

  for (const entry of entries) {
    const occurrences = occurrencesByEntryId.get(entry.id) || [];
    const { items, uncertainties } = expandItemForWindow(
      entry,
      occurrences,
      startsOn,
      endsOn,
      todayIso
    );
    allItems.push(...items);
    allUncertainties.push(...uncertainties);
  }

  allItems.sort((a, b) => {
    if (a.scheduled_date !== b.scheduled_date) {
      return a.scheduled_date.localeCompare(b.scheduled_date);
    }
    const ta = a.scheduled_time || '';
    const tb = b.scheduled_time || '';
    if (ta !== tb) return ta.localeCompare(tb);
    return a.health_entry_id.localeCompare(b.health_entry_id);
  });

  const projectionStatus = allUncertainties.length > 0
    ? PROJECTION_STATUS_PARTIALLY_INDETERMINATE
    : PROJECTION_STATUS_COMPLETE;

  return {
    starts_on: startsOn,
    ends_on: endsOn,
    projection_status: projectionStatus,
    uncertainties: allUncertainties,
    items: allItems,
  };
}

/**
 * Backward-compatible alias for Care Context callers.
 *
 * @param {object[]} entries
 * @param {Map<string, object[]>} occurrencesByEntryId
 * @param {string} startsOn
 * @param {string} endsOn
 * @param {string} todayIso
 */
export function projectCareForPeriod(entries, occurrencesByEntryId, startsOn, endsOn, todayIso) {
  return projectSchedule(entries, occurrencesByEntryId, startsOn, endsOn, todayIso);
}

/**
 * Load health entries and occurrences for a care-period projection window.
 *
 * @param {import('pg').Pool|import('pg').PoolClient} pool
 * @param {string} petId
 * @param {string} startsOn
 * @param {string} endsOn
 * @returns {Promise<{ entries: object[], occurrencesByEntryId: Map<string, object[]> }>}
 */
export async function loadScheduleDataForProjection(pool, petId, startsOn, endsOn) {
  const entriesResult = await pool.query(
    'SELECT * FROM care_items WHERE pet_id = $1 ORDER BY created_at ASC',
    [petId]
  );

  const occurrencesResult = await pool.query(
    `SELECT ho.*
     FROM care_occurrences ho
     INNER JOIN care_items he ON he.id = ho.health_entry_id
     WHERE he.pet_id = $1
       AND (
         (ho.scheduled_date >= $2::date AND ho.scheduled_date <= $3::date)
         OR ho.status = 'pending'
       )`,
    [petId, startsOn, endsOn]
  );

  const occurrencesByEntryId = new Map();
  for (const row of occurrencesResult.rows) {
    const list = occurrencesByEntryId.get(row.health_entry_id) || [];
    list.push(row);
    occurrencesByEntryId.set(row.health_entry_id, list);
  }

  return {
    entries: entriesResult.rows,
    occurrencesByEntryId,
  };
}

/**
 * Load health entries and occurrences from the DB, then project the care schedule.
 *
 * @param {import('pg').Pool|import('pg').PoolClient} pool
 * @param {string} petId
 * @param {string} startsOn
 * @param {string} endsOn
 * @param {string} [todayIso]
 */
export async function loadAndProjectSchedule(pool, petId, startsOn, endsOn, todayIso) {
  const { entries, occurrencesByEntryId } = await loadScheduleDataForProjection(
    pool,
    petId,
    startsOn,
    endsOn
  );

  const projection = projectSchedule(
    entries,
    occurrencesByEntryId,
    startsOn,
    endsOn,
    todayIso
  );

  return {
    pet_id: petId,
    ...projection,
  };
}

import {
  loadScheduleDataForProjection,
  projectSchedule,
} from '../schedule/projectSchedule.js';
import { resolveCareAsOf } from '../occurrence/careAsOf.js';
import { extractUserId } from '../../requireAuth.js';
import { mapCareCalendarResponse } from './mapCareCalendarResponse.js';
import { loadPlannedAbsenceOverlays } from './loadPlannedAbsenceOverlays.js';

/**
 * @param {import('pg').Pool|import('pg').PoolClient} pool
 * @param {string} petId
 * @param {string} startsOn
 * @param {string} endsOn
 * @param {import('express').Request|null} req
 */
/**
 * @param {{ view?: string, accountTodayIso?: string }} [options]
 */
export async function loadCareCalendar(pool, petId, startsOn, endsOn, req, options = {}) {
  const { view, accountTodayIso } = options;
  const { entries, occurrencesByEntryId } = await loadScheduleDataForProjection(
    pool,
    petId,
    startsOn,
    endsOn
  );
  const asOf = await resolveCareAsOf(pool, { pet_id: petId }, req);
  const projection = projectSchedule(
    entries,
    occurrencesByEntryId,
    startsOn,
    endsOn,
    asOf.todayIso
  );
  const payload = mapCareCalendarResponse({
    petId,
    startsOn,
    endsOn,
    projection,
    entries,
    asOf,
    view,
  });
  payload.account_today = accountTodayIso ?? null;

  const viewerUserId = extractUserId(req);
  if (viewerUserId) {
    payload.planned_absence_overlays = await loadPlannedAbsenceOverlays(
      pool,
      petId,
      viewerUserId,
      startsOn,
      endsOn,
    );
  } else {
    payload.planned_absence_overlays = [];
  }

  return payload;
}
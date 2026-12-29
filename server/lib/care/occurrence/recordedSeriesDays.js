/** Series rows per date, to tell what recorded doses cover (D-CSM-042). Read-only. */

import { careTables } from '../../db/careTableScope.js';
import { dateToIsoDate } from '../../calendarDate.js';
import { seriesDays } from '../schedule/recordedDays.js';
import { normalizeTime } from '../schedule/scheduleTimes.js';

/**
 * Extra dates a person planned have no series date and do not count.
 *
 * @param {import('pg').PoolClient} db
 * @param {string} entryId
 * @param {string} fromIso
 */
export async function recordedSeriesDays(db, entryId, fromIso) {
  const { rows } = await db.query(
    `SELECT series_date, scheduled_time, status FROM ${careTables().occurrences}
     WHERE health_entry_id = $1 AND series_date >= $2`,
    [entryId, fromIso],
  );
  return seriesDays(rows.map((row) => ({
    date: dateToIsoDate(row.series_date), time: normalizeTime(row.scheduled_time), status: row.status,
  })));
}

/** Series dates with doses marked done or skipped (D-CSM-042). Read-only. */

import { careTables } from '../../db/careTableScope.js';
import { dateToIsoDate } from '../../calendarDate.js';

/**
 * Extra dates a person planned have no series date and do not count.
 *
 * @param {import('pg').PoolClient} db
 * @param {string} entryId
 * @param {string} fromIso
 * @returns {Promise<Map<string, number>>} recorded doses per date
 */
export async function recordedSeriesDays(db, entryId, fromIso) {
  const { rows } = await db.query(
    `SELECT series_date, COUNT(*)::int AS doses FROM ${careTables().occurrences}
     WHERE health_entry_id = $1 AND series_date >= $2 AND status IN ('completed', 'skipped')
     GROUP BY series_date`,
    [entryId, fromIso],
  );
  return new Map(rows.map((row) => [dateToIsoDate(row.series_date), row.doses]));
}

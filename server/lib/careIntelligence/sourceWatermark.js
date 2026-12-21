/**
 * Per-pet source watermark for R-033 no-regression before 01I triggers are live.
 */

import { EVALUATION_FAMILIES } from './evaluationFamily.js';

const INFINITY = '-infinity';

/**
 * Latest registry source write for a GET family, read on the locked client.
 * @param {import('pg').PoolClient} db
 * @param {string} petId
 * @param {string} family
 * @returns {Promise<Date | null>}
 */
export async function latestSourceWriteAt(db, petId, family) {
  let sql;
  switch (family) {
    case EVALUATION_FAMILIES.RHYTHM:
      sql = `SELECT GREATEST(
        COALESCE((SELECT MAX(updated_at) FROM care_items WHERE pet_id = $1), '${INFINITY}'::timestamptz),
        COALESCE((SELECT updated_at FROM pets WHERE id = $1), '${INFINITY}'::timestamptz)
      ) AS ts`;
      break;
    case EVALUATION_FAMILIES.SAFEGUARD:
      sql = `SELECT GREATEST(
        COALESCE((SELECT MAX(created_at) FROM weight_entries WHERE pet_id = $1), '${INFINITY}'::timestamptz),
        COALESCE((SELECT updated_at FROM pets WHERE id = $1), '${INFINITY}'::timestamptz)
      ) AS ts`;
      break;
    case EVALUATION_FAMILIES.WELFARE:
      sql = `SELECT GREATEST(
        COALESCE((SELECT updated_at FROM pets WHERE id = $1), '${INFINITY}'::timestamptz),
        COALESCE((SELECT MAX(updated_at) FROM pet_vaccination_records WHERE pet_id = $1), '${INFINITY}'::timestamptz)
      ) AS ts`;
      break;
    default:
      throw new Error(`latestSourceWriteAt: unknown family ${family}`);
  }
  const result = await db.query(sql, [petId]);
  const ts = result.rows[0]?.ts;
  if (ts == null) return null;
  const parsed = ts instanceof Date ? ts : new Date(ts);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
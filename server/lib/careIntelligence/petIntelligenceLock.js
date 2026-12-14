/**
 * Pet-scoped row lock for intelligence mutations racing profile updates (HF-2 / FR-01 prelude).
 */

/**
 * @param {import('pg').PoolClient | import('pg').Pool} db
 * @param {string} petId
 * @returns {Promise<Record<string, unknown> | null>}
 */
export async function lockPetRowForIntelligence(db, petId) {
  const result = await db.query(
    'SELECT * FROM pets WHERE id = $1 FOR UPDATE',
    [petId],
  );
  return result.rows[0] || null;
}
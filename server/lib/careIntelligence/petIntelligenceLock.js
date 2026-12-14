/**
 * Pet-scoped row lock for intelligence mutations racing profile updates (HF-2 / FR-01 prelude).
 */

import { withTransaction } from '../db/withTransaction.js';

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

/**
 * @template T
 * @param {import('pg').Pool} pool
 * @param {string} petId
 * @param {(db: import('pg').PoolClient, pet: Record<string, unknown>) => Promise<T>} fn
 * @returns {Promise<{ pet: Record<string, unknown> | null, result: T | null }>}
 */
export async function runWithLockedPet(pool, petId, fn) {
  return withTransaction(pool, async (db) => {
    const pet = await lockPetRowForIntelligence(db, petId);
    if (!pet) {
      return { pet: null, result: null };
    }
    const result = await fn(db, pet);
    return { pet, result };
  });
}
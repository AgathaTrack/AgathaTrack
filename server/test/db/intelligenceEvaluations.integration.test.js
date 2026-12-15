/**
 * Real-PostgreSQL checks for the 01C shared writer and freshness metadata (slice 3).
 * Requires the migrated dev database (PGUSER/PGPASSWORD/PGHOST/PGDATABASE).
 */
import { v4 as uuidv4 } from 'uuid';

import { createDbPool } from './helpers/careHarness.js';
import {
  recordEvaluationFailure,
  recordEvaluationSuccess,
  withPetIntelligenceWriter,
} from '../../lib/careIntelligence/petIntelligenceLock.js';

describe('intelligence_evaluations (real PG, 01C)', () => {
  let pool;
  let userId;
  let petId;

  beforeAll(async () => {
    pool = createDbPool();
    userId = uuidv4();
    petId = uuidv4();
    await pool.query(
      `INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'x')`,
      [userId, `ie-${userId}@example.invalid`],
    );
    await pool.query(`INSERT INTO pets (id, user_id, name, species) VALUES ($1, $2, 'ie', 'dog')`, [petId, userId]);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM pets WHERE id = $1', [petId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await pool.end();
  });

  it('concurrent writers on one pet keep exactly one row per (pet, family) and never deadlock', async () => {
    const writes = Array.from({ length: 8 }, (_, i) => withPetIntelligenceWriter(pool, petId, (db) =>
      recordEvaluationSuccess(db, petId, 'rhythm', { engineVersion: 'v1', outcomeDigest: `d${i}` })));
    await Promise.all(writes);
    const rows = await pool.query(
      'SELECT count(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    expect(rows.rows[0].n).toBe(1);
  });

  it('a failed attempt after a successful one does not advance evaluated_at or clear the success', async () => {
    const before = await pool.query(
      'SELECT evaluated_at FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    // The attempt started before the newer success below, so its failure must not apply.
    const attemptStartedAt = new Date();
    await new Promise((r) => setTimeout(r, 20));
    await withPetIntelligenceWriter(pool, petId, (db) =>
      recordEvaluationSuccess(db, petId, 'rhythm', { engineVersion: 'v2', outcomeDigest: 'newer' }));
    const beforeFailure = await pool.query(
      'SELECT evaluated_at FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    await recordEvaluationFailure(pool, petId, 'rhythm', 'timeout', { attemptStartedAt });
    const after = await pool.query(
      'SELECT evaluated_at, last_error FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    expect(after.rows[0].evaluated_at).toEqual(beforeFailure.rows[0].evaluated_at);
    expect(after.rows[0].last_error).toBeNull();
    expect(before.rows[0].evaluated_at).not.toBeNull();
  });

  it('a rolled-back writer leaves no evaluation row behind', async () => {
    const family = 'welfare';
    await expect(withPetIntelligenceWriter(pool, petId, async (db) => {
      await recordEvaluationSuccess(db, petId, family, { engineVersion: 'v1', outcomeDigest: 'x' });
      throw new Error('forced rollback');
    })).rejects.toThrow('forced rollback');
    const rows = await pool.query(
      'SELECT count(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, family],
    );
    expect(rows.rows[0].n).toBe(0);
  });
});

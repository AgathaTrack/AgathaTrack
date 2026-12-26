/**
 * Real-PostgreSQL checks for the 01C shared writer and freshness metadata (slice 3).
 * Requires the migrated dev database (PGUSER/PGPASSWORD/PGHOST/PGDATABASE).
 */
import { v4 as uuidv4 } from 'uuid';

import { createDbPool } from './helpers/careHarness.js';
import {
  applyIntelligenceEvaluationsDown,
  applyIntelligenceEvaluationsMigration,
} from './helpers/intelligenceEvaluationsSql.js';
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
    await applyIntelligenceEvaluationsMigration(pool).catch(() => {});
    await pool.query('DELETE FROM pets WHERE id = $1', [petId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await pool.end();
  });

  it('migration 109 applies up, down, and up again', async () => {
    await applyIntelligenceEvaluationsDown(pool).catch(() => {});
    await applyIntelligenceEvaluationsMigration(pool);
    const up = await pool.query(
      `SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'intelligence_evaluations'`,
    );
    expect(up.rows).toHaveLength(1);
    await applyIntelligenceEvaluationsDown(pool);
    const down = await pool.query(
      `SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'intelligence_evaluations'`,
    );
    expect(down.rows).toHaveLength(0);
    await applyIntelligenceEvaluationsMigration(pool);
    const again = await pool.query(
      `SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'intelligence_evaluations'`,
    );
    expect(again.rows).toHaveLength(1);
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
    await recordEvaluationFailure(pool, petId, 'rhythm', 'timeout', { attemptStartedAt: new Date(0) });
    const after = await pool.query(
      'SELECT evaluated_at, last_error FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    expect(after.rows[0].evaluated_at).toEqual(before.rows[0].evaluated_at);
    expect(after.rows[0].last_error).toBeNull();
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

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
import { ensureFresh, ensureFreshOnLockedClient } from '../../lib/careIntelligence/ensureFresh.js';
import { EVALUATION_FAMILIES } from '../../lib/careIntelligence/evaluationFamily.js';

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

  it('a rolled-back writer leaves no domain recommendation row behind', async () => {
    const recId = uuidv4();
    await expect(withPetIntelligenceWriter(pool, petId, async (db) => {
      await db.query(
        `INSERT INTO care_recommendations (
           id, pet_id, care_family, suggestion_key, status,
           engine_version, knowledge_version, suggested_name,
           suggested_frequency, suggested_frequency_interval, rationale_key
         ) VALUES ($1,$2,'dental','dental_review_rhythm','pending','1','1','Dental','yearly',1,'careSuggestionDentalWhy')`,
        [recId, petId],
      );
      throw new Error('forced domain rollback');
    })).rejects.toThrow('forced domain rollback');
    const rows = await pool.query('SELECT count(*)::int AS n FROM care_recommendations WHERE pet_id = $1', [petId]);
    expect(rows.rows[0].n).toBe(0);
  });

  it('with TTL reuse enabled, a fresh stored evaluation skips reconcile', async () => {
    const prior = process.env.CARE_INTELLIGENCE_TTL_REUSE;
    process.env.CARE_INTELLIGENCE_TTL_REUSE = 'true';
    try {
      let reconcileRuns = 0;
      await withPetIntelligenceWriter(pool, petId, async (db, pet) => {
        await recordEvaluationSuccess(db, petId, 'rhythm', { engineVersion: 'v1', outcomeDigest: 'fresh' });
        const clock = new Date();
        const { reused } = await ensureFreshOnLockedClient(db, pet, EVALUATION_FAMILIES.RHYTHM, {
          clock,
          reconcile: async () => {
            reconcileRuns += 1;
            return [];
          },
          readStored: async () => [],
        });
        expect(reused).toBe(true);
      });
      expect(reconcileRuns).toBe(0);
    } finally {
      if (prior === undefined) delete process.env.CARE_INTELLIGENCE_TTL_REUSE;
      else process.env.CARE_INTELLIGENCE_TTL_REUSE = prior;
    }
  });

  it('with TTL reuse enabled, a stale stored evaluation runs reconcile again', async () => {
    const prior = process.env.CARE_INTELLIGENCE_TTL_REUSE;
    process.env.CARE_INTELLIGENCE_TTL_REUSE = 'true';
    try {
      let reconcileRuns = 0;
      await withPetIntelligenceWriter(pool, petId, async (db, pet) => {
        await recordEvaluationSuccess(db, petId, 'rhythm', { engineVersion: 'v1', outcomeDigest: 'stale' });
        await db.query(
          `UPDATE intelligence_evaluations SET evaluated_at = NOW() - INTERVAL '2 days'
           WHERE pet_id = $1 AND rule_family = 'rhythm'`,
          [petId],
        );
        await ensureFreshOnLockedClient(db, pet, EVALUATION_FAMILIES.RHYTHM, {
          clock: new Date(),
          reconcile: async () => {
            reconcileRuns += 1;
            return [];
          },
          readStored: async () => [],
        });
      });
      expect(reconcileRuns).toBe(1);
    } finally {
      if (prior === undefined) delete process.env.CARE_INTELLIGENCE_TTL_REUSE;
      else process.env.CARE_INTELLIGENCE_TTL_REUSE = prior;
    }
  });

  it('ensureFresh source failure keeps the last successful evaluated_at and domain rows', async () => {
    const recId = uuidv4();
    await withPetIntelligenceWriter(pool, petId, async (db) => {
      await recordEvaluationSuccess(db, petId, 'rhythm', { engineVersion: 'v1', outcomeDigest: 'ok' });
      await db.query(
        `INSERT INTO care_recommendations (
           id, pet_id, care_family, suggestion_key, status,
           engine_version, knowledge_version, suggested_name,
           suggested_frequency, suggested_frequency_interval, rationale_key
         ) VALUES ($1,$2,'dental','dental_review_rhythm','pending','1','1','Dental','yearly',1,'careSuggestionDentalWhy')`,
        [recId, petId],
      );
    });
    const before = await pool.query(
      'SELECT evaluated_at FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    await expect(
      ensureFresh(pool, petId, EVALUATION_FAMILIES.RHYTHM, {
        reconcile: async () => {
          throw new Error('simulated source read failure');
        },
        readStored: async (db) => {
          const rows = await db.query(
            'SELECT * FROM care_recommendations WHERE pet_id = $1 AND status = $2',
            [petId, 'pending'],
          );
          return rows.rows;
        },
      }),
    ).rejects.toThrow();
    const after = await pool.query(
      'SELECT evaluated_at FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [petId, 'rhythm'],
    );
    expect(after.rows[0].evaluated_at).toEqual(before.rows[0].evaluated_at);
    const rec = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(rec.rows[0].status).toBe('pending');
  });
});

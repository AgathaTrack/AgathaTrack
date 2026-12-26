/**
 * Migration 109 up/down/up on the shared dev DB, serialized with an advisory lock
 * so concurrent 01C integration suites never see a dropped intelligence_evaluations table.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createDbPool } from '../db/helpers/careHarness.js';
import {
  applyIntelligenceEvaluationsDown,
  applyIntelligenceEvaluationsMigration,
} from '../db/helpers/intelligenceEvaluationsSql.js';

const LOCK_KEY = 9109;

describe('109_intelligence_evaluations round-trip (real PG, serialized)', () => {
  let pool;

  beforeAll(() => {
    pool = createDbPool();
  });

  afterAll(async () => {
    await applyIntelligenceEvaluationsMigration(pool).catch(() => {});
    await pool.end();
  });

  it('applies up, down, and up again under advisory lock', async () => {
    const client = await pool.connect();
    try {
      await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
      await applyIntelligenceEvaluationsDown(client);
      await applyIntelligenceEvaluationsMigration(client);
      const up = await client.query(
        `SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'intelligence_evaluations'`,
      );
      expect(up.rows).toHaveLength(1);
      await applyIntelligenceEvaluationsDown(client);
      const down = await client.query(
        `SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'intelligence_evaluations'`,
      );
      expect(down.rows).toHaveLength(0);
      await applyIntelligenceEvaluationsMigration(client);
      const again = await client.query(
        `SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'intelligence_evaluations'`,
      );
      expect(again.rows).toHaveLength(1);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
      client.release();
    }
  });
});
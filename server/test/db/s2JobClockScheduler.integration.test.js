/**
 * CIM-24: runSuggestionGeneration must judge S2 at the injected job clock (R-035),
 * not only when evaluateS2WeightTrend is called directly with a clock.
 */
import { randomUUID } from 'crypto';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { buildS2DedupeKey } from '../../lib/suggestions/s2WeightTrend.js';
import { runSuggestionGeneration } from '../../lib/suggestions/suggestionGeneration.js';
import { NOTIFICATION_KIND_SUGGESTION } from '../../lib/notificationKind.js';
import { createDbPool } from './helpers/careHarness.js';
import { seedPet } from './helpers/careEligibilityFixtures.js';

let pool;
let priorProjectionEnv;

beforeAll(async () => {
  priorProjectionEnv = process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION;
  delete process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION;
  pool = createDbPool();
}, 60000);

afterAll(async () => {
  if (priorProjectionEnv === undefined) {
    delete process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION;
  } else {
    process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION = priorProjectionEnv;
  }
  if (pool) await pool.end();
});

async function insertWeights(owner, entries) {
  for (const { date, weight } of entries) {
    await pool.query(
      `INSERT INTO weight_entries (id, pet_id, user_id, weight, unit, date)
       VALUES ($1, $2, $3, $4, 'kg', $5)`,
      [randomUUID(), owner.petId, owner.userId, weight, date],
    );
  }
}

async function s2SuggestionCount(petId) {
  const r = await pool.query(
    `SELECT COUNT(*)::int AS n FROM notifications
     WHERE pet_id = $1 AND kind = $2 AND suggestion_dedupe_key = $3
       AND archived_at IS NULL`,
    [petId, NOTIFICATION_KIND_SUGGESTION, buildS2DedupeKey(petId)],
  );
  return r.rows[0].n;
}

describe('S2 job clock via runSuggestionGeneration (CIM-24)', () => {
  it('creates S2 when weight entries qualify only at the injected job clock', async () => {
    const owner = await seedPet(pool);
    await insertWeights(owner, [
      { date: '2026-02-20', weight: 10 },
      { date: '2026-01-10', weight: 12 },
    ]);

    const jobClock = new Date('2026-03-01T00:00:00Z');
    const stats = await runSuggestionGeneration(pool, { petId: owner.petId, now: jobClock });
    expect(stats.upserted).toBeGreaterThanOrEqual(1);
    expect(await s2SuggestionCount(owner.petId)).toBe(1);
  });

  it('does not create S2 once the job clock has moved past the qualifying window', async () => {
    const owner = await seedPet(pool);
    await insertWeights(owner, [
      { date: '2026-02-20', weight: 10 },
      { date: '2026-01-10', weight: 12 },
    ]);

    const laterClock = new Date('2026-12-20T00:00:00Z');
    await runSuggestionGeneration(pool, { petId: owner.petId, now: laterClock });
    expect(await s2SuggestionCount(owner.petId)).toBe(0);
  });
});
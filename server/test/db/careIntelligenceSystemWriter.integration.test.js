/**
 * 01C P3/P4 real-PostgreSQL: advisory-first writers on HF-2 paths, inbox lock timeout,
 * terminal decisions, null TTL reuse off, and view-only GET system writes.
 */
import { randomUUID } from 'crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createApp } from '../../bin/server.js';
import {
  ensureFresh,
  IntelligenceUnavailableError,
} from '../../lib/careIntelligence/ensureFresh.js';
import { petIntelligenceAdvisoryKey } from '../../lib/careIntelligence/petIntelligenceLock.js';
import { mayReuseStoredEvaluation } from '../../lib/careIntelligence/ttlReuseFlag.js';
import { decideFreshness } from '../../lib/careIntelligence/freshness.js';
import { NOTIFICATION_KIND_SUGGESTION } from '../../lib/notificationKind.js';
import { buildS1DedupeKey } from '../../lib/suggestions/s1MissingRecurringCare.js';
import { reconcilePet } from '../../routes/careIntelligence/reconcilePet.js';
import { EVALUATION_FAMILIES } from '../../lib/careIntelligence/evaluationFamily.js';
import { runSuggestionExpirySweep } from '../../lib/suggestions/suggestionUpsert.js';
import {
  insertRecommendation,
  recommendationStatus,
  seedPet,
} from './helpers/careEligibilityFixtures.js';
import { createDbPool } from './helpers/careHarness.js';

let pool;
let app;

beforeAll(async () => {
  pool = createDbPool();
  app = createApp(pool);
}, 60000);

afterAll(async () => {
  if (pool) await pool.end();
});

function authed(owner) {
  return { Authorization: `Bearer ${owner.token}` };
}

async function waitForLockWaiter() {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (r.rows[0].n > 0) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('no session blocked on lock');
}

describe('01C system writer paths (real PG)', () => {
  it('null TTL keeps reuse off and forces evaluation every read', () => {
    const decision = decideFreshness({
      evaluatedAt: new Date(),
      ttl: null,
      latestSourceWriteAt: null,
      now: new Date(),
    });
    expect(mayReuseStoredEvaluation(decision)).toBe(false);
    expect(decision.reason).toBe('no_approved_ttl');
  });

  it('inbox GET returns 503 (not an empty list) when ci:<pet> cannot be acquired in time', async () => {
    const owner = await seedPet(pool, { passedAway: true });
    const suggestionId = randomUUID();
    await pool.query(
      `INSERT INTO notifications (id, user_id, pet_id, title, message, kind, priority, is_read, read,
         created_at, suggestion_dedupe_key, suggestion_state)
       VALUES ($1,$2,$3,'S1','Suggestion',$4,'normal',false,false,NOW(),$5,'new')`,
      [suggestionId, owner.userId, owner.petId, NOTIFICATION_KIND_SUGGESTION, buildS1DedupeKey(owner.petId)],
    );

    const holder = await pool.connect();
    let list;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        petIntelligenceAdvisoryKey(owner.petId),
      ]);
      list = await request(app).get('/api/notifications').set(authed(owner));
      await holder.query('COMMIT');
    } finally {
      holder.release();
    }

    expect(list.status).toBe(503);
    expect(list.body.code).toBe('intelligence_unavailable');
    expect(Array.isArray(list.body)).toBe(false);
  });

  it('reconcilePet does not reopen a terminal accepted recommendation', async () => {
    const owner = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId, {
      status: 'accepted',
      key: 'wellness_review_rhythm',
      family: 'wellness',
    });
    await reconcilePet(pool, owner.petId, {
      families: [EVALUATION_FAMILIES.RHYTHM],
      actor: 'system',
    });
    expect(await recommendationStatus(pool, recId)).toBe('accepted');
  });

  it('HEALTH_VIEW org viewer may read recommendations without system evaluation writes', async () => {
    const owner = await seedPet(pool);
    const viewer = await seedPet(pool);
    const orgId = randomUUID();
    await pool.query(
      `INSERT INTO organizations (id, name, type) VALUES ($1, 'Org', 'professional')
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    await pool.query('UPDATE pets SET organization_id = $1 WHERE id = $2', [orgId, owner.petId]);
    await pool.query(
      `INSERT INTO organization_users (id, organization_id, user_id, role)
       VALUES ($1, $2, $3, 'admin')`,
      [randomUUID(), orgId, viewer.userId],
    );

    const auditsBefore = await pool.query(
      `SELECT COUNT(*)::int AS n FROM audit_events WHERE actor_user_id = $1`,
      [viewer.userId],
    );

    const getRecs = await request(app)
      .get(`/api/pets/${owner.petId}/care-recommendations`)
      .set(authed(viewer));
    expect(getRecs.status).toBe(200);

    const putProfile = await request(app)
      .put(`/api/pets/${owner.petId}`)
      .set(authed(viewer))
      .send({ name: 'Max', species: 'dog', dateOfBirth: '2020-01-01' });
    expect(putProfile.status).toBe(403);

    const auditsAfter = await pool.query(
      `SELECT COUNT(*)::int AS n FROM audit_events WHERE actor_user_id = $1`,
      [viewer.userId],
    );
    expect(auditsAfter.rows[0].n).toBe(auditsBefore.rows[0].n);
  });

  it('stranger without access receives 403 and triggers no evaluation writes', async () => {
    const owner = await seedPet(pool);
    const stranger = await seedPet(pool);
    const evalBefore = await pool.query(
      `SELECT COUNT(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1`,
      [owner.petId],
    );
    const getRecs = await request(app)
      .get(`/api/pets/${owner.petId}/care-recommendations`)
      .set(authed(stranger));
    expect(getRecs.status).toBe(403);
    const evalAfter = await pool.query(
      `SELECT COUNT(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1`,
      [owner.petId],
    );
    expect(evalAfter.rows[0].n).toBe(evalBefore.rows[0].n);
  });

  it('ensureFresh budget expiry returns unavailable without killing the pool (ci held)', async () => {
    const owner = await seedPet(pool);
    const holder = await pool.connect();
    const budgetMs = 300;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        petIntelligenceAdvisoryKey(owner.petId),
      ]);
      const before = await pool.query(
        `SELECT evaluated_at, last_error FROM intelligence_evaluations
         WHERE pet_id = $1 AND rule_family = 'rhythm'`,
        [owner.petId],
      );
      const started = Date.now();
      await expect(
        ensureFresh(pool, owner.petId, EVALUATION_FAMILIES.RHYTHM, {
          budgetMs,
          reconcile: async () => ['never'],
          readStored: async () => [],
        }),
      ).rejects.toBeInstanceOf(IntelligenceUnavailableError);
      expect(Date.now() - started).toBeLessThan(budgetMs + 800);
      await holder.query('COMMIT');
      const after = await pool.query(
        `SELECT evaluated_at, last_error FROM intelligence_evaluations
         WHERE pet_id = $1 AND rule_family = 'rhythm'`,
        [owner.petId],
      );
      expect(after.rows[0]?.evaluated_at ?? null).toEqual(before.rows[0]?.evaluated_at ?? null);
      const probe = await pool.query('SELECT 1 AS ok');
      expect(probe.rows[0].ok).toBe(1);
    } finally {
      try {
        await holder.query('ROLLBACK');
      } catch {
        // holder may already be released
      }
      holder.release();
    }
  }, 10000);

  it('care-recommendations GET returns 503 when reconcile budget expires (process survives)', async () => {
    const owner = await seedPet(pool);
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        petIntelligenceAdvisoryKey(owner.petId),
      ]);
      const slow = request(app)
        .get(`/api/pets/${owner.petId}/care-recommendations`)
        .set(authed(owner))
        .timeout({ deadline: 20_000 });
      const res = await slow;
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('intelligence_unavailable');
      const probe = await pool.query('SELECT 1 AS ok');
      expect(probe.rows[0].ok).toBe(1);
    } finally {
      try {
        await holder.query('ROLLBACK');
      } catch {
        // ignore
      }
      holder.release();
    }
  }, 25_000);

  it('concurrent ensureFresh GETs leave one rhythm evaluation row', async () => {
    const owner = await seedPet(pool);
    const [a, b] = await Promise.all([
      request(app).get(`/api/pets/${owner.petId}/care-recommendations`).set(authed(owner)),
      request(app).get(`/api/pets/${owner.petId}/care-recommendations`).set(authed(owner)),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const evalRows = await pool.query(
      'SELECT COUNT(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [owner.petId, 'rhythm'],
    );
    expect(evalRows.rows[0].n).toBe(1);
  });

  it('concurrent expiry sweep and reconcilePet serialize on ci:<pet> without deadlock', async () => {
    const owner = await seedPet(pool);
    const suggestionId = randomUUID();
    const past = new Date(Date.now() - 86_400_000);
    await pool.query(
      `INSERT INTO notifications (id, user_id, pet_id, title, message, kind, priority, is_read, read,
         created_at, suggestion_dedupe_key, suggestion_state, suggestion_expires_at)
       VALUES ($1,$2,$3,'S1','Suggestion',$4,'normal',false,false,NOW(),$5,'new',$6)`,
      [suggestionId, owner.userId, owner.petId, NOTIFICATION_KIND_SUGGESTION, buildS1DedupeKey(owner.petId), past],
    );
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        petIntelligenceAdvisoryKey(owner.petId),
      ]);
      const expiryP = runSuggestionExpirySweep(pool, new Date());
      const reconcileP = reconcilePet(pool, owner.petId, {
        families: [EVALUATION_FAMILIES.RHYTHM],
        actor: 'system',
      });
      await waitForLockWaiter();
      await holder.query('COMMIT');
      await Promise.all([expiryP, reconcileP]);
    } finally {
      holder.release();
    }
    const archived = await pool.query('SELECT archived_at FROM notifications WHERE id = $1', [suggestionId]);
    expect(archived.rows[0].archived_at).not.toBeNull();
    const evalRows = await pool.query(
      'SELECT COUNT(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [owner.petId, 'rhythm'],
    );
    expect(evalRows.rows[0].n).toBe(1);
  }, 15000);

  it('concurrent profile update and reconcilePet serialize on ci:<pet> without duplicate rows', async () => {
    const owner = await seedPet(pool);
    const holder = await pool.connect();
    let updateRes;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        petIntelligenceAdvisoryKey(owner.petId),
      ]);
      const updateP = request(app)
        .put(`/api/pets/${owner.petId}`)
        .set(authed(owner))
        .send({ name: 'Max', species: 'dog', dateOfBirth: '2020-01-01' });
      const reconcileP = reconcilePet(pool, owner.petId, {
        families: [EVALUATION_FAMILIES.RHYTHM],
        actor: 'system',
      });
      await waitForLockWaiter();
      await holder.query('COMMIT');
      [updateRes] = await Promise.all([updateP, reconcileP]);
    } finally {
      holder.release();
    }
    expect(updateRes.status).toBe(200);
    const evalRows = await pool.query(
      'SELECT COUNT(*)::int AS n FROM intelligence_evaluations WHERE pet_id = $1 AND rule_family = $2',
      [owner.petId, 'rhythm'],
    );
    expect(evalRows.rows[0].n).toBe(1);
  }, 15000);
});
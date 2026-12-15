/**
 * HF-1: suggestion inbox access and feedback authority (real PostgreSQL).
 */
import { randomUUID } from 'crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createApp } from '../../bin/server.js';
import { CO_PARENT_ROLE, CARER_ROLE } from '../../lib/petAccess.js';
import {
  buildCareFamilySuggestionDedupeKey,
} from '../../lib/notifications/suggestionInbox.js';
import { createDbPool } from './helpers/careHarness.js';
import { insertRecommendation, seedPet } from './helpers/careEligibilityFixtures.js';
import { deleteAccessForTargetUser } from '../../db/sharing/shareAccessQueries.js';
import { countActiveSuggestionsForUser } from '../../lib/suggestions/suggestionRateLimits.js';
import {
  authHeader,
  insertSuggestionNotification,
} from './helpers/suggestionInboxAuthorityFixtures.js';

let pool;
let app;

beforeAll(async () => {
  pool = createDbPool();
  const ready = await pool.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_name = 'notifications' AND column_name = 'suggestion_dedupe_key'`,
  );
  if (ready.rows.length === 0) {
    throw new Error('suggestion inbox authority tests require migrated PostgreSQL');
  }
  app = createApp(pool);
}, 60000);

afterAll(async () => {
  if (pool) await pool.end();
});

describe('suggestion inbox authority (real PG)', () => {
  it('revoked co-parent cannot list suggestions or count them as active', async () => {
    const owner = await seedPet(pool);
    const coParent = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    await pool.query(
      `INSERT INTO pet_access (id, pet_id, user_id, role, invited_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), owner.petId, coParent.userId, CO_PARENT_ROLE, owner.userId],
    );
    const notifId = await insertSuggestionNotification(pool, {
      userId: coParent.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });

    const listed = await request(app)
      .get('/api/notifications/suggestions')
      .set(authHeader(coParent.token));
    expect(listed.body.some((n) => n.id === notifId)).toBe(true);

    await deleteAccessForTargetUser(pool, owner.petId, coParent.userId);

    const after = await request(app)
      .get('/api/notifications/suggestions')
      .set(authHeader(coParent.token));
    expect(after.body.some((n) => n.id === notifId)).toBe(false);

    const active = await countActiveSuggestionsForUser(pool, coParent.userId);
    expect(active).toBe(0);

    const feedback = await request(app)
      .post(`/api/notifications/${notifId}/suggestion-feedback`)
      .set(authHeader(coParent.token))
      .send({ action: 'dismiss' });
    expect(feedback.status).toBe(404);
  });

  it('carer with access may archive inbox row but cannot change shared recommendation', async () => {
    const owner = await seedPet(pool);
    const carer = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    await pool.query(
      `INSERT INTO pet_access (id, pet_id, user_id, role, invited_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), owner.petId, carer.userId, CARER_ROLE, owner.userId],
    );
    const notifId = await insertSuggestionNotification(pool, {
      userId: carer.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });

    const feedback = await request(app)
      .post(`/api/notifications/${notifId}/suggestion-feedback`)
      .set(authHeader(carer.token))
      .send({ action: 'dismiss' });
    expect(feedback.status).toBe(200);

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(status.rows[0].status).toBe('pending');
  });

  it('dismiss on stale inbox row after accept leaves recommendation accepted', async () => {
    const owner = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId, { status: 'accepted' });
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    const notifId = await insertSuggestionNotification(pool, {
      userId: owner.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });

    const feedback = await request(app)
      .post(`/api/notifications/${notifId}/suggestion-feedback`)
      .set(authHeader(owner.token))
      .send({ action: 'dismiss' });
    expect(feedback.status).toBe(200);

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(status.rows[0].status).toBe('accepted');
  });

  it('mismatched dedupe pet id does not update another pets recommendation', async () => {
    const ownerA = await seedPet(pool);
    const ownerB = await seedPet(pool);
    const recB = await insertRecommendation(pool, ownerB.petId);
    const wrongKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', ownerB.petId);
    const notifId = await insertSuggestionNotification(pool, {
      userId: ownerA.userId,
      petId: ownerA.petId,
      dedupeKey: wrongKey,
      payload: {},
    });

    const feedback = await request(app)
      .post(`/api/notifications/${notifId}/suggestion-feedback`)
      .set(authHeader(ownerA.token))
      .send({ action: 'dismiss' });
    expect(feedback.status).toBe(200);

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recB]);
    expect(status.rows[0].status).toBe('pending');
  });

  it('keeps suggestion rows when one grant is removed but household full access remains', async () => {
    const owner = await seedPet(pool);
    const shared = await seedPet(pool);
    const householdId = randomUUID();
    await pool.query(
      'INSERT INTO households (id, name) VALUES ($1, $2)',
      [householdId, 'HF1 HH'],
    );
    await pool.query(
      `INSERT INTO household_members (household_id, user_id, access_tier, is_organiser)
       VALUES ($1, $2, 'full_access', false), ($1, $3, 'full_access', true)`,
      [householdId, shared.userId, owner.userId],
    );
    await pool.query(
      'INSERT INTO household_pets (household_id, pet_id) VALUES ($1, $2)',
      [householdId, owner.petId],
    );
    await pool.query(
      `INSERT INTO pet_access (id, pet_id, user_id, role, invited_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), owner.petId, shared.userId, CO_PARENT_ROLE, owner.userId],
    );

    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    const notifId = await insertSuggestionNotification(pool, {
      userId: shared.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });

    await pool.query(
      `DELETE FROM pet_access WHERE pet_id = $1 AND user_id = $2 AND role = $3`,
      [owner.petId, shared.userId, CO_PARENT_ROLE],
    );

    const listed = await request(app)
      .get('/api/notifications/suggestions')
      .set(authHeader(shared.token));
    expect(listed.body.some((n) => n.id === notifId)).toBe(true);

    await pool.query(
      'DELETE FROM household_members WHERE household_id = $1 AND user_id = $2',
      [householdId, shared.userId],
    );
    const { reconcileSuggestionsAfterHouseholdMemberRemoved } = await import(
      '../../lib/notifications/suggestionInboxAccess.js'
    );
    await reconcileSuggestionsAfterHouseholdMemberRemoved(pool, householdId, shared.userId);

    const gone = await request(app)
      .get('/api/notifications/suggestions')
      .set(authHeader(shared.token));
    expect(gone.body.some((n) => n.id === notifId)).toBe(false);
  });
});
/**
 * AAT coverage gaps for HF-1 suggestion inbox authority (real PostgreSQL).
 */
import { randomUUID } from 'crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createApp } from '../../bin/server.js';
import { addCalendarDaysIso } from '../../lib/calendarDate.js';
import { CO_PARENT_ROLE, CARER_ROLE } from '../../lib/petAccess.js';
import {
  buildCareFamilySuggestionDedupeKey,
} from '../../lib/notifications/suggestionInbox.js';
import {
  SUGGESTION_TYPE_MISSING_RECURRING,
  SUGGESTION_TYPE_WEIGHT_TREND,
} from '../../lib/suggestions/suggestionConstants.js';
import { createDbPool } from './helpers/careHarness.js';
import { insertRecommendation, seedPet } from './helpers/careEligibilityFixtures.js';
import {
  authHeader,
  carerRevokedWithStaleActiveSuggestion,
  insertSuggestionNotification,
  notificationRow,
  seedExtraUser,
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
    throw new Error('suggestion inbox authority coverage tests require migrated PostgreSQL');
  }
  app = createApp(pool);
}, 60000);

afterAll(async () => {
  if (pool) await pool.end();
});

describe('suggestion inbox authority coverage (real PG)', () => {
  it('unread-count and read mutations skip inaccessible suggestion rows', async () => {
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

    await carerRevokedWithStaleActiveSuggestion(pool, owner.petId, carer.userId);

    const unread = await request(app)
      .get('/api/notifications/unread-count')
      .set(authHeader(carer.token));
    expect(unread.status).toBe(200);
    expect(unread.body.unread_count).toBe(0);

    const general = await request(app).get('/api/notifications/').set(authHeader(carer.token));
    expect(general.body.some((n) => n.id === notifId)).toBe(false);

    const seen = await request(app)
      .post('/api/notifications/suggestions/seen')
      .set(authHeader(carer.token));
    expect(seen.status).toBe(200);

    const singleRead = await request(app)
      .put(`/api/notifications/${notifId}/read`)
      .set(authHeader(carer.token));
    expect(singleRead.status).toBe(200);

    const forYouReadAll = await request(app)
      .post('/api/notifications/read-all')
      .set(authHeader(carer.token))
      .send({ scope: 'for_you' });
    expect(forYouReadAll.status).toBe(200);

    const row = await notificationRow(pool, notifId);
    expect(row.suggestion_state).toBe('new');
    expect(row.is_read).toBe(false);
    expect(row.archived_at).toBeNull();
  });

  it('mark-all-read activity scope does not touch suggestion rows', async () => {
    const owner = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    const sugId = await insertSuggestionNotification(pool, {
      userId: owner.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });
    const activityId = randomUUID();
    await pool.query(
      `INSERT INTO notifications (
         id, user_id, title, message, type, kind, priority, is_read, read
       ) VALUES ($1, $2, 'Invite', 'Body', 'relationship', 'relationship', 'normal', false, false)`,
      [activityId, owner.userId],
    );

    await request(app)
      .post('/api/notifications/read-all')
      .set(authHeader(owner.token))
      .send({ scope: 'activity' });

    const activity = await notificationRow(pool, activityId);
    expect(activity.is_read).toBe(true);
    const suggestion = await notificationRow(pool, sugId);
    expect(suggestion.is_read).toBe(false);
    expect(suggestion.suggestion_state).toBe('new');
  });

  it('not_relevant on recommendation_id path updates shared row for recipient', async () => {
    const owner = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    const notifId = await insertSuggestionNotification(pool, {
      userId: owner.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId, care_family: 'dental', suggestion_key: 'dental_review_rhythm' },
    });

    const feedback = await request(app)
      .post(`/api/notifications/${notifId}/suggestion-feedback`)
      .set(authHeader(owner.token))
      .send({ action: 'not_relevant' });
    expect(feedback.status).toBe(200);

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(status.rows[0].status).toBe('not_relevant');
  });

  it('S1 and S2 feedback archive inbox only and leave care_recommendations pending', async () => {
    const owner = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const s1Id = await insertSuggestionNotification(pool, {
      userId: owner.userId,
      petId: owner.petId,
      dedupeKey: `missing_recurring:grooming:${owner.petId}`,
      payload: {},
      wireType: SUGGESTION_TYPE_MISSING_RECURRING,
    });
    const s2Id = await insertSuggestionNotification(pool, {
      userId: owner.userId,
      petId: owner.petId,
      dedupeKey: `weight_trend:${owner.petId}`,
      payload: {},
      wireType: SUGGESTION_TYPE_WEIGHT_TREND,
    });

    for (const id of [s1Id, s2Id]) {
      const res = await request(app)
        .post(`/api/notifications/${id}/suggestion-feedback`)
        .set(authHeader(owner.token))
        .send({ action: 'dismiss' });
      expect(res.status).toBe(200);
      const archived = await notificationRow(pool, id);
      expect(archived.suggestion_state).toBe('dismissed');
      expect(archived.archived_at).not.toBeNull();
    }

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(status.rows[0].status).toBe('pending');
  });

  it('concurrent recipient feedback on one pending recommendation settles to one terminal state', async () => {
    const owner = await seedPet(pool);
    const coParent = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    await pool.query(
      `INSERT INTO pet_access (id, pet_id, user_id, role, invited_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), owner.petId, coParent.userId, CO_PARENT_ROLE, owner.userId],
    );
    const ownerNotif = await insertSuggestionNotification(pool, {
      userId: owner.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });
    const coNotif = await insertSuggestionNotification(pool, {
      userId: coParent.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/notifications/${ownerNotif}/suggestion-feedback`)
        .set(authHeader(owner.token))
        .send({ action: 'dismiss' }),
      request(app)
        .post(`/api/notifications/${coNotif}/suggestion-feedback`)
        .set(authHeader(coParent.token))
        .send({ action: 'not_relevant' }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.status).toBeLessThan(500);
    expect(r2.status).toBeLessThan(500);

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(['dismissed', 'not_relevant']).toContain(status.rows[0].status);

    const repeat = await request(app)
      .post(`/api/notifications/${ownerNotif}/suggestion-feedback`)
      .set(authHeader(owner.token))
      .send({ action: 'dismiss' });
    expect(repeat.status).toBe(404);
  });

  it('expired absence guest cannot list or act on suggestion rows at read time', async () => {
    const owner = await seedPet(pool);
    const guest = await seedExtraUser(pool, 'guest');
    const recId = await insertRecommendation(pool, owner.petId);
    const dedupeKey = buildCareFamilySuggestionDedupeKey('dental', 'dental_review_rhythm', owner.petId);
    const today = new Date().toISOString().slice(0, 10);
    const absenceId = randomUUID();
    await pool.query(
      `INSERT INTO planned_absences (id, user_id, starts_on, ends_on, status, title, timezone)
       VALUES ($1, $2, $3, $4, 'active', 'Away', 'UTC')`,
      [absenceId, owner.userId, addCalendarDaysIso(today, -14), addCalendarDaysIso(today, -1)],
    );
    await pool.query(
      `INSERT INTO planned_absence_pets (planned_absence_id, pet_id) VALUES ($1, $2)`,
      [absenceId, owner.petId],
    );
    await pool.query(
      `INSERT INTO planned_absence_guest_grants
         (id, planned_absence_id, pet_id, grantee_user_id, granted_by_user_id, status)
       VALUES ($1, $2, $3, $4, $5, 'active')`,
      [randomUUID(), absenceId, owner.petId, guest.userId, owner.userId],
    );
    const notifId = await insertSuggestionNotification(pool, {
      userId: guest.userId,
      petId: owner.petId,
      dedupeKey,
      payload: { recommendation_id: recId },
    });

    const listed = await request(app)
      .get('/api/notifications/suggestions')
      .set(authHeader(guest.token));
    expect(listed.body.some((n) => n.id === notifId)).toBe(false);

    const feedback = await request(app)
      .post(`/api/notifications/${notifId}/suggestion-feedback`)
      .set(authHeader(guest.token))
      .send({ action: 'dismiss' });
    expect(feedback.status).toBe(404);

    const status = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [recId]);
    expect(status.rows[0].status).toBe('pending');
  });
});
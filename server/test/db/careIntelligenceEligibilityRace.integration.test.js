/**
 * Real-PostgreSQL race and read-consistency tests for HF-2 (#3021).
 * A stale evaluator or accept snapshot must never publish actionable intelligence after
 * memorialisation commits, and inbox GET/count must agree after cleanup.
 */
import { randomUUID } from 'crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createApp } from '../../bin/server.js';
import { createDbPool } from './helpers/careHarness.js';
import {
  careItemCount,
  insertRecommendation,
  recommendationStatus,
  seedPet,
} from './helpers/careEligibilityFixtures.js';
import { WITHDRAWN_INELIGIBLE_STATUS } from '../../lib/careIntelligence/eligibility.js';
import { buildS1DedupeKey } from '../../lib/suggestions/s1MissingRecurringCare.js';
import { NOTIFICATION_KIND_SUGGESTION } from '../../lib/notificationKind.js';
import { runSuggestionGeneration } from '../../lib/suggestions/suggestionGeneration.js';

let pool;
let app;

let priorProjectionEnv;

beforeAll(async () => {
  priorProjectionEnv = process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION;
  delete process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION;
  pool = createDbPool();
  app = createApp(pool);
}, 60000);

afterAll(async () => {
  if (priorProjectionEnv === undefined) {
    delete process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION;
  } else {
    process.env.CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION = priorProjectionEnv;
  }
  if (pool) await pool.end();
});

function authed(owner) {
  return { Authorization: `Bearer ${owner.token}` };
}

async function activeSuggestionCount(petId) {
  const r = await pool.query(
    `SELECT COUNT(*)::int AS n FROM notifications
     WHERE pet_id = $1 AND kind = $2 AND archived_at IS NULL
       AND (suggestion_state IS NULL OR suggestion_state IN ('new', 'seen'))`,
    [petId, NOTIFICATION_KIND_SUGGESTION],
  );
  return r.rows[0].n;
}

/** Resolves once another session is blocked waiting on a row lock. */
async function waitForLockWaiter() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (r.rows[0].n > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('no session blocked on the pet row lock');
}

/**
 * Resolves once `count` sessions are queued behind the given backend pid (the lock holder), directly
 * or through another waiter: a second waiter on the same row is blocked by the first, not the holder.
 */
async function waitForBlockedSessions(holderPid, count) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const r = await pool.query(
      `WITH RECURSIVE chain AS (
         SELECT pid FROM pg_stat_activity
         WHERE datname = current_database() AND $1 = ANY(pg_blocking_pids(pid))
         UNION
         SELECT a.pid FROM pg_stat_activity a JOIN chain c ON c.pid = ANY(pg_blocking_pids(a.pid))
       )
       SELECT COUNT(*)::int AS n FROM chain`,
      [holderPid],
    );
    if (r.rows[0].n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`fewer than ${count} sessions queued behind pid ${holderPid}`);
}

describe('eligibility races (real PG)', () => {
  it('control: an eligible dog gets an S1 suggestion from generation', async () => {
    const owner = await seedPet(pool);
    await runSuggestionGeneration(pool, { petId: owner.petId, now: new Date() });
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n FROM notifications
       WHERE pet_id = $1 AND suggestion_dedupe_key = $2 AND archived_at IS NULL`,
      [owner.petId, buildS1DedupeKey(owner.petId)],
    );
    expect(r.rows[0].n).toBe(1);
  });

  it('stale generation snapshot cannot publish after memorialisation commits (lock-ordered)', async () => {
    const owner = await seedPet(pool);
    const holder = await pool.connect();
    let generation;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM pets WHERE id = $1 FOR UPDATE', [owner.petId]);
      // Generation loads the pet alive, then blocks on the pet row lock held here.
      generation = runSuggestionGeneration(pool, { petId: owner.petId, now: new Date() });
      await waitForLockWaiter();
      await holder.query('UPDATE pets SET passed_away = true WHERE id = $1', [owner.petId]);
      await holder.query('COMMIT');
    } finally {
      holder.release();
    }
    await generation;

    expect(await activeSuggestionCount(owner.petId)).toBe(0);
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n FROM notifications
       WHERE pet_id = $1 AND suggestion_dedupe_key = $2 AND archived_at IS NULL`,
      [owner.petId, buildS1DedupeKey(owner.petId)],
    );
    expect(r.rows[0].n).toBe(0);
  });

  it('concurrent memorialise (update path) and generation converge with no actionable row', async () => {
    for (let i = 0; i < 3; i += 1) {
      const owner = await seedPet(pool);
      const recId = await insertRecommendation(pool, owner.petId);
      await Promise.all([
        request(app)
          .put(`/api/pets/${owner.petId}`)
          .set(authed(owner))
          .send({ name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: true }),
        runSuggestionGeneration(pool, { petId: owner.petId, now: new Date() }),
      ]);
      expect(await recommendationStatus(pool, recId)).toBe(WITHDRAWN_INELIGIBLE_STATUS);
      expect(await activeSuggestionCount(owner.petId)).toBe(0);
    }
  });

  it('concurrent memorialise and accept: accept either precedes it or creates nothing', async () => {
    for (let i = 0; i < 3; i += 1) {
      const owner = await seedPet(pool);
      const recId = await insertRecommendation(pool, owner.petId);
      const [, accept] = await Promise.all([
        request(app)
          .put(`/api/pets/${owner.petId}`)
          .set(authed(owner))
          .send({ name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: true }),
        request(app)
          .post(`/api/pets/${owner.petId}/care-recommendations/${recId}/respond`)
          .set(authed(owner))
          .send({ action: 'accept' }),
      ]);
      const status = await recommendationStatus(pool, recId);
      const items = await careItemCount(pool, owner.petId);
      if (status === WITHDRAWN_INELIGIBLE_STATUS) {
        expect(items).toBe(0);
      } else {
        // Accept won the lock first: its single care item predates memorialisation.
        expect(status).toBe('accepted');
        expect(accept.status).toBe(200);
        expect(items).toBe(1);
      }
    }
  });

  it.each([
    ['create replay (passedAway)', 'create'],
    ['species correction (cat to rabbit)', 'species'],
  ])('%s and generation converge with no actionable row, in either lock order', async (_label, kind) => {
    for (const generationFirst of [true, false]) {
      const owner = await seedPet(pool, { species: kind === 'species' ? 'cat' : 'dog' });
      const recId = await insertRecommendation(pool, owner.petId);
      const write = () => (async () => (kind === 'create'
        ? request(app).post('/api/pets').set(authed(owner))
          .send({ id: owner.petId, name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: true })
        : request(app).put(`/api/pets/${owner.petId}`).set(authed(owner))
          .send({ name: 'Max', species: 'rabbit', dateOfBirth: '2020-01-01', passedAway: false })))();
      const generate = () => runSuggestionGeneration(pool, { petId: owner.petId, now: new Date() });
      const [first, second] = generationFirst ? [generate, write] : [write, generate];

      // Both sessions block on the pet row lock held here, so the lock order is explicit.
      const holder = await pool.connect();
      let results;
      try {
        await holder.query('BEGIN');
        const { rows } = await holder.query('SELECT pg_backend_pid() AS pid');
        await holder.query('SELECT id FROM pets WHERE id = $1 FOR UPDATE', [owner.petId]);
        const firstRun = first();
        await waitForBlockedSessions(rows[0].pid, 1);
        const secondRun = second();
        await waitForBlockedSessions(rows[0].pid, 2);
        await holder.query('COMMIT');
        results = await Promise.all([firstRun, secondRun]);
      } finally {
        holder.release();
      }
      const writeRes = generationFirst ? results[1] : results[0]; // results follow start order
      expect(writeRes.status).toBeLessThan(300);

      expect(await recommendationStatus(pool, recId)).toBe(WITHDRAWN_INELIGIBLE_STATUS);
      expect(await activeSuggestionCount(owner.petId)).toBe(0);
    }
  });

  it.each([
    ['create replay (passedAway)', 'create'],
    ['species correction (cat to rabbit)', 'species'],
  ])('%s racing accept: accept either precedes it or creates nothing', async (_label, kind) => {
    for (let i = 0; i < 3; i += 1) {
      const owner = await seedPet(pool, { species: kind === 'species' ? 'cat' : 'dog' });
      const recId = await insertRecommendation(pool, owner.petId);
      const writeReq = kind === 'create'
        ? request(app).post('/api/pets').set(authed(owner))
          .send({ id: owner.petId, name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: true })
        : request(app).put(`/api/pets/${owner.petId}`).set(authed(owner))
          .send({ name: 'Max', species: 'rabbit', dateOfBirth: '2020-01-01', passedAway: false });
      const [writeRes, accept] = await Promise.all([
        writeReq,
        request(app)
          .post(`/api/pets/${owner.petId}/care-recommendations/${recId}/respond`)
          .set(authed(owner))
          .send({ action: 'accept' }),
      ]);
      // The profile write must succeed, or the race below would pass without exercising it.
      expect(writeRes.status).toBeLessThan(300);
      const status = await recommendationStatus(pool, recId);
      const items = await careItemCount(pool, owner.petId);
      if (status === WITHDRAWN_INELIGIBLE_STATUS) {
        expect(items).toBe(0);
        expect(accept.status).toBe(409);
      } else {
        // Accept won the lock first: its single care item predates the eligibility change.
        expect(status).toBe('accepted');
        expect(accept.status).toBe(200);
        expect(items).toBe(1);
      }
    }
  });

  it('inbox GET and unread-count agree with the archived suggestion rows after memorialisation', async () => {
    // Memorialised directly in the database: no profile write, so only read-time cleanup runs.
    const owner = await seedPet(pool, { passedAway: true });
    const suggestionId = randomUUID();
    const ordinaryId = randomUUID();
    await pool.query(
      `INSERT INTO notifications (id, user_id, pet_id, title, message, kind, priority, is_read, read,
         created_at, suggestion_dedupe_key, suggestion_state)
       VALUES ($1,$2,$3,'S1','Suggestion','${NOTIFICATION_KIND_SUGGESTION}','normal',false,false,NOW(),$4,'new'),
              ($5,$2,$3,'Care','Ordinary care note','care','normal',false,false,NOW(),NULL,NULL)`,
      [suggestionId, owner.userId, owner.petId, buildS1DedupeKey(owner.petId), ordinaryId],
    );

    const list = await request(app).get('/api/notifications').set(authed(owner));
    expect(list.status).toBe(200);
    const ids = list.body.map((n) => n.id);
    expect(ids).not.toContain(suggestionId);
    expect(ids).toContain(ordinaryId);

    // Only the ordinary care note remains unread; the archived suggestion is not counted.
    const count = await request(app).get('/api/notifications/unread-count').set(authed(owner));
    expect(count.status).toBe(200);
    expect(count.body.unread_count).toBe(1);

    const archived = await pool.query('SELECT archived_at FROM notifications WHERE id = $1', [suggestionId]);
    expect(archived.rows[0].archived_at).not.toBeNull();
  });
});

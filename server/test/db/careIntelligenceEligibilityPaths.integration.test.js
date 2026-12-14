/**
 * Real-PostgreSQL eligibility paths for HF-2 (#3021): create replay, update,
 * species correction, restore, and preservation of user history.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createApp } from '../../bin/server.js';
import { createDbPool } from './helpers/careHarness.js';
import {
  careItemCount,
  insertRecommendation,
  insertWelfare,
  recommendationStatus,
  seedPet,
  welfareRow,
} from './helpers/careEligibilityFixtures.js';
import { WITHDRAWN_INELIGIBLE_STATUS } from '../../lib/careIntelligence/eligibility.js';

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

describe('eligibility write paths (real PG)', () => {
  it('create replay with passedAway withdraws pending recommendations and welfare', async () => {
    const owner = await seedPet(pool);
    const recId = await insertRecommendation(pool, owner.petId);
    const welfareId = await insertWelfare(pool, owner.petId);

    const res = await request(app)
      .post('/api/pets')
      .set(authed(owner))
      .send({ id: owner.petId, name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: true });
    expect(res.status).toBeLessThan(300);

    expect(await recommendationStatus(pool, recId)).toBe(WITHDRAWN_INELIGIBLE_STATUS);
    expect((await welfareRow(pool, welfareId)).primary_outcome).toBe(WITHDRAWN_INELIGIBLE_STATUS);
  });

  it('update memorialisation preserves accepted and dismissed history', async () => {
    const owner = await seedPet(pool);
    const pendingId = await insertRecommendation(pool, owner.petId);
    const acceptedId = await insertRecommendation(pool, owner.petId, {
      key: 'wellness_review_rhythm', family: 'wellness', name: 'Wellness',
      rationale: 'careSuggestionWellnessWhy', status: 'accepted',
    });
    const dismissedId = await insertRecommendation(pool, owner.petId, {
      key: 'weight_monitoring_rhythm', family: 'weight', name: 'Weight',
      rationale: 'careSuggestionWeightWhy', status: 'dismissed',
    });

    const res = await request(app)
      .put(`/api/pets/${owner.petId}`)
      .set(authed(owner))
      .send({ name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: true });
    expect(res.status).toBe(200);

    expect(await recommendationStatus(pool, pendingId)).toBe(WITHDRAWN_INELIGIBLE_STATUS);
    expect(await recommendationStatus(pool, acceptedId)).toBe('accepted');
    expect(await recommendationStatus(pool, dismissedId)).toBe('dismissed');
  });

  it('species correction cat to rabbit withdraws only rules outside rabbit scope', async () => {
    const owner = await seedPet(pool, { species: 'cat', identificationStatus: 'no' });
    const rhythmId = await insertRecommendation(pool, owner.petId);
    const microchipId = await insertWelfare(pool, owner.petId);
    const acceptedId = await insertRecommendation(pool, owner.petId, {
      key: 'wellness_review_rhythm', family: 'wellness', name: 'Wellness',
      rationale: 'careSuggestionWellnessWhy', status: 'accepted',
    });

    const res = await request(app)
      .put(`/api/pets/${owner.petId}`)
      .set(authed(owner))
      .send({ name: 'Max', species: 'rabbit', dateOfBirth: '2020-01-01', passedAway: false });
    expect(res.status).toBe(200);

    expect(await recommendationStatus(pool, rhythmId)).toBe(WITHDRAWN_INELIGIBLE_STATUS);
    expect(await recommendationStatus(pool, acceptedId)).toBe('accepted');
    // Microchip welfare has no species limit, so it stays actionable.
    expect((await welfareRow(pool, microchipId)).status).toBe('pending');
  });

  it('restore to eligible reactivates only eligibility-withdrawn rows, never dismissed ones', async () => {
    const owner = await seedPet(pool, { identificationStatus: 'no' });
    const withdrawnId = await insertRecommendation(pool, owner.petId, {
      status: WITHDRAWN_INELIGIBLE_STATUS,
    });
    const dismissedId = await insertRecommendation(pool, owner.petId, {
      key: 'wellness_review_rhythm', family: 'wellness', name: 'Wellness',
      rationale: 'careSuggestionWellnessWhy', status: 'dismissed',
    });
    const welfareId = await insertWelfare(pool, owner.petId, {
      status: 'completed', primaryOutcome: WITHDRAWN_INELIGIBLE_STATUS,
    });

    const res = await request(app)
      .put(`/api/pets/${owner.petId}`)
      .set(authed(owner))
      .send({ name: 'Max', species: 'dog', dateOfBirth: '2020-01-01', passedAway: false });
    expect(res.status).toBe(200);

    // Reactivation of the withdrawn recommendation happens through the evaluator on read.
    await request(app).get(`/api/pets/${owner.petId}/care-recommendations`).set(authed(owner));

    expect(await recommendationStatus(pool, withdrawnId)).toBe('pending');
    expect(await recommendationStatus(pool, dismissedId)).toBe('dismissed');
    // Profile sync re-evaluates microchip welfare and reactivates only the eligibility-withdrawn row.
    expect((await welfareRow(pool, welfareId)).status).toBe('pending');
    expect(await careItemCount(pool, owner.petId)).toBe(0);
  });
});

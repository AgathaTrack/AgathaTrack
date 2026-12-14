import { randomUUID } from 'crypto';

import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { createApp } from '../../bin/server.js';
import { createDbPool } from './helpers/careHarness.js';
import { WITHDRAWN_INELIGIBLE_STATUS } from '../../lib/careIntelligence/eligibility.js';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';

let pool;
let app;

beforeAll(async () => {
  pool = createDbPool();
  const ready = await pool.query(
    `SELECT 1 FROM information_schema.tables WHERE table_name = 'care_recommendations'`,
  );
  if (ready.rows.length === 0) {
    throw new Error('careIntelligence eligibility integration tests require migrated PostgreSQL');
  }
  app = createApp(pool);
}, 60000);

afterAll(async () => {
  if (pool) await pool.end();
});

async function seedUserWithPet({ passedAway = false } = {}) {
  const userId = randomUUID();
  const petId = randomUUID();
  const email = `ci-elig-${userId}@example.com`;
  const passwordHash = await bcrypt.hash('TestPass123!', 10);
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name)
     VALUES ($1, $2, $3, 'CI', 'Elig')`,
    [userId, email, passwordHash],
  );
  await pool.query(
    `INSERT INTO pets (id, user_id, name, species, date_of_birth, passed_away, home_timezone)
     VALUES ($1, $2, 'Max', 'dog', '2020-01-01', $3, 'UTC')`,
    [petId, userId, passedAway],
  );
  const token = jwt.sign({ id: userId, email, typ: 'access' }, JWT_SECRET, { expiresIn: '1h' });
  return { userId, petId, token };
}

describe('care intelligence eligibility (real PG)', () => {
  it('memorialising withdraws pending recommendations and blocks accept', async () => {
    const { petId, token } = await seedUserWithPet();
    const recId = randomUUID();
    await pool.query(
      `INSERT INTO care_recommendations (
         id, pet_id, care_family, suggestion_key, status,
         engine_version, knowledge_version, suggested_name,
         suggested_frequency, suggested_frequency_interval, rationale_key
       ) VALUES ($1,$2,'dental','dental_review_rhythm','pending',
         '1','1','Dental','yearly',1,'careSuggestionDentalWhy')`,
      [recId, petId],
    );

    await request(app)
      .put(`/api/pets/${petId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Max', species: 'dog', passedAway: true });

    const row = await pool.query(
      'SELECT status FROM care_recommendations WHERE id = $1',
      [recId],
    );
    expect(row.rows[0].status).toBe(WITHDRAWN_INELIGIBLE_STATUS);

    const accept = await request(app)
      .post(`/api/pets/${petId}/care-recommendations/${recId}/respond`)
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'accept' });
    expect(accept.status).toBe(409);
    const items = await pool.query('SELECT id FROM care_items WHERE pet_id = $1', [petId]);
    expect(items.rows.length).toBe(0);
  });
});
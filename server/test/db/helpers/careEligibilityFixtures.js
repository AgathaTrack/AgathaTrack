/**
 * Shared PostgreSQL fixtures for care-intelligence eligibility integration tests (HF-2 / #3021).
 * Every helper creates its own user and pet so suites can run in any order.
 */
import { randomUUID } from 'crypto';

import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';

export async function seedPet(pool, {
  species = 'dog',
  passedAway = false,
  chipId = null,
  dateOfBirth = '2020-01-01',
  identificationStatus = 'unknown',
} = {}) {
  const userId = randomUUID();
  const petId = randomUUID();
  const email = `ci-elig-${userId}@example.com`;
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name)
     VALUES ($1, $2, 'hash', 'CI', 'Elig')`,
    [userId, email],
  );
  await pool.query(
    `INSERT INTO pets (id, user_id, name, species, date_of_birth, passed_away, home_timezone, chip_id,
       identification_status)
     VALUES ($1, $2, 'Max', $3, $4, $5, 'UTC', $6, $7)`,
    [petId, userId, species, dateOfBirth, passedAway, chipId, identificationStatus],
  );
  const token = jwt.sign({ id: userId, email, typ: 'access' }, JWT_SECRET, { expiresIn: '1h' });
  return { userId, petId, token };
}

export async function insertRecommendation(pool, petId, {
  family = 'dental',
  key = 'dental_review_rhythm',
  status = 'pending',
  name = 'Dental',
  rationale = 'careSuggestionDentalWhy',
} = {}) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO care_recommendations (
       id, pet_id, care_family, suggestion_key, status,
       engine_version, knowledge_version, suggested_name,
       suggested_frequency, suggested_frequency_interval, rationale_key
     ) VALUES ($1,$2,$3,$4,$5,'1','1',$6,'yearly',1,$7)`,
    [id, petId, family, key, status, name, rationale],
  );
  return id;
}

export async function insertWelfare(pool, petId, {
  subjectKey = 'microchip',
  dedupeKey = `welfare:microchip:${petId}`,
  status = 'pending',
  primaryOutcome = null,
} = {}) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO welfare_suggestions (
       id, pet_id, subject_key, dedupe_key, status, primary_outcome,
       rationale_key, engine_version, severity, created_at, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,'welfareMicrochipWhy','1',1,NOW(),NOW())`,
    [id, petId, subjectKey, dedupeKey, status, primaryOutcome],
  );
  return id;
}

export async function recommendationStatus(pool, id) {
  const r = await pool.query('SELECT status FROM care_recommendations WHERE id = $1', [id]);
  return r.rows[0]?.status ?? null;
}

export async function welfareRow(pool, id) {
  const r = await pool.query(
    'SELECT status, primary_outcome FROM welfare_suggestions WHERE id = $1',
    [id],
  );
  return r.rows[0] ?? null;
}

export async function careItemCount(pool, petId) {
  const r = await pool.query('SELECT COUNT(*)::int AS n FROM care_items WHERE pet_id = $1', [petId]);
  return r.rows[0].n;
}

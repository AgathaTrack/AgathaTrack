import { v4 as uuidv4 } from 'uuid';

import { ALL_EVALUATION_FAMILIES } from '../careIntelligence/evaluationFamily.js';
import { withPetIntelligenceWriter } from '../careIntelligence/petIntelligenceLock.js';
import {
  NOTIFICATION_KIND_SUGGESTION,
  NOTIFICATION_PRIORITY_NORMAL,
} from '../notificationKind.js';
import {
  SUGGESTION_EXPIRY_QUIET_WINDOW_DAYS,
  SUGGESTION_TTL_DAYS,
} from './suggestionConstants.js';

/**
 * Upsert an active suggestion inbox row (FR-SG-5). Updates copy/evidence on conflict.
 *
 * @returns {Promise<{ row: object, created: boolean }>}
 */
export async function upsertWave1Suggestion(pool, {
  userId,
  petId,
  petName,
  wireType,
  dedupeKey,
  title,
  message,
  confidence,
  payload,
}) {
  const expiresAt = new Date();
  expiresAt.setUTCDate(expiresAt.getUTCDate() + SUGGESTION_TTL_DAYS);

  const existing = await pool.query(
    `SELECT id FROM notifications
     WHERE user_id = $1
       AND suggestion_dedupe_key = $2
       AND kind = $3
       AND archived_at IS NULL
       AND suggestion_state IN ('new', 'seen')
     LIMIT 1`,
    [userId, dedupeKey, NOTIFICATION_KIND_SUGGESTION],
  );

  if (existing.rows.length > 0) {
    const updated = await pool.query(
      `UPDATE notifications
       SET title = $1,
           message = $2,
           pet_name = $3,
           type = $4,
           suggestion_confidence = $5,
           suggestion_expires_at = $6,
           suggestion_payload = $7::jsonb
       WHERE id = $8
       RETURNING *`,
      [
        title,
        message,
        petName,
        wireType,
        confidence,
        expiresAt,
        JSON.stringify(payload),
        existing.rows[0].id,
      ],
    );
    return { row: updated.rows[0], created: false };
  }

  const inserted = await pool.query(
    `INSERT INTO notifications (
       id, user_id, pet_id, pet_name, title, message, type, kind, priority,
       suggestion_dedupe_key, suggestion_state, suggestion_confidence,
       suggestion_expires_at, suggestion_payload
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9,
       $10, 'new', $11, $12, $13::jsonb
     )
     RETURNING *`,
    [
      uuidv4(),
      userId,
      petId,
      petName,
      title,
      message,
      wireType,
      NOTIFICATION_KIND_SUGGESTION,
      NOTIFICATION_PRIORITY_NORMAL,
      dedupeKey,
      confidence,
      expiresAt,
      JSON.stringify(payload),
    ],
  );
  return { row: inserted.rows[0], created: true };
}

export async function completeSuggestionsForDedupeKeys(pool, dedupeKeys) {
  if (!dedupeKeys.length) return;
  await pool.query(
    `UPDATE notifications
     SET suggestion_state = 'completed',
         archived_at = NOW()
     WHERE kind = $1
       AND archived_at IS NULL
       AND suggestion_dedupe_key = ANY($2::text[])
       AND suggestion_state IN ('new', 'seen')`,
    [NOTIFICATION_KIND_SUGGESTION, dedupeKeys],
  );
}

function expirySuppressUntil(now) {
  const suppressUntil = new Date(now);
  suppressUntil.setUTCDate(
    suppressUntil.getUTCDate() + SUGGESTION_EXPIRY_QUIET_WINDOW_DAYS,
  );
  return suppressUntil;
}

/**
 * Expire stale suggestion rows for one pet inside an active writer transaction.
 * @param {import('pg').PoolClient} db
 */
export async function expireStaleSuggestionsForPet(db, petId, now = new Date()) {
  const suppressUntil = expirySuppressUntil(now);
  await db.query(
    `UPDATE notifications
     SET suggestion_state = 'expired',
         archived_at = NOW(),
         suggestion_expires_at = $4
     WHERE kind = $1
       AND pet_id = $2
       AND archived_at IS NULL
       AND suggestion_state IN ('new', 'seen')
       AND suggestion_expires_at IS NOT NULL
       AND suggestion_expires_at < $3`,
    [NOTIFICATION_KIND_SUGGESTION, petId, now, suppressUntil],
  );
}

/**
 * Legacy or account-level rows with no pet scope (explicit null pet_id only).
 * @param {import('pg').Pool | import('pg').PoolClient} pool
 */
export async function expireStaleSuggestionsWithoutPet(pool, now = new Date()) {
  const suppressUntil = expirySuppressUntil(now);
  await pool.query(
    `UPDATE notifications
     SET suggestion_state = 'expired',
         archived_at = NOW(),
         suggestion_expires_at = $3
     WHERE kind = $1
       AND pet_id IS NULL
       AND archived_at IS NULL
       AND suggestion_state IN ('new', 'seen')
       AND suggestion_expires_at IS NOT NULL
       AND suggestion_expires_at < $2`,
    [NOTIFICATION_KIND_SUGGESTION, now, suppressUntil],
  );
}

/**
 * Global expiry: each pet with stale rows under `ci:<pet>`, then explicit null-pet rows.
 * @param {import('pg').Pool} pool
 */
export async function runSuggestionExpirySweep(pool, now = new Date()) {
  const petRows = await pool.query(
    `SELECT DISTINCT pet_id
     FROM notifications
     WHERE kind = $1
       AND pet_id IS NOT NULL
       AND archived_at IS NULL
       AND suggestion_state IN ('new', 'seen')
       AND suggestion_expires_at IS NOT NULL
       AND suggestion_expires_at < $2`,
    [NOTIFICATION_KIND_SUGGESTION, now],
  );
  for (const { pet_id: petId } of petRows.rows) {
    await withPetIntelligenceWriter(pool, petId, async (db) => {
      await expireStaleSuggestionsForPet(db, petId, now);
    }, { families: ALL_EVALUATION_FAMILIES });
  }
  await expireStaleSuggestionsWithoutPet(pool, now);
}

/** @deprecated Prefer {@link runSuggestionExpirySweep}. */
export async function expireStaleSuggestions(pool, now = new Date()) {
  await runSuggestionExpirySweep(pool, now);
}

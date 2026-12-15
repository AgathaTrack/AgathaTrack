/**
 * Shared fixtures for HF-1 suggestion inbox authority integration tests.
 */
import { randomUUID } from 'crypto';

import jwt from 'jsonwebtoken';

import { NOTIFICATION_KIND_SUGGESTION } from '../../../lib/notificationKind.js';
import { SUGGESTION_TYPE_CARE_FAMILY } from '../../../lib/notifications/suggestionInbox.js';

const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'default_secret';

export function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}

export async function insertSuggestionNotification(pool, {
  userId,
  petId,
  dedupeKey,
  payload,
  wireType = SUGGESTION_TYPE_CARE_FAMILY,
}) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO notifications (
       id, user_id, pet_id, title, message, type, kind, priority,
       is_read, read, suggestion_dedupe_key, suggestion_state, suggestion_payload
     ) VALUES (
       $1, $2, $3, 'Suggest', 'Body', $4, $5, 'normal',
       false, false, $6, 'new', $7::jsonb
     )`,
    [
      id,
      userId,
      petId,
      wireType,
      NOTIFICATION_KIND_SUGGESTION,
      dedupeKey,
      JSON.stringify(payload),
    ],
  );
  return id;
}

export async function seedExtraUser(pool, label) {
  const userId = randomUUID();
  const email = `sug-inbox-auth-${label}-${userId}@example.com`;
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name)
     VALUES ($1, $2, 'hash', 'Sug', 'Auth')`,
    [userId, email],
  );
  const token = jwt.sign({ id: userId, email, typ: 'access' }, JWT_SECRET, { expiresIn: '1h' });
  return { userId, token };
}

export async function notificationRow(pool, notifId) {
  const r = await pool.query(
    `SELECT suggestion_state, is_read, read, archived_at
     FROM notifications WHERE id = $1`,
    [notifId],
  );
  return r.rows[0];
}

/** Revoke carer grant then revive the row to exercise read-time guards only. */
export async function carerRevokedWithStaleActiveSuggestion(pool, ownerPetId, carerUserId) {
  const { deleteAccessForTargetUser } = await import('../../../db/sharing/shareAccessQueries.js');
  await deleteAccessForTargetUser(pool, ownerPetId, carerUserId);
  await pool.query(
    `UPDATE notifications
     SET archived_at = NULL, suggestion_state = 'new', is_read = false, read = false
     WHERE user_id = $1 AND pet_id = $2 AND kind = $3`,
    [carerUserId, ownerPetId, NOTIFICATION_KIND_SUGGESTION],
  );
}
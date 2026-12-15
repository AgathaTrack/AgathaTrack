import { withTransaction } from '../db/withTransaction.js';
import { NOTIFICATION_KIND_SUGGESTION } from '../notificationKind.js';
import { accessiblePetSql } from '../petAccess.js';
import { userIsSuggestionRecipient } from './suggestionInboxAccess.js';
import {
  parseCareFamilySuggestionDedupeKey,
  SUGGESTION_TYPE_CARE_FAMILY,
} from './suggestionInbox.js';

const DISMISS_SUPPRESS_DAYS = 30;
const NOT_RELEVANT_SUPPRESS_DAYS = 90;

/**
 * @param {import('pg').PoolClient} db
 * @returns {Promise<boolean>}
 */
async function syncCareFamilyRecommendationFromInbox(db, notification, status) {
  if (notification.type !== SUGGESTION_TYPE_CARE_FAMILY) return false;
  const petId = notification.pet_id;
  if (!petId) return false;

  const payload = notification.suggestion_payload || {};
  if (payload.recommendation_id) {
    const updated = await db.query(
      `UPDATE care_recommendations
       SET status = $1, responded_at = NOW(), updated_at = NOW()
       WHERE id = $2 AND pet_id = $3 AND status = 'pending'
       RETURNING id`,
      [status, payload.recommendation_id, petId],
    );
    return updated.rows.length > 0;
  }

  const parsed = parseCareFamilySuggestionDedupeKey(notification.suggestion_dedupe_key);
  if (!parsed || parsed.petId !== petId) return false;

  const updated = await db.query(
    `UPDATE care_recommendations
     SET status = $1, responded_at = NOW(), updated_at = NOW()
     WHERE pet_id = $2 AND care_family = $3 AND suggestion_key = $4 AND status = 'pending'
     RETURNING id`,
    [status, petId, parsed.careFamily, parsed.suggestionKey],
  );
  return updated.rows.length > 0;
}

/**
 * @param {import('pg').Pool} pool
 */
export async function applySuggestionFeedback(pool, userId, notificationId, action) {
  const normalized = String(action || '').trim();
  if (normalized !== 'dismiss' && normalized !== 'not_relevant') {
    return { error: 'Invalid action', status: 400 };
  }

  const recStatus = normalized === 'not_relevant' ? 'not_relevant' : 'dismissed';
  const suppressDays = normalized === 'not_relevant'
    ? NOT_RELEVANT_SUPPRESS_DAYS
    : DISMISS_SUPPRESS_DAYS;
  const suppressUntil = new Date();
  suppressUntil.setUTCDate(suppressUntil.getUTCDate() + suppressDays);

  return withTransaction(pool, async (db) => {
    const locked = await db.query(
      `SELECT * FROM notifications
       WHERE id = $1 AND user_id = $2 AND kind = $3 AND archived_at IS NULL
       FOR UPDATE`,
      [notificationId, userId, NOTIFICATION_KIND_SUGGESTION],
    );
    if (locked.rows.length === 0) {
      return { error: 'Notification not found', status: 404 };
    }
    const row = locked.rows[0];
    const petId = row.pet_id;

    if (!petId) {
      return { error: 'Notification not found', status: 404 };
    }
    const access = await db.query(
      `SELECT EXISTS (
         SELECT 1 FROM pets p
         WHERE p.id = $2 AND ${accessiblePetSql('p', '$1')}
       ) AS ok`,
      [userId, petId],
    );
    if (!access.rows[0]?.ok) {
      return { error: 'Notification not found', status: 404 };
    }

    const updated = await db.query(
      `UPDATE notifications
       SET suggestion_state = $1,
           archived_at = NOW(),
           suggestion_expires_at = $2
       WHERE id = $3
       RETURNING *`,
      [recStatus, suppressUntil, notificationId],
    );

    const canChangeShared = await userIsSuggestionRecipient(db, userId, petId);
    if (canChangeShared) {
      await syncCareFamilyRecommendationFromInbox(db, row, recStatus);
    }

    return {
      notification: updated.rows[0],
      allowStrike: canChangeShared,
      wireType: row.type,
    };
  });
}

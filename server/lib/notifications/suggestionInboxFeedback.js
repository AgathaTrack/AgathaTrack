import { ALL_EVALUATION_FAMILIES } from '../careIntelligence/evaluationFamily.js';
import { withPetIntelligenceWriter } from '../careIntelligence/petIntelligenceLock.js';
import { NOTIFICATION_KIND_SUGGESTION } from '../notificationKind.js';
import { accessiblePetForSuggestionInboxSql } from '../petAccess.js';
import { suggestionRecipientSql } from './suggestionInboxAccess.js';
import {
  parseCareFamilySuggestionDedupeKey,
  SUGGESTION_TYPE_CARE_FAMILY,
} from './suggestionInbox.js';

const DISMISS_SUPPRESS_DAYS = 30;
const NOT_RELEVANT_SUPPRESS_DAYS = 90;

/**
 * @param {import('pg').PoolClient} db
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
async function syncCareFamilyRecommendationFromInbox(db, userId, notification, status) {
  if (notification.type !== SUGGESTION_TYPE_CARE_FAMILY) return false;
  const petId = notification.pet_id;
  if (!petId) return false;

  const payload = notification.suggestion_payload || {};
  if (payload.recommendation_id) {
    const params = [status, payload.recommendation_id, petId, userId];
    let familyClause = '';
    if (payload.care_family && payload.suggestion_key) {
      familyClause = ' AND cr.care_family = $5 AND cr.suggestion_key = $6';
      params.push(payload.care_family, payload.suggestion_key);
    }
    const updated = await db.query(
      `UPDATE care_recommendations cr
       SET status = $1, responded_at = NOW(), updated_at = NOW()
       WHERE cr.id = $2 AND cr.pet_id = $3 AND cr.status = 'pending'${familyClause}
         AND EXISTS (
           SELECT 1 FROM pets p
           WHERE p.id = $3 AND ${accessiblePetForSuggestionInboxSql('p', '$4')}
         )
         AND ${suggestionRecipientSql('$3', '$4')}
       RETURNING cr.id`,
      params,
    );
    return updated.rows.length > 0;
  }

  const parsed = parseCareFamilySuggestionDedupeKey(notification.suggestion_dedupe_key);
  if (!parsed || parsed.petId !== petId) return false;

  const updated = await db.query(
    `UPDATE care_recommendations cr
     SET status = $1, responded_at = NOW(), updated_at = NOW()
     WHERE cr.pet_id = $2 AND cr.care_family = $3 AND cr.suggestion_key = $4 AND cr.status = 'pending'
       AND EXISTS (
         SELECT 1 FROM pets p
         WHERE p.id = $2 AND ${accessiblePetForSuggestionInboxSql('p', '$5')}
       )
       AND ${suggestionRecipientSql('$2', '$5')}
     RETURNING cr.id`,
    [status, petId, parsed.careFamily, parsed.suggestionKey, userId],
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

  const peek = await pool.query(
    `SELECT pet_id FROM notifications
     WHERE id = $1 AND user_id = $2 AND kind = $3 AND archived_at IS NULL`,
    [notificationId, userId, NOTIFICATION_KIND_SUGGESTION],
  );
  const petId = peek.rows[0]?.pet_id;
  if (!petId) {
    return { error: 'Notification not found', status: 404 };
  }

  const { result } = await withPetIntelligenceWriter(pool, petId, async (db) => {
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
    if (row.pet_id !== petId) {
      return { error: 'Notification not found', status: 404 };
    }

    const access = await db.query(
      `SELECT EXISTS (
         SELECT 1 FROM pets p
         WHERE p.id = $2 AND ${accessiblePetForSuggestionInboxSql('p', '$1')}
       ) AS ok`,
      [userId, petId],
    );
    if (!access.rows[0]?.ok) {
      return { error: 'Notification not found', status: 404 };
    }

    const recipient = await db.query(
      `SELECT EXISTS (SELECT 1 WHERE ${suggestionRecipientSql('$2', '$1')}) AS ok`,
      [userId, petId],
    );
    const canChangeShared = recipient.rows[0]?.ok === true;

    const updated = await db.query(
      `UPDATE notifications
       SET suggestion_state = $1,
           archived_at = NOW(),
           suggestion_expires_at = $2
       WHERE id = $3
       RETURNING *`,
      [recStatus, suppressUntil, notificationId],
    );

    if (canChangeShared) {
      await syncCareFamilyRecommendationFromInbox(db, userId, row, recStatus);
    }

    return {
      notification: updated.rows[0],
      allowStrike: canChangeShared,
      wireType: row.type,
    };
  }, { families: ALL_EVALUATION_FAMILIES });
  return result ?? { error: 'Notification not found', status: 404 };
}
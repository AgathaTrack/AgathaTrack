import express from 'express';
import { createApiLimiter } from '../config/rateLimit.js';
import { publicError } from '../config/security.js';
import { extractUserId } from '../lib/requireAuth.js';
import { checkDueNotifications } from '../lib/checkDueNotifications.js';
import { buildNotificationDeepLink } from '../lib/notifications/deepLink.js';
import { enrichNotificationsWithOccurrenceId } from '../lib/notifications/occurrenceDeepLink.js';
import { careClockFromRequest } from '../lib/care/occurrence/careAsOf.js';
import {
  normaliseKind,
  normalisePriority,
} from '../lib/notificationKind.js';
import { NOTIFICATION_INBOX_ACTIVE_WHERE } from '../lib/notificationHelper.js';
import {
  applySuggestionFeedback,
  markSuggestionsSeen,
  SUGGESTION_INBOX_ACTIVE_WHERE,
} from './notifications/suggestionInbox.js';
import {
  accessibleActiveSuggestionSql,
  generalInboxIncludesSuggestionSql,
} from '../lib/notifications/suggestionInboxAccess.js';
import { reconcileIneligibleIntelligenceForUserInbox } from '../lib/careIntelligence/reconcileEligibility.js';

function intelligenceInboxErrorResponse(err, res) {
  if (err?.code === 'INTELLIGENCE_LOCK_TIMEOUT') {
    res.status(503).json({
      error: 'Care intelligence temporarily unavailable',
      code: 'intelligence_unavailable',
    });
    return true;
  }
  return false;
}
import {
  getNotificationPreferences,
  patchNotificationPreferences,
} from './notifications/preferencesHandlers.js';
import { registerAccountSecurityFeedbackRoutes } from './notifications/accountSecurityFeedback.js';
import {
  markAllReadKindFilter,
  parseMarkAllReadScope,
} from '../lib/notificationMarkAllRead.js';

export function notificationToMap(row) {
  const petId = row.pet_id || null;
  const healthEntryId = row.health_entry_id || null;
  const healthOccurrenceId = row.health_occurrence_id || null;
  return {
    id: row.id,
    user_id: row.user_id,
    pet_id: petId,
    pet_name: row.pet_name || null,
    health_entry_id: healthEntryId,
    health_occurrence_id: healthOccurrenceId,
    deep_link: buildNotificationDeepLink(petId, healthEntryId, healthOccurrenceId),
    organization_id: row.organization_id || null,
    title: row.title || '',
    message: row.message || '',
    type: row.type || 'general',
    kind: normaliseKind(row.kind),
    priority: normalisePriority(row.priority),
    resolved_at: row.resolved_at
      ? row.resolved_at.toISOString?.() || String(row.resolved_at)
      : null,
    is_read: row.is_read ?? row.read ?? false,
    created_at: row.created_at ? row.created_at.toISOString?.() || String(row.created_at) : null,
    suggestion_dedupe_key: row.suggestion_dedupe_key || null,
    suggestion_state: row.suggestion_state || null,
    suggestion_confidence: row.suggestion_confidence != null
      ? Number(row.suggestion_confidence)
      : null,
    suggestion_expires_at: row.suggestion_expires_at
      ? row.suggestion_expires_at.toISOString?.() || String(row.suggestion_expires_at)
      : null,
    suggestion_payload: row.suggestion_payload ?? null,
  };
}

export default function notificationsRoutes(pool) {
  const router = express.Router();
  router.use(createApiLimiter());

  router.get('/', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      await reconcileIneligibleIntelligenceForUserInbox(pool, userId);
      const petId = (req.query.pet_id || '').trim() || null;
      const params = [userId];
      let petFilter = '';
      if (petId) {
        petFilter = ' AND pet_id = $2';
        params.push(petId);
      }
      const result = await pool.query(
        `SELECT * FROM notifications
         WHERE user_id = $1
           AND ${NOTIFICATION_INBOX_ACTIVE_WHERE}
           AND ${generalInboxIncludesSuggestionSql('$1')}${petFilter}
         ORDER BY created_at DESC`,
        params,
      );
      const enriched = await enrichNotificationsWithOccurrenceId(pool, result.rows);
      res.json(enriched.map(notificationToMap));
    } catch (err) {
      if (intelligenceInboxErrorResponse(err, res)) return;
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.get('/suggestions', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      await reconcileIneligibleIntelligenceForUserInbox(pool, userId);
      const petId = (req.query.pet_id || '').trim() || null;
      const params = [userId];
      let petFilter = '';
      if (petId) {
        petFilter = ' AND pet_id = $2';
        params.push(petId);
      }
      const result = await pool.query(
        `SELECT * FROM notifications
         WHERE user_id = $1
           AND ${SUGGESTION_INBOX_ACTIVE_WHERE}
           AND ${accessibleActiveSuggestionSql('$1')}${petFilter}
         ORDER BY created_at DESC`,
        params,
      );
      const enriched = await enrichNotificationsWithOccurrenceId(pool, result.rows);
      res.json(enriched.map(notificationToMap));
    } catch (err) {
      if (intelligenceInboxErrorResponse(err, res)) return;
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.post('/suggestions/seen', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const petId = (req.body?.pet_id || req.query?.pet_id || '').trim() || null;
      await markSuggestionsSeen(pool, userId, { petId });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.get('/unread-count', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      await reconcileIneligibleIntelligenceForUserInbox(pool, userId);
      const result = await pool.query(
        `SELECT COUNT(*) as count FROM notifications
         WHERE user_id = $1
           AND ${NOTIFICATION_INBOX_ACTIVE_WHERE}
           AND ${generalInboxIncludesSuggestionSql('$1')}
           AND (is_read = false OR (is_read IS NULL AND read = false))`,
        [userId],
      );
      res.json({ unread_count: parseInt(result.rows[0].count, 10) });
    } catch (err) {
      if (intelligenceInboxErrorResponse(err, res)) return;
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.put('/:id/read', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      await pool.query(
        `UPDATE notifications SET is_read = true, read = true
         WHERE id = $1 AND user_id = $2
           AND ${generalInboxIncludesSuggestionSql('$2')}`,
        [req.params.id, userId],
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.post('/:id/read', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      await pool.query(
        `UPDATE notifications SET is_read = true, read = true
         WHERE id = $1 AND user_id = $2
           AND ${generalInboxIncludesSuggestionSql('$2')}`,
        [req.params.id, userId],
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });

  const handleMarkAllRead = async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const scope = parseMarkAllReadScope(
        req.body?.scope ?? req.query?.scope,
      );
      const kindFilter = markAllReadKindFilter(scope);
      await pool.query(
        `UPDATE notifications SET is_read = true, read = true
         WHERE user_id = $1 AND ${kindFilter}`,
        [userId],
      );
      res.json({ success: true, scope });
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  };

  router.put('/read-all', handleMarkAllRead);

  router.post('/read-all', handleMarkAllRead);

  const handlePreferencesGet = async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const prefs = await getNotificationPreferences(pool, userId);
      res.json(prefs);
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  };

  const handlePreferencesPatch = async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const prefs = await patchNotificationPreferences(pool, userId, req.body);
      res.json(prefs);
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  };

  router.get('/preferences', handlePreferencesGet);
  router.put('/preferences', handlePreferencesPatch);
  router.patch('/preferences', handlePreferencesPatch);

  registerAccountSecurityFeedbackRoutes(router, pool);

  router.post('/:id/suggestion-feedback', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const outcome = await applySuggestionFeedback(
        pool,
        userId,
        req.params.id,
        req.body?.action,
      );
      if (outcome.error) {
        return res.status(outcome.status).json({ error: outcome.error });
      }
      res.json(notificationToMap(outcome.notification));
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.post('/check-due', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const petNames = req.body?.pet_names || req.body?.petNames || {};
      const result = await checkDueNotifications(pool, userId, petNames, {
        clock: careClockFromRequest(req),
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });

  return router;
}

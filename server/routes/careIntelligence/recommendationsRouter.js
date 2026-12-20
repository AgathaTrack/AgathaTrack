import { v4 as uuidv4 } from 'uuid';

import { publicError } from '../../config/security.js';
import { logAuditEventSafe } from '../../lib/audit.js';
import { normalizeCalendarDateInput } from '../../lib/calendarDate.js';
import {
  ELIGIBILITY_RULE,
  isRecommendationEligibleForPet,
  WITHDRAWN_INELIGIBLE_STATUS,
} from '../../lib/careIntelligence/eligibility.js';
import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { reconcilePetIntelligenceEligibility } from '../../lib/careIntelligence/reconcileEligibility.js';
import { runWithLockedPet, withPetIntelligenceWriter } from '../../lib/careIntelligence/petIntelligenceLock.js';
import { hasPetCapability, PET_CAPABILITIES } from '../../lib/petCapabilityPolicy.js';
import { accessiblePetSql } from '../../lib/petAccess.js';
import {
  createInitialOccurrences,
  runCareCommand,
} from '../../lib/care/occurrence/index.js';
import { defaultRecurrenceAnchorForCareFamily } from '../../lib/care/schedule/recurrenceAnchorDefaults.js';
import { extractUserId } from '../pets/shared.js';
import {
  RESPONSE_ACTIONS,
  recommendationToMap,
} from './shared.js';
import {
  buildAcceptedHealthEntry,
  buildRecommendationInsertValues,
  evaluateCareRecommendationCandidates,
} from './ruleEngine.js';
import { syncPetRecommendationsToInbox } from '../../lib/notifications/suggestionInbox.js';

// Access check only. Source reads for generation happen inside the locked writer (01C FR-01).
async function loadAccessiblePet(pool, userId, petId) {
  const petResult = await pool.query(
    `SELECT p.* FROM pets p
     WHERE p.id = $1 AND ${accessiblePetSql('p', '$2')}`,
    [petId, userId],
  );
  return petResult.rows[0] || null;
}

async function syncPendingRecommendations(pool, petId, candidates, pet) {
  const pending = [];
  for (const candidate of candidates) {
    const existing = await pool.query(
      `SELECT * FROM care_recommendations
       WHERE pet_id = $1 AND care_family = $2 AND suggestion_key = $3`,
      [petId, candidate.care_family, candidate.suggestion_key],
    );
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (row.status === WITHDRAWN_INELIGIBLE_STATUS) {
        if (!isRecommendationEligibleForPet(pet)) {
          continue;
        }
        const reactivated = await pool.query(
          `UPDATE care_recommendations
           SET status = 'pending',
               suggested_name = $1,
               rationale_key = $2,
               engine_version = $3,
               knowledge_version = $4,
               suggested_frequency = $5,
               suggested_frequency_interval = $6,
               responded_at = NULL,
               updated_at = NOW()
           WHERE id = $7
           RETURNING *`,
          [
            candidate.suggested_name,
            candidate.rationale_key,
            candidate.engine_version,
            candidate.knowledge_version,
            candidate.suggested_frequency,
            candidate.suggested_frequency_interval,
            row.id,
          ],
        );
        pending.push(reactivated.rows[0]);
        continue;
      }
      if (row.status === 'pending') {
        const copyStale = row.knowledge_version === candidate.knowledge_version
          && (row.suggested_name !== candidate.suggested_name
            || row.rationale_key !== candidate.rationale_key);
        if (copyStale) {
          const refreshed = await pool.query(
            `UPDATE care_recommendations
             SET suggested_name = $1,
                 rationale_key = $2,
                 updated_at = NOW()
             WHERE id = $3
             RETURNING *`,
            [candidate.suggested_name, candidate.rationale_key, row.id],
          );
          pending.push(refreshed.rows[0]);
        } else {
          pending.push(row);
        }
      }
      continue;
    }
    const id = uuidv4();
    const inserted = await pool.query(
      `INSERT INTO care_recommendations (
         id, pet_id, care_family, suggestion_key, status,
         engine_version, knowledge_version, suggested_name,
         suggested_frequency, suggested_frequency_interval,
         rationale_key
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      buildRecommendationInsertValues(petId, candidate, id),
    );
    pending.push(inserted.rows[0]);
  }
  return pending;
}

async function createRhythmFromRecommendation(db, recommendation, userId, adjust) {
  const entryId = uuidv4();
  const payload = buildAcceptedHealthEntry({
    petId: recommendation.pet_id,
    userId,
    recommendation,
    adjust,
  });
  const startDate = normalizeCalendarDateInput(payload.startDate);
  const nextDueDate = normalizeCalendarDateInput(payload.nextDueDate);
  const insertEntry = (txn) => txn.query(
    `INSERT INTO care_items (
       id, pet_id, user_id, name, type, dosage, frequency, frequency_interval,
       start_date, next_due_date, recurrence_anchor, remind_days_before,
       status, care_family, care_setting, care_planning, care_importance,
       importance_overridden, care_source
     ) VALUES ($1,$2,$3,$4,$5,'',$6,$7,$8,$9,$16,7,'active',$10,$11,$12,$13,$14,$15)
     RETURNING *`,
    [
      entryId,
      payload.petId,
      payload.userId,
      payload.name,
      payload.type,
      payload.frequency,
      payload.frequencyInterval,
      startDate,
      nextDueDate,
      payload.careFamily,
      payload.careSetting,
      payload.carePlanning,
      payload.careImportance,
      payload.importanceOverridden,
      payload.careSource,
      defaultRecurrenceAnchorForCareFamily(payload.careFamily),
    ],
  );
  await runCareCommand(db, { entryId, userId, beforeLock: insertEntry }, (ctx) =>
    createInitialOccurrences(ctx, { firstDate: nextDueDate || startDate || null }));
  return entryId;
}

function recommendationAcceptForbidden(recommendation, pet) {
  if (recommendation.status === WITHDRAWN_INELIGIBLE_STATUS) {
    return true;
  }
  if (!isRecommendationEligibleForPet(pet)) {
    return true;
  }
  if (recommendation.status !== 'pending') {
    return recommendation.status !== 'accepted' && recommendation.status !== 'adjusted';
  }
  return false;
}

export function registerCareIntelligenceRoutes(router, pool) {
  router.get('/:id/care-recommendations', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const petId = req.params.id;
    try {
      if (!(await hasPetCapability(pool, userId, petId, PET_CAPABILITIES.HEALTH_VIEW))) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const accessiblePet = await loadAccessiblePet(pool, userId, petId);
      if (!accessiblePet) return res.status(404).json({ error: 'Pet not found' });
      // One evaluation clock for this request (R-035): age and rules read the same instant.
      const clock = new Date();

      // Source reads, candidate evaluation, pending writes and the inbox projection all run
      // on the locked writer client: one transaction, one snapshot, no post-lock writes.
      const { pet: lockedPet, result: pending } = await runWithLockedPet(
        pool,
        petId,
        async (db, pet) => {
          await reconcilePetIntelligenceEligibility(db, pet);
          // Rhythm facts come from the shared context, read on this locked client (R-035).
          const context = await buildIntelligenceContext(db, petId, {
            rules: [ELIGIBILITY_RULE.RHYTHM],
            clock,
            pet,
          });
          const recsResult = await db.query(
            'SELECT * FROM care_recommendations WHERE pet_id = $1',
            [petId],
          );
          const candidates = evaluateCareRecommendationCandidates({
            pet,
            healthEntries: context.careRows,
            existingRecommendations: recsResult.rows,
            now: clock,
          });
          const pendingRows = isRecommendationEligibleForPet(pet)
            ? await syncPendingRecommendations(db, petId, candidates, pet)
            : [];
          await syncPetRecommendationsToInbox(db, userId, petId);
          return pendingRows;
        },
      );
      if (!lockedPet) return res.status(404).json({ error: 'Pet not found' });
      res.json((pending || []).map(recommendationToMap));
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });

  router.post('/:id/care-recommendations/:recommendationId/respond', async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const { id: petId, recommendationId } = req.params;
    const action = (req.body?.action || '').trim();
    if (!RESPONSE_ACTIONS.has(action)) {
      return res.status(400).json({ error: 'Invalid action' });
    }
    try {
      if (action === 'adjust') {
        return res.status(400).json({ error: 'Adjust is not available yet' });
      }
      if (!(await hasPetCapability(pool, userId, petId, PET_CAPABILITIES.HEALTH_EDIT))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      // 01C: advisory-first shared writer (ci:<pet> before the pet row lock).
      const { pet: lockedPetRow, result: outcome } = await withPetIntelligenceWriter(pool, petId, async (db, pet) => {
        await reconcilePetIntelligenceEligibility(db, pet);

        const recResult = await db.query(
          `SELECT * FROM care_recommendations WHERE id = $1 AND pet_id = $2`,
          [recommendationId, petId],
        );
        if (recResult.rows.length === 0) {
          return { error: 'Recommendation not found', status: 404 };
        }
        const recommendation = recResult.rows[0];

        if (action === 'accept') {
          if (recommendation.health_entry_id) {
            return { body: recommendationToMap(recommendation) };
          }
          if (recommendationAcceptForbidden(recommendation, pet)) {
            if (recommendation.status === 'accepted' || recommendation.status === 'adjusted') {
              return { body: recommendationToMap(recommendation) };
            }
            return { error: 'Pet is not eligible for this recommendation', status: 409 };
          }

          const adjust = req.body?.adjust ?? null;
          const healthEntryId = await createRhythmFromRecommendation(
            db,
            recommendation,
            userId,
            adjust,
          );
          const updated = await db.query(
            `UPDATE care_recommendations
             SET status = 'accepted', health_entry_id = $1, responded_at = NOW(), updated_at = NOW()
             WHERE id = $2
             RETURNING *`,
            [healthEntryId, recommendationId],
          );
          const updatedRow = updated.rows[0];
          logAuditEventSafe(pool, {
            actorUserId: userId,
            action: 'care_recommendation.accepted',
            resourceType: 'care_recommendation',
            resourceId: recommendationId,
            petId,
            metadata: {
              care_family: updatedRow.care_family,
              suggestion_key: updatedRow.suggestion_key,
              health_entry_id: healthEntryId,
            },
            req,
          });
          return { body: recommendationToMap(updatedRow) };
        }

        if (recommendation.status === WITHDRAWN_INELIGIBLE_STATUS) {
          return { error: 'Recommendation is no longer actionable', status: 409 };
        }

        const status = action === 'not_relevant' ? 'not_relevant' : 'dismissed';
        const updated = await db.query(
          `UPDATE care_recommendations
           SET status = $1, responded_at = NOW(), updated_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [status, recommendationId],
        );
        const updatedRow = updated.rows[0];
        logAuditEventSafe(pool, {
          actorUserId: userId,
          action: `care_recommendation.${status}`,
          resourceType: 'care_recommendation',
          resourceId: recommendationId,
          petId,
          metadata: {
            care_family: updatedRow.care_family,
            suggestion_key: updatedRow.suggestion_key,
          },
          req,
        });
        return { body: recommendationToMap(updatedRow) };
      });

      if (!lockedPetRow) {
        return res.status(404).json({ error: 'Pet not found' });
      }
      if (outcome.error) {
        return res.status(outcome.status).json({ error: outcome.error });
      }
      return res.json(outcome.body);
    } catch (err) {
      res.status(500).json({ error: publicError(err) });
    }
  });
}
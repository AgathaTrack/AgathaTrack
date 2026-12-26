/**
 * Per-family reconcile adapters for ensureFresh (01C). System-actor writes only.
 */

import { v4 as uuidv4 } from 'uuid';

import {
  ELIGIBILITY_RULE,
  isRecommendationEligibleForPet,
  WITHDRAWN_INELIGIBLE_STATUS,
} from '../../lib/careIntelligence/eligibility.js';
import { buildIntelligenceContext } from '../../lib/careIntelligence/intelligenceContext.js';
import { mayWriteInboxProjections } from '../../lib/careIntelligence/projectionRolloutFlag.js';
import { reconcilePetIntelligenceEligibilityLocked } from '../../lib/careIntelligence/reconcileEligibility.js';
import { syncPetRecommendationsToInbox } from '../../lib/notifications/suggestionInbox.js';
import {
  buildRecommendationInsertValues,
  evaluateCareRecommendationCandidates,
} from './ruleEngine.js';
import { syncPetSafeguardsOnLockedPet, safeguardToMap } from './safeguardsService.js';
import { syncPetWelfareSuggestions } from './welfare/syncPetWelfareSuggestions.js';
import { welfareSuggestionToMap, isWelfareDedupeSuppressed } from './welfareSuggestionsService.js';
import { recommendationToMap } from './shared.js';

export async function syncPendingRecommendations(db, petId, candidates, pet) {
  const pending = [];
  for (const candidate of candidates) {
    const existing = await db.query(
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
        const reactivated = await db.query(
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
          const refreshed = await db.query(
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
    const inserted = await db.query(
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

export async function reconcileRhythmFamily(db, pet, clock) {
  await reconcilePetIntelligenceEligibilityLocked(db, pet);
  const context = await buildIntelligenceContext(db, pet.id, {
    rules: [ELIGIBILITY_RULE.RHYTHM],
    clock,
    pet,
  });
  const recsResult = await db.query(
    'SELECT * FROM care_recommendations WHERE pet_id = $1',
    [pet.id],
  );
  const candidates = evaluateCareRecommendationCandidates({
    pet,
    healthEntries: context.careRows,
    existingRecommendations: recsResult.rows,
    now: clock,
  });
  const pendingRows = isRecommendationEligibleForPet(pet)
    ? await syncPendingRecommendations(db, pet.id, candidates, pet)
    : [];
  if (mayWriteInboxProjections()) {
    await syncPetRecommendationsToInbox(db, null, pet.id);
  }
  return pendingRows.map(recommendationToMap);
}

export async function readStoredRhythm(db, pet) {
  const rows = await db.query(
    `SELECT * FROM care_recommendations WHERE pet_id = $1 AND status = 'pending'`,
    [pet.id],
  );
  return rows.rows.map(recommendationToMap);
}

export async function reconcileSafeguardFamily(db, pet, clock) {
  const rows = await syncPetSafeguardsOnLockedPet(db, pet, clock);
  return (rows || []).filter((row) => row.status === 'active').map(safeguardToMap);
}

export async function readStoredSafeguard(db, pet) {
  const rows = await db.query(
    `SELECT * FROM care_safeguards WHERE pet_id = $1 AND status = 'active'`,
    [pet.id],
  );
  return rows.rows.map(safeguardToMap);
}

export async function reconcileWelfareFamily(db, pet, clock) {
  await reconcilePetIntelligenceEligibilityLocked(db, pet);
  await syncPetWelfareSuggestions(db, pet, clock);
  const rows = await db.query(
    `SELECT * FROM welfare_suggestions WHERE pet_id = $1 AND status = 'pending'`,
    [pet.id],
  );
  return rows.rows
    .filter((row) => !isWelfareDedupeSuppressed(row, clock))
    .map(welfareSuggestionToMap);
}

export async function readStoredWelfare(db, pet, clock = new Date()) {
  const rows = await db.query(
    `SELECT * FROM welfare_suggestions WHERE pet_id = $1 AND status = 'pending'`,
    [pet.id],
  );
  return rows.rows
    .filter((row) => !isWelfareDedupeSuppressed(row, clock))
    .map(welfareSuggestionToMap);
}
/**
 * Withdraw or restore intelligence rows when pet lifecycle/species eligibility changes (HF-2).
 */

import { NOTIFICATION_KIND_SUGGESTION } from '../notificationKind.js';
import { buildS1DedupeKey } from '../suggestions/s1MissingRecurringCare.js';
import { buildS2DedupeKey } from '../suggestions/s2WeightTrend.js';
import {
  ELIGIBILITY_RULE,
  WITHDRAWN_INELIGIBLE_OUTCOME,
  WITHDRAWN_INELIGIBLE_STATUS,
  isPetEligibleForIntelligenceRule,
  isPetMemorialised,
} from './eligibility.js';
import { microchipWelfareDedupeKey } from '../../routes/careIntelligence/welfare/microchipWelfareEvaluator.js';
import { neuterWelfareDedupeKey } from '../../routes/careIntelligence/welfare/neuterWelfareEvaluator.js';
import { vaccinationWelfareDedupeKey } from '../../routes/careIntelligence/welfare/vaccinationWelfareEvaluator.js';

const WELFARE_RULE_DEDUPE = [
  [ELIGIBILITY_RULE.MICROCHIP_WELFARE, microchipWelfareDedupeKey],
  [ELIGIBILITY_RULE.NEUTER_WELFARE, neuterWelfareDedupeKey],
  [ELIGIBILITY_RULE.VACCINATION_WELFARE, vaccinationWelfareDedupeKey],
];

async function withdrawPendingRecommendations(db, petId) {
  await db.query(
    `UPDATE care_recommendations
     SET status = $1, responded_at = NOW(), updated_at = NOW()
     WHERE pet_id = $2 AND status = 'pending'`,
    [WITHDRAWN_INELIGIBLE_STATUS, petId],
  );
}

async function withdrawWelfarePendingIneligible(db, petId, dedupeKey) {
  await db.query(
    `UPDATE welfare_suggestions
     SET status = 'completed',
         primary_outcome = $1,
         responded_at = NOW(),
         updated_at = NOW()
     WHERE pet_id = $2 AND dedupe_key = $3 AND status = 'pending'`,
    [WITHDRAWN_INELIGIBLE_OUTCOME, petId, dedupeKey],
  );
}

async function removeActiveSafeguards(db, petId) {
  await db.query(
    `DELETE FROM care_safeguards WHERE pet_id = $1 AND status = 'active'`,
    [petId],
  );
}

export async function archiveActiveSuggestionNotificationsForPet(db, petId, { dedupeKeys = null } = {}) {
  if (dedupeKeys && dedupeKeys.length > 0) {
    await db.query(
      `UPDATE notifications
       SET archived_at = NOW(), suggestion_state = 'suppressed'
       WHERE pet_id = $1 AND kind = $2 AND archived_at IS NULL
         AND suggestion_state IN ('new', 'seen')
         AND suggestion_dedupe_key = ANY($3::text[])`,
      [petId, NOTIFICATION_KIND_SUGGESTION, dedupeKeys],
    );
    return;
  }
  await db.query(
    `UPDATE notifications
     SET archived_at = NOW(), suggestion_state = 'suppressed'
     WHERE pet_id = $1 AND kind = $2 AND archived_at IS NULL
       AND (suggestion_state IS NULL OR suggestion_state IN ('new', 'seen'))`,
    [petId, NOTIFICATION_KIND_SUGGESTION],
  );
}

function ineligibleWave1DedupeKeys(pet) {
  const keys = [];
  if (!isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.S1)) {
    keys.push(buildS1DedupeKey(pet.id));
  }
  if (!isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.S2)) {
    keys.push(buildS2DedupeKey(pet.id));
  }
  return keys;
}

/**
 * Idempotent eligibility reconciliation for one pet (any executor).
 *
 * @param {import('pg').Pool | import('pg').PoolClient} pool
 * @param {Record<string, unknown>} pet full pets row
 */
export async function reconcilePetIntelligenceEligibility(pool, pet) {
  if (!pet?.id) return;
  const petId = pet.id;
  const db = pool;
  const memorialised = isPetMemorialised(pet);

  if (memorialised || !isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.RHYTHM)) {
    await withdrawPendingRecommendations(db, petId);
  }

  for (const [rule, dedupeFn] of WELFARE_RULE_DEDUPE) {
    if (!isPetEligibleForIntelligenceRule(pet, rule)) {
      await withdrawWelfarePendingIneligible(db, petId, dedupeFn(petId));
    }
  }

  if (!isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.WEIGHT_SAFEGUARD)) {
    await removeActiveSafeguards(db, petId);
  }

  if (memorialised) {
    await archiveActiveSuggestionNotificationsForPet(db, petId);
    return;
  }

  const wave1Keys = ineligibleWave1DedupeKeys(pet);
  if (!isPetEligibleForIntelligenceRule(pet, ELIGIBILITY_RULE.RHYTHM)) {
    await archiveActiveSuggestionNotificationsForPet(db, petId);
  } else if (wave1Keys.length) {
    await archiveActiveSuggestionNotificationsForPet(db, petId, { dedupeKeys: wave1Keys });
  }
}

/**
 * Memorialised pets with stale pending rows (no profile visit required).
 */
export async function reconcileMemorialisedIntelligenceBacklog(pool, { limit = 200 } = {}) {
  const result = await pool.query(
    `SELECT DISTINCT p.*
     FROM pets p
     WHERE COALESCE(p.passed_away, false) = true
       AND (
         EXISTS (
           SELECT 1 FROM care_recommendations cr
           WHERE cr.pet_id = p.id AND cr.status = 'pending'
         )
         OR EXISTS (
           SELECT 1 FROM welfare_suggestions ws
           WHERE ws.pet_id = p.id AND ws.status = 'pending'
         )
         OR EXISTS (
           SELECT 1 FROM care_safeguards cs
           WHERE cs.pet_id = p.id AND cs.status = 'active'
         )
       )
     ORDER BY p.id ASC
     LIMIT $1`,
    [limit],
  );
  for (const pet of result.rows) {
    await reconcilePetIntelligenceEligibility(pool, pet);
  }
  return result.rows.length;
}

/**
 * Clear ineligible suggestion projections for pets visible in a user's inbox.
 */
export async function reconcileIneligibleIntelligenceForUserInbox(pool, userId) {
  const result = await pool.query(
    `SELECT DISTINCT ON (p.id) p.*
     FROM pets p
     WHERE p.id IN (
       SELECT n.pet_id FROM notifications n
       WHERE n.user_id = $1
         AND n.kind = $2
         AND n.archived_at IS NULL
         AND (n.suggestion_state IS NULL OR n.suggestion_state IN ('new', 'seen'))
         AND n.pet_id IS NOT NULL
       UNION
       SELECT cr.pet_id FROM care_recommendations cr
       WHERE cr.status IN ('pending', $3)
       UNION
       SELECT ws.pet_id FROM welfare_suggestions ws
       WHERE ws.status = 'pending'
     )
     ORDER BY p.id ASC`,
    [userId, NOTIFICATION_KIND_SUGGESTION, WITHDRAWN_INELIGIBLE_STATUS],
  );
  for (const pet of result.rows) {
    await reconcilePetIntelligenceEligibility(pool, pet);
  }
}
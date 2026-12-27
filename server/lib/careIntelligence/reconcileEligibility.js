/**
 * Withdraw or restore intelligence rows when pet lifecycle/species eligibility changes (HF-2).
 */

import { NOTIFICATION_KIND_SUGGESTION } from '../notificationKind.js';
import { userCanAccessPet } from '../petAccess.js';
import { buildS1DedupeKey } from '../suggestions/s1MissingRecurringCare.js';
import { buildS2DedupeKey } from '../suggestions/s2WeightTrend.js';
import {
  ELIGIBILITY_RULE,
  WITHDRAWN_INELIGIBLE_OUTCOME,
  WITHDRAWN_INELIGIBLE_STATUS,
  isPetEligibleForIntelligenceRule,
  isPetMemorialised,
} from './eligibility.js';
import { ALL_EVALUATION_FAMILIES } from './evaluationFamily.js';
import { withPetIntelligenceWriter } from './petIntelligenceLock.js';
import { recordWithdrawal } from './reconciliationMetrics.js';

const ALL_ELIGIBILITY_RULES = Object.values(ELIGIBILITY_RULE);

const INBOX_RECONCILE_LOCK_WAIT_MS = 2000;

function microchipWelfareDedupeKey(petId) {
  return `welfare:microchip:${petId}`;
}

function neuterWelfareDedupeKey(petId) {
  return `welfare:neuter:${petId}`;
}

function vaccinationWelfareDedupeKey(petId) {
  return `welfare:vaccination:${petId}`;
}

const WELFARE_RULE_DEDUPE = [
  [ELIGIBILITY_RULE.MICROCHIP_WELFARE, microchipWelfareDedupeKey],
  [ELIGIBILITY_RULE.NEUTER_WELFARE, neuterWelfareDedupeKey],
  [ELIGIBILITY_RULE.VACCINATION_WELFARE, vaccinationWelfareDedupeKey],
];

async function withdrawPendingRecommendations(db, petId) {
  const updated = await db.query(
    `UPDATE care_recommendations
     SET status = $1, responded_at = NOW(), updated_at = NOW()
     WHERE pet_id = $2 AND status = 'pending'`,
    [WITHDRAWN_INELIGIBLE_STATUS, petId],
  );
  if (updated.rowCount > 0) {
    recordWithdrawal({ family: 'rhythm' });
  }
}

async function withdrawWelfarePendingIneligible(db, petId, dedupeKey) {
  const updated = await db.query(
    `UPDATE welfare_suggestions
     SET status = 'completed',
         primary_outcome = $1,
         responded_at = NOW(),
         updated_at = NOW()
     WHERE pet_id = $2 AND dedupe_key = $3 AND status = 'pending'`,
    [WITHDRAWN_INELIGIBLE_OUTCOME, petId, dedupeKey],
  );
  if (updated.rowCount > 0) {
    recordWithdrawal({ family: 'welfare' });
  }
}

async function removeActiveSafeguards(db, petId) {
  const removed = await db.query(
    `DELETE FROM care_safeguards WHERE pet_id = $1 AND status = 'active'`,
    [petId],
  );
  if (removed.rowCount > 0) {
    recordWithdrawal({ family: 'safeguard' });
  }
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

/** True when reconciliation may change intelligence or inbox projection rows. */
export function petRequiresEligibilityReconciliation(pet) {
  if (!pet?.id) return false;
  if (isPetMemorialised(pet)) return true;
  return ALL_ELIGIBILITY_RULES.some((rule) => !isPetEligibleForIntelligenceRule(pet, rule));
}

/**
 * Eligibility reconciliation for one pet inside an active `ci:<pet>` writer transaction.
 *
 * @param {import('pg').PoolClient} db checked-out client (same transaction as advisory + pet lock)
 * @param {Record<string, unknown>} pet full pets row under lock
 */
export async function reconcilePetIntelligenceEligibilityLocked(db, pet) {
  if (!pet?.id) return;
  const petId = pet.id;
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
 * @param {import('pg').Pool | import('pg').PoolClient} pool
 * @param {Record<string, unknown>} pet
 */
export async function reconcilePetIntelligenceEligibility(pool, pet) {
  if (!pet?.id) return;
  await withPetIntelligenceWriter(pool, pet.id, async (db, locked) => {
    await reconcilePetIntelligenceEligibilityLocked(db, locked);
  }, { families: ALL_EVALUATION_FAMILIES });
}

async function withWriterOrTimeout(pool, petId, fn) {
  return withPetIntelligenceWriter(pool, petId, fn, {
    lockTimeoutMs: INBOX_RECONCILE_LOCK_WAIT_MS,
    families: ALL_EVALUATION_FAMILIES,
  });
}

async function reconcilePetById(pool, petId) {
  await withWriterOrTimeout(pool, petId, async (db, pet) => {
    if (!pet || !petRequiresEligibilityReconciliation(pet)) return;
    await reconcilePetIntelligenceEligibilityLocked(db, pet);
  });
}

/**
 * Memorialised pets with stale pending rows (no profile visit required).
 */
export async function reconcileMemorialisedIntelligenceBacklog(pool, { limit = 200 } = {}) {
  const result = await pool.query(
    `SELECT DISTINCT p.id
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
  for (const { id } of result.rows) {
    await reconcilePetById(pool, id);
  }
  return result.rows.length;
}

/**
 * Clear ineligible suggestion projections for pets visible in a user's inbox.
 * @returns {Promise<void>}
 * @throws when the per-pet writer lock cannot be acquired in time
 */
export async function reconcileIneligibleIntelligenceForUserInbox(pool, userId) {
  const result = await pool.query(
    `SELECT DISTINCT p.id
     FROM pets p
     INNER JOIN notifications n ON n.pet_id = p.id
     WHERE n.user_id = $1
       AND n.kind = $2
       AND n.archived_at IS NULL
       AND (n.suggestion_state IS NULL OR n.suggestion_state IN ('new', 'seen'))
     ORDER BY p.id ASC`,
    [userId, NOTIFICATION_KIND_SUGGESTION],
  );
  for (const { id } of result.rows) {
    if (!(await userCanAccessPet(pool, id, userId))) {
      continue;
    }
    await reconcilePetById(pool, id);
  }
}

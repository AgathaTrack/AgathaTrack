import { NOTIFICATION_KIND_SUGGESTION } from '../notificationKind.js';
import {
  isAgathaSuggestionsInAppEnabled,
  isSuggestionTypeEnabled,
  loadNotificationPreferences,
} from '../notificationPreferences.js';
import {
  isSuggestionDedupeSuppressedForUser,
  listSuggestionRecipientUserIds,
} from '../notifications/suggestionInbox.js';
import { evaluateS1MissingRecurringCare, buildS1DedupeKey } from './s1MissingRecurringCare.js';
import { evaluateS2WeightTrend } from './s2WeightTrend.js';
import { canCreateNewSuggestion } from './suggestionRateLimits.js';
import { mayWriteInboxProjections } from '../careIntelligence/projectionRolloutFlag.js';
import {
  completeSuggestionsForDedupeKeys,
  runSuggestionExpirySweep,
  upsertWave1Suggestion,
} from './suggestionUpsert.js';
import { MIN_SUGGESTION_CONFIDENCE, S1_CARE_FAMILY } from './suggestionConstants.js';
import { hasCurrentRecurringCare } from '../careIntelligence/careFamilyFacts.js';
import { buildIntelligenceContext } from '../careIntelligence/intelligenceContext.js';
import {
  reconcileMemorialisedIntelligenceBacklog,
  reconcilePetIntelligenceEligibilityLocked,
} from '../careIntelligence/reconcileEligibility.js';
import { runWithLockedPet } from '../careIntelligence/petIntelligenceLock.js';
import { ELIGIBILITY_RULE } from '../careIntelligence/eligibility.js';

async function loadEligiblePets(pool, {
  petId = null,
  limit = 200,
  afterId = null,
} = {}) {
  const params = [];
  let filter = 'WHERE COALESCE(p.passed_away, false) = false';
  if (petId) {
    filter += ' AND p.id = $1';
    params.push(petId);
  } else if (afterId) {
    filter += ' AND p.id > $1';
    params.push(afterId);
  }
  params.push(limit);
  const limitIdx = params.length;
  const result = await pool.query(
    `SELECT p.id, p.name, p.species, p.date_of_birth, p.passed_away, p.user_id
     FROM pets p
     ${filter}
     ORDER BY p.id ASC
     LIMIT $${limitIdx}`,
    params,
  );
  return result.rows;
}

/**
 * Run wave-1 suggestion generation (S1, S2) for one or all pets.
 */
export async function runSuggestionGeneration(pool, options = {}) {
  const now = options.now || new Date();
  await runSuggestionExpirySweep(pool, now);
  await reconcileMemorialisedIntelligenceBacklog(pool);

  const batchSize = options.limit ?? 200;
  const maxPets = options.maxPets ?? 50_000;
  const stats = { pets: 0, upserted: 0, skipped_rate: 0, completed: 0 };

  let afterId = options.afterId ?? null;
  let processed = 0;

  while (processed < maxPets) {
    const pets = await loadEligiblePets(pool, {
      petId: options.petId,
      limit: batchSize,
      afterId: options.petId ? null : afterId,
    });
    if (!pets.length) break;
    afterId = pets[pets.length - 1].id;
    processed += pets.length;
    stats.pets += pets.length;

    for (const pet of pets) {
      const { result: generationResult } = await runWithLockedPet(
        pool,
        pet.id,
        async (db, lockedPet) => {
          await reconcilePetIntelligenceEligibilityLocked(db, lockedPet);
          // Source reads run after ci:<pet> and the pet row lock, so a concurrent
          // care or weight write cannot be missed by this S1/S2 evaluation. One context
          // carries the facts for S1, S2 and completion, all judged at the job clock (R-035).
          const context = await buildIntelligenceContext(db, lockedPet.id, {
            rules: [ELIGIBILITY_RULE.S1, ELIGIBILITY_RULE.S2],
            clock: now,
            pet: lockedPet,
          });
          const evalPet = context.pet || lockedPet;
          const healthEntries = context.careRows;
          const weightEntries = context.weightRows;

          const toComplete = [];
          if (hasCurrentRecurringCare(healthEntries, S1_CARE_FAMILY)) {
            toComplete.push(buildS1DedupeKey(lockedPet.id));
          }
          if (toComplete.length) {
            await completeSuggestionsForDedupeKeys(db, toComplete);
          }

          const candidates = [];
          if (context.eligible[ELIGIBILITY_RULE.S1]) {
            const s1 = evaluateS1MissingRecurringCare(evalPet, healthEntries, now);
            if (s1 && s1.confidence >= MIN_SUGGESTION_CONFIDENCE) candidates.push(s1);
          }
          if (context.eligible[ELIGIBILITY_RULE.S2]) {
            const s2 = evaluateS2WeightTrend(evalPet, weightEntries, now);
            if (s2 && s2.confidence >= MIN_SUGGESTION_CONFIDENCE) candidates.push(s2);
          }

          let upserted = 0;
          let skippedRate = 0;
          if (candidates.length) {
            const recipientIds = await listSuggestionRecipientUserIds(db, lockedPet.id);
            for (const userId of recipientIds) {
              const prefs = await loadNotificationPreferences(db, userId);
              if (!isAgathaSuggestionsInAppEnabled(prefs)) continue;
              const muted = prefs.muted_pet_ids || [];
              if (muted.includes(String(lockedPet.id))) continue;

              for (const candidate of candidates) {
                if (!isSuggestionTypeEnabled(prefs, candidate.wireType)) continue;
                if (await isSuggestionDedupeSuppressedForUser(
                  db,
                  userId,
                  candidate.dedupeKey,
                  now,
                )) {
                  continue;
                }

                const existingActive = await db.query(
                  `SELECT id FROM notifications
                   WHERE user_id = $1 AND suggestion_dedupe_key = $2
                     AND kind = $3 AND archived_at IS NULL
                     AND suggestion_state IN ('new', 'seen')
                   LIMIT 1`,
                  [userId, candidate.dedupeKey, NOTIFICATION_KIND_SUGGESTION],
                );
                const isUpdate = existingActive.rows.length > 0;
                if (!isUpdate) {
                  const rate = await canCreateNewSuggestion(db, {
                    userId,
                    petId: lockedPet.id,
                  });
                  if (!rate.allowed) {
                    skippedRate += 1;
                    continue;
                  }
                }

                if (mayWriteInboxProjections()) {
                  const { created } = await upsertWave1Suggestion(db, {
                    userId,
                    petId: lockedPet.id,
                    petName: lockedPet.name,
                    wireType: candidate.wireType,
                    dedupeKey: candidate.dedupeKey,
                    title: candidate.title,
                    message: candidate.message,
                    confidence: candidate.confidence,
                    payload: candidate.payload,
                  });
                  if (created || isUpdate) upserted += 1;
                }
              }
            }
          }
          return { completed: toComplete.length, upserted, skippedRate };
        },
      );

      if (generationResult) {
        stats.completed += generationResult.completed;
        stats.upserted += generationResult.upserted;
        stats.skipped_rate += generationResult.skippedRate;
      }
    }
    if (options.petId) break;
  }

  return stats;
}

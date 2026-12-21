import { registerCareIntelligenceRoutes } from './recommendationsRouter.js';
import { registerReviewRelevanceRoutes } from './reviewRelevanceRouter.js';
import { registerSafeguardRoutes } from './safeguardsRouter.js';
import { registerWelfareSuggestionRoutes } from './welfareSuggestionsRouter.js';
import { reconcilePet } from '../../lib/careIntelligence/reconcilePet.js';
import { EVALUATION_FAMILIES } from '../../lib/careIntelligence/evaluationFamily.js';

export { registerCareIntelligenceRoutes };

/** AC-FB-01: reconcile welfare rows after profile PUT (pets route calls via index only). */
export async function reconcilePetWelfareAfterProfileUpdate(pool, pet) {
  if (!pet) return;
  await reconcilePet(pool, pet.id, {
    families: [EVALUATION_FAMILIES.WELFARE],
    clock: new Date(),
    actor: 'system',
    reason: 'profile_update',
  });
}

export function registerWelfareSuggestionRoutesForPets(router, pool) {
  registerWelfareSuggestionRoutes(router, pool);
}

export function registerCareIntelligenceReviewRoutes(router, pool) {
  registerReviewRelevanceRoutes(router, pool);
}

export function registerCareSafeguardRoutes(router, pool) {
  registerSafeguardRoutes(router, pool);
}

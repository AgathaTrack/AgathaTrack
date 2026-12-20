import { registerCareIntelligenceRoutes } from './recommendationsRouter.js';
import { registerReviewRelevanceRoutes } from './reviewRelevanceRouter.js';
import { registerSafeguardRoutes } from './safeguardsRouter.js';
import { registerWelfareSuggestionRoutes } from './welfareSuggestionsRouter.js';
import { syncPetWelfareSuggestions } from './welfare/syncPetWelfareSuggestions.js';
import { withPetIntelligenceWriter } from '../../lib/careIntelligence/petIntelligenceLock.js';

export { registerCareIntelligenceRoutes };

/** AC-FB-01: reconcile welfare rows after profile PUT (pets route calls via index only). */
export async function reconcilePetWelfareAfterProfileUpdate(pool, pet) {
  if (!pet) return;
  // 01C: the welfare sync writes through the shared writer (ci:<pet> then the pet row), reading
  // the pet again under the lock. A pet that no longer exists is a no-op.
  await withPetIntelligenceWriter(pool, pet.id, (db, locked) => syncPetWelfareSuggestions(db, locked));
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

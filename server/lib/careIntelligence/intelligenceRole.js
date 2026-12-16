/**
 * Resolve a user's intelligence role for one pet from CURRENT access (01D, R-034/R-039).
 * Source of truth: the existing access checks in lib/petAccess.js and its grant helpers.
 * Fail closed: anything not mapped below resolves to NONE, which the matrix denies.
 *
 * Precedence: the strongest shared-decision role wins (owner, co-parent, household full),
 * then the view-only roles. Every mapping uses the same current-access check that
 * userCanAccessPet applies (household tier, active absence guest grant, org membership role).
 */

import {
  getPetAccessRole,
  userCanAccessPet,
  userOwnsPet,
  userIsOrgPetViewer,
  CARER_ROLE,
  CO_PARENT_ROLE,
  FOSTER_PET_ACCESS_ROLE,
} from '../petAccess.js';
import { getHouseholdGrantForUser } from '../households/petAccessGrants.js';
import { HOUSEHOLD_TIER_FULL, HOUSEHOLD_TIER_LOG } from '../households/constants.js';
import { userHasActiveAbsenceGuestAccess } from '../people/absenceGuestGrants.js';
import { INTELLIGENCE_ROLE } from './intelligenceAuthority.js';

/**
 * @param {{ query: Function }} db pool or checked-out client
 * @returns {Promise<string>} an INTELLIGENCE_ROLE value
 */
export async function resolveIntelligenceRole(db, petId, userId) {
  if (!petId || !userId) return INTELLIGENCE_ROLE.NONE;
  // Current HEALTH_VIEW access is required before any role applies.
  if (!(await userCanAccessPet(db, petId, userId))) return INTELLIGENCE_ROLE.NONE;
  if (await userOwnsPet(db, petId, userId)) return INTELLIGENCE_ROLE.OWNER;

  const grantRole = await getPetAccessRole(db, petId, userId);
  if (grantRole === CO_PARENT_ROLE) return INTELLIGENCE_ROLE.CO_PARENT;

  const householdTier = await getHouseholdGrantForUser(db, petId, userId);
  if (householdTier === HOUSEHOLD_TIER_FULL) return INTELLIGENCE_ROLE.HOUSEHOLD_FULL;

  if (grantRole === FOSTER_PET_ACCESS_ROLE) return INTELLIGENCE_ROLE.FOSTER;
  if (grantRole === CARER_ROLE) return INTELLIGENCE_ROLE.CARER;
  if (householdTier === HOUSEHOLD_TIER_LOG) return INTELLIGENCE_ROLE.HOUSEHOLD_LOG_CARE;

  if (await userHasActiveAbsenceGuestAccess(db, petId, userId)) return INTELLIGENCE_ROLE.ABSENCE_GUEST;
  if (await userIsOrgPetViewer(db, petId, userId)) return INTELLIGENCE_ROLE.ORG_VIEWER;

  // Unknown or revoked access stays denied.
  return INTELLIGENCE_ROLE.NONE;
}

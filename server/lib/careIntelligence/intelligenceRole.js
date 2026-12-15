/**
 * Resolve a user's intelligence role for one pet from CURRENT access (01D, R-034/R-039).
 * Source of truth: the existing access checks in lib/petAccess.js. Fail closed:
 * anything not mapped below resolves to NONE, which the matrix denies.
 *
 * Deny-by-default (not mapped yet, pending a spec rule):
 *   household_full, household_log_care, absence_guest, org_viewer.
 * They resolve to NONE until their rules are specified and tested.
 */

import {
  getPetAccessRole,
  userCanAccessPet,
  userOwnsPet,
  CARER_ROLE,
  CO_PARENT_ROLE,
  FOSTER_PET_ACCESS_ROLE,
} from '../petAccess.js';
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
  if (grantRole === FOSTER_PET_ACCESS_ROLE) return INTELLIGENCE_ROLE.FOSTER;
  if (grantRole === CARER_ROLE) return INTELLIGENCE_ROLE.CARER;
  // Anything else (household, absence guest, org viewer, unknown) stays denied.
  return INTELLIGENCE_ROLE.NONE;
}

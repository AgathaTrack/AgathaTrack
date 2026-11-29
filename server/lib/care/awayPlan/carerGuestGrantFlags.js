/**
 * AP-18 / R-018: read-only UI hint per viewer-visible carer row.
 * POST …/carer-invites stays authoritative (403 when the viewer cannot grant).
 */

import { usersCanGrantAbsenceGuestForPets } from '../../people/absenceGuestGrants.js';

/**
 * @param {import('pg').Pool} pool
 * @param {object[]} petCarers mapped `pet_carers[]` rows (already viewer-filtered)
 * @param {string} viewerUserId
 * @returns {Promise<object[]>} rows with `can_grant_guest_access` boolean
 */
export async function withCanGrantGuestAccess(pool, petCarers, viewerUserId) {
  const rows = petCarers || [];
  if (rows.length === 0) return [];
  const petIds = [...new Set(rows.map((row) => row.pet_id).filter(Boolean))];
  const grants = await usersCanGrantAbsenceGuestForPets(pool, petIds, viewerUserId);
  return rows.map((row) => ({
    ...row,
    can_grant_guest_access: grants.get(row.pet_id) === true,
  }));
}

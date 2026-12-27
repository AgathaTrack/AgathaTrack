/**
 * Pet access control: Pet Parent (owner), co-parent, carer, and foster roles.
 */
import { orgPetViewerRolesSql } from './orgRoles.js';
import {
  getHouseholdGrantForUser,
  householdAccessiblePetSql,
} from './households/petAccessGrants.js';
import { absenceGuestAccessiblePetSql, userHasActiveAbsenceGuestAccess } from './people/absenceGuestGrants.js';

export const CARER_ROLE = 'carer';
export const CO_PARENT_ROLE = 'co_parent';
/** Roles granted via shared pet access (Away Planning shared_user candidates). */
export const PET_ACCESS_ROLES = [CARER_ROLE, CO_PARENT_ROLE];
export const FOSTER_PET_ACCESS_ROLE = 'foster';

const PET_ACCESS_ROLES_SQL = PET_ACCESS_ROLES.map((r) => `'${r}'`).join(', ');
/** Match `PLACEMENT_STATUS_IN_PROGRESS` without importing fosterPlacements (breaks cycles). */
const FOSTER_PLACEMENT_ACTIVE_STATUS = ['in', 'progress'].join('_');

/** @deprecated Use PET_ACCESS_ROLES */
export const COLLABORATOR_ROLES = PET_ACCESS_ROLES;

export function petAccessRolesSql() {
  return PET_ACCESS_ROLES_SQL;
}

/** Foster grant counts only while a placement is active (suggestion inbox / expired grants). */
export function activeFosterPetAccessSql(alias, userIdParam) {
  return `EXISTS (
    SELECT 1 FROM pet_access pa
    INNER JOIN foster_placements fp
      ON fp.pet_id = pa.pet_id AND fp.foster_user_id = pa.user_id
    WHERE pa.pet_id = ${alias}.id
      AND pa.user_id = ${userIdParam}
      AND pa.role = '${FOSTER_PET_ACCESS_ROLE}'
      AND fp.status = '${FOSTER_PLACEMENT_ACTIVE_STATUS}'
      AND COALESCE(pa.hidden, false) = false
  )`;
}

/**
 * Like `accessiblePetSql`, but foster rows require an in-progress placement (HF-1 read/actions).
 */
export function accessiblePetForSuggestionInboxSql(alias, userIdParam) {
  return `(
    ${alias}.user_id = ${userIdParam}
    OR EXISTS (
      SELECT 1 FROM pet_access pa
      WHERE pa.pet_id = ${alias}.id
        AND pa.user_id = ${userIdParam}
        AND pa.role IN (${PET_ACCESS_ROLES_SQL})
        AND COALESCE(pa.hidden, false) = false
    )
    OR ${activeFosterPetAccessSql(alias, userIdParam)}
    OR ${householdAccessiblePetSql(alias, userIdParam)}
    OR ${absenceGuestAccessiblePetSql(alias, userIdParam)}
    OR (
      ${alias}.organization_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM organization_users ou
        WHERE ou.organization_id = ${alias}.organization_id
          AND ou.user_id = ${userIdParam}
          AND ou.role IN (${orgPetViewerRolesSql()})
      )
    )
  )`;
}

/** SQL predicate: `alias` is a pet row the caller may read or manage. */
export function accessiblePetSql(alias, userIdParam) {
  return `(
    ${alias}.user_id = ${userIdParam}
    OR EXISTS (
      SELECT 1 FROM pet_access pa
      WHERE pa.pet_id = ${alias}.id
        AND pa.user_id = ${userIdParam}
        AND pa.role IN (${PET_ACCESS_ROLES_SQL})
        AND COALESCE(pa.hidden, false) = false
    )
    OR EXISTS (
      SELECT 1 FROM pet_access pa
      WHERE pa.pet_id = ${alias}.id
        AND pa.user_id = ${userIdParam}
        AND pa.role = '${FOSTER_PET_ACCESS_ROLE}'
        AND COALESCE(pa.hidden, false) = false
    )
    OR ${householdAccessiblePetSql(alias, userIdParam)}
    OR ${absenceGuestAccessiblePetSql(alias, userIdParam)}
    OR (
      ${alias}.organization_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM organization_users ou
        WHERE ou.organization_id = ${alias}.organization_id
          AND ou.user_id = ${userIdParam}
          AND ou.role IN (${orgPetViewerRolesSql()})
      )
    )
  )`;
}

export async function userOwnsPet(pool, petId, userId) {
  if (!petId || !userId) return false;
  const result = await pool.query(
    'SELECT 1 FROM pets WHERE id = $1 AND user_id = $2 LIMIT 1',
    [petId, userId]
  );
  return result.rows.length > 0;
}

export async function getPetAccessRole(pool, petId, userId) {
  if (!petId || !userId) return null;
  const result = await pool.query(
    `SELECT role FROM pet_access
     WHERE pet_id = $1 AND user_id = $2
       AND COALESCE(hidden, false) = false
     LIMIT 1`,
    [petId, userId]
  );
  const role = result.rows[0]?.role;
  if (!role) return null;
  if (PET_ACCESS_ROLES.includes(role) || role === FOSTER_PET_ACCESS_ROLE) {
    return role;
  }
  return null;
}

export async function userIsOwnerOrCoParent(pool, petId, userId) {
  if (!petId || !userId) return false;
  if (await userOwnsPet(pool, petId, userId)) return true;
  const result = await pool.query(
    `SELECT 1 FROM pet_access
     WHERE pet_id = $1 AND user_id = $2
       AND role = $3
       AND COALESCE(hidden, false) = false
     LIMIT 1`,
    [petId, userId, CO_PARENT_ROLE]
  );
  return result.rows.length > 0;
}

export async function userCanAccessPet(pool, petId, userId) {
  if (!petId || !userId) return false;
  if (await userOwnsPet(pool, petId, userId)) return true;
  const shared = await pool.query(
    `SELECT 1 FROM pet_access
     WHERE pet_id = $1 AND user_id = $2
       AND role IN (${PET_ACCESS_ROLES_SQL})
       AND COALESCE(hidden, false) = false
     LIMIT 1`,
    [petId, userId]
  );
  if (shared.rows.length > 0) return true;
  const foster = await pool.query(
    `SELECT 1 FROM pet_access
     WHERE pet_id = $1 AND user_id = $2
       AND role = $3
       AND COALESCE(hidden, false) = false
     LIMIT 1`,
    [petId, userId, FOSTER_PET_ACCESS_ROLE]
  );
  if (foster.rows.length > 0) return true;
  const householdGrant = await getHouseholdGrantForUser(pool, petId, userId);
  if (householdGrant) return true;
  if (await userHasActiveAbsenceGuestAccess(pool, petId, userId)) return true;
  return userIsOrgPetViewer(pool, petId, userId);
}

/** Organisation member whose role may view the pet's organisation (pet tagged to that org). */
export async function userIsOrgPetViewer(pool, petId, userId) {
  if (!petId || !userId) return false;
  const orgMember = await pool.query(
    `SELECT 1 FROM pets p
     JOIN organization_users ou ON ou.organization_id = p.organization_id
     WHERE p.id = $1 AND ou.user_id = $2
       AND ou.role IN (${orgPetViewerRolesSql()})
     LIMIT 1`,
    [petId, userId]
  );
  return orgMember.rows.length > 0;
}

/** Active carer/co-parent or foster pet_access — not org-viewer-only. */
export async function userHasSharedAccess(pool, petId, userId) {
  if (!petId || !userId) return false;
  const shared = await pool.query(
    `SELECT 1 FROM pet_access
     WHERE pet_id = $1 AND user_id = $2
       AND role IN (${PET_ACCESS_ROLES_SQL})
       AND COALESCE(hidden, false) = false
     LIMIT 1`,
    [petId, userId]
  );
  if (shared.rows.length > 0) return true;
  const foster = await pool.query(
    `SELECT 1 FROM pet_access
     WHERE pet_id = $1 AND user_id = $2
       AND role = $3
       AND COALESCE(hidden, false) = false
     LIMIT 1`,
    [petId, userId, FOSTER_PET_ACCESS_ROLE]
  );
  return foster.rows.length > 0;
}

/** @deprecated Use userHasSharedAccess */
export const userHasCollaboratorAccess = userHasSharedAccess;

/** Owner, co-parent, carer, or foster — care events, health, weight, away planning. */
export async function userCanManageCare(pool, petId, userId) {
  if (!petId || !userId) return false;
  if (await userOwnsPet(pool, petId, userId)) return true;
  if (await userHasSharedAccess(pool, petId, userId)) return true;
  const householdGrant = await getHouseholdGrantForUser(pool, petId, userId);
  if (householdGrant === 'full_access' || householdGrant === 'can_log_care') return true;
  return userHasActiveAbsenceGuestAccess(pool, petId, userId);
}

/** Owner, co-parent, or household Full access — profile, vet, sharing admin (not share). */
export async function userCanManageProfile(pool, petId, userId) {
  if (await userIsOwnerOrCoParent(pool, petId, userId)) return true;
  const householdGrant = await getHouseholdGrantForUser(pool, petId, userId);
  return householdGrant === 'full_access';
}

/**
 * Care Item management: create, edit, move, plan, pause, resume, read item Notes.
 * Owner, co-parent and household Full access. Every other grant (care-only share,
 * household Can log care, absence guest, foster) can only log care
 * (PEOPLE-CARE-TEAM-R-053).
 */
export async function userCanManageCareItems(pool, petId, userId) {
  return userCanManageProfile(pool, petId, userId);
}

/**
 * Batch form of `userCanManageCareItems` for list reads.
 *
 * @param {import('pg').Pool|import('pg').PoolClient} pool
 * @param {string[]} petIds
 * @param {string|null} userId
 * @returns {Promise<{ manageable: Set<string>, owned: Set<string> }>}
 */
export async function careItemManagementByPet(pool, petIds, userId) {
  const ids = [...new Set((petIds || []).filter(Boolean))];
  if (!userId || ids.length === 0) return { manageable: new Set(), owned: new Set() };
  const result = await pool.query(
    `SELECT p.id, (p.user_id = $2) AS is_owner
     FROM pets p
     WHERE p.id = ANY($1::uuid[]) AND (
       p.user_id = $2
       OR EXISTS (
         SELECT 1 FROM pet_access pa
         WHERE pa.pet_id = p.id AND pa.user_id = $2 AND pa.role = '${CO_PARENT_ROLE}'
           AND COALESCE(pa.hidden, false) = false
       )
       OR EXISTS (
         SELECT 1 FROM household_pets hp
         INNER JOIN household_members hm ON hm.household_id = hp.household_id
         WHERE hp.pet_id = p.id AND hm.user_id = $2 AND hm.access_tier = 'full_access'
       )
     )`,
    [ids, userId],
  );
  return {
    manageable: new Set(result.rows.map((r) => r.id)),
    owned: new Set(result.rows.filter((r) => r.is_owner).map((r) => r.id)),
  };
}

/** @deprecated Use userCanManageCare */
export const userCanManagePet = userCanManageCare;

/** Owner, co-parent, or active foster during placement — may create share links. */
export async function userCanSharePet(pool, petId, userId) {
  if (!petId || !userId) return false;
  if (await userIsOwnerOrCoParent(pool, petId, userId)) return true;
  const foster = await pool.query(
    `SELECT 1 FROM pet_access pa
     INNER JOIN foster_placements fp
       ON fp.pet_id = pa.pet_id AND fp.foster_user_id = pa.user_id
     WHERE pa.pet_id = $1 AND pa.user_id = $2
       AND pa.role = $3
       AND fp.status = '${FOSTER_PLACEMENT_ACTIVE_STATUS}'
       AND COALESCE(pa.hidden, false) = false
     LIMIT 1`,
    [petId, userId, FOSTER_PET_ACCESS_ROLE]
  );
  return foster.rows.length > 0;
}

export async function userCanManageWeightEntry(pool, entryId, userId) {
  const result = await pool.query(
    'SELECT pet_id FROM weight_entries WHERE id = $1 LIMIT 1',
    [entryId]
  );
  const petId = result.rows[0]?.pet_id;
  if (!petId) return false;
  return userCanManageCare(pool, petId, userId);
}

export async function userCanManageHealthEntry(pool, entryId, userId) {
  const result = await pool.query(
    'SELECT pet_id FROM care_items WHERE id = $1 LIMIT 1',
    [entryId]
  );
  const petId = result.rows[0]?.pet_id;
  if (!petId) return false;
  return userCanManageCare(pool, petId, userId);
}

/** Pet parent (owner) only — close care is irreversible (CARE-STATUS-R-015). */
export async function userCanCloseHealthEntry(pool, entryId, userId) {
  const result = await pool.query(
    'SELECT pet_id FROM care_items WHERE id = $1 LIMIT 1',
    [entryId],
  );
  const petId = result.rows[0]?.pet_id;
  if (!petId) return false;
  return userOwnsPet(pool, petId, userId);
}

export async function userCanManageHealthIssue(pool, issueId, userId) {
  const result = await pool.query(
    'SELECT pet_id FROM health_issues WHERE id = $1 LIMIT 1',
    [issueId]
  );
  const petId = result.rows[0]?.pet_id;
  if (!petId) return false;
  return userCanManageCare(pool, petId, userId);
}

/** All user IDs that should receive pet-scoped notifications (owner + shared access). */
export async function petNotificationRecipientIds(pool, petId) {
  const result = await pool.query(
    `SELECT p.user_id FROM pets p WHERE p.id = $1
     UNION
     SELECT pa.user_id FROM pet_access pa
     WHERE pa.pet_id = $1
       AND pa.role IN (${PET_ACCESS_ROLES_SQL}, '${FOSTER_PET_ACCESS_ROLE}')
       AND COALESCE(pa.hidden, false) = false
     UNION
     SELECT hm.user_id FROM household_pets hp
     INNER JOIN household_members hm ON hm.household_id = hp.household_id
     WHERE hp.pet_id = $1 AND hm.access_tier = 'full_access'`,
    [petId]
  );
  return result.rows.map((r) => r.user_id);
}

/**
 * How household membership and temporary-carer grants show on pet reads
 * (PEOPLE-CARE-TEAM-R-054, R-055).
 */

import { absenceGuestAccessiblePetSql } from '../people/absenceGuestGrants.js';
import { HOUSEHOLD_TIER_FULL } from '../households/constants.js';
import { CO_PARENT_ROLE } from '../petAccess.js';
import { orgPetViewerRolesSql } from '../orgRoles.js';

/**
 * Adds `household_access_tier` and `temporary_care_until`, marks pets reached
 * only through these grants as shared, and trims the profile for people who
 * see it within the care handover scope (D7).
 *
 * @param {import('pg').Pool|import('pg').PoolClient} pool
 * @param {object[]} pets pet maps from `petRowToMap`
 * @param {string} userId
 */
export async function withPeopleAccess(pool, pets, userId) {
  if (pets.length === 0) return pets;
  const result = await pool.query(
    `SELECT p.id,
            p.user_id = $2 AS is_owner,
            (SELECT hm.access_tier
             FROM household_pets hp
             INNER JOIN household_members hm ON hm.household_id = hp.household_id
             WHERE hp.pet_id = p.id AND hm.user_id = $2
             LIMIT 1) AS household_access_tier,
            (SELECT to_char(MAX(a.ends_on), 'YYYY-MM-DD')
             FROM planned_absence_guest_grants g
             INNER JOIN planned_absences a ON a.id = g.planned_absence_id
             WHERE g.grantee_user_id = $2 AND g.pet_id = p.id
               AND g.status = 'active' AND a.status = 'active'
               AND (CURRENT_TIMESTAMP AT TIME ZONE COALESCE(a.timezone, 'UTC'))::date
                   BETWEEN a.starts_on AND a.ends_on) AS temporary_care_until,
            EXISTS (
              SELECT 1 FROM pet_access pa
              WHERE pa.pet_id = p.id AND pa.user_id = $2
                AND COALESCE(pa.hidden, false) = false
            ) AS has_direct_grant,
            EXISTS (
              SELECT 1 FROM pet_access pa
              WHERE pa.pet_id = p.id AND pa.user_id = $2 AND pa.role = $3
                AND COALESCE(pa.hidden, false) = false
            ) AS is_co_parent,
            EXISTS (
              SELECT 1 FROM organization_users ou
              WHERE ou.organization_id = p.organization_id AND ou.user_id = $2
                AND ou.role IN (${orgPetViewerRolesSql()})
            ) AS is_org_viewer
     FROM pets p
     WHERE p.id = ANY($1::uuid[])`,
    [pets.map((pet) => pet.id), userId, CO_PARENT_ROLE],
  );
  const grants = new Map(result.rows.map((row) => [row.id, row]));
  // The grants are read after the pets: access that ended in between drops the pet.
  return pets
    .filter((pet) => !hasLostAccess(grants.get(pet.id)))
    .map((pet) => applyGrants(pet, grants.get(pet.id)));
}

function hasLostAccess(grant) {
  if (!grant) return false;
  return !grant.is_owner && !grant.household_access_tier && !grant.temporary_care_until
    && !grant.has_direct_grant && !grant.is_org_viewer;
}

function applyGrants(pet, grant) {
  const base = { ...pet, household_access_tier: null, temporary_care_until: null };
  if (!grant || grant.is_owner) return base;
  const tier = grant.household_access_tier ?? null;
  base.household_access_tier = tier;
  // A lasting grant outranks the temporary one, so only a pet reached through
  // the absence alone is shown as temporary care.
  if (!tier && !grant.has_direct_grant && !grant.is_org_viewer) {
    base.temporary_care_until = grant.temporary_care_until ?? null;
  }
  if (grant.has_direct_grant || grant.is_org_viewer) return base;
  base.is_shared = true;
  base.organization_id = null;
  base.organization_name = null;
  return tier === HOUSEHOLD_TIER_FULL ? base : toHandoverProfile(base);
}

function toHandoverProfile(pet) {
  return {
    ...pet,
    insurance: '',
    bio: '',
    weight: null,
    weight_reference_value: null,
    weight_reference_authority: null,
    weight_management_context: 'none',
  };
}

/** SQL: pets the user reaches only through a household or as a temporary carer. */
export function peopleOnlyPetSql(alias, userIdParam) {
  return `(
    ${alias}.user_id <> ${userIdParam}
    AND (
      EXISTS (
        SELECT 1 FROM household_pets hp
        INNER JOIN household_members hm ON hm.household_id = hp.household_id
        WHERE hp.pet_id = ${alias}.id AND hm.user_id = ${userIdParam}
      )
      OR ${absenceGuestAccessiblePetSql(alias, userIdParam)}
    )
    AND NOT EXISTS (
      SELECT 1 FROM pet_access pa
      WHERE pa.pet_id = ${alias}.id AND pa.user_id = ${userIdParam}
        AND COALESCE(pa.hidden, false) = false
    )
    AND NOT EXISTS (
      SELECT 1 FROM organization_users ou
      WHERE ou.organization_id = ${alias}.organization_id
        AND ou.user_id = ${userIdParam}
        AND ou.role IN (${orgPetViewerRolesSql()})
    )
  )`;
}

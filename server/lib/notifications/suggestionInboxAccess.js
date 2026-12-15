/**
 * HF-1: pet access and recipient authority for suggestion inbox rows.
 */
import { NOTIFICATION_KIND_SUGGESTION } from '../notificationKind.js';
import {
  accessiblePetForSuggestionInboxSql,
  CO_PARENT_ROLE,
  userCanAccessPet,
} from '../petAccess.js';

/** Active unarchived suggestion rows for one user and pet. */
const ACTIVE_SUGGESTION_USER_PET_WHERE = `user_id = $1
  AND pet_id = $2
  AND kind = $3
  AND archived_at IS NULL
  AND (suggestion_state IS NULL OR suggestion_state IN ('new', 'seen'))`;

/**
 * SQL: caller may read suggestion rows tied to `notifications.pet_id` (HEALTH_VIEW parity).
 * @param {string} userIdParam e.g. `$1`
 */
export function accessibleSuggestionPetSql(userIdParam) {
  return `(
    pet_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM pets p
      WHERE p.id = notifications.pet_id
        AND ${accessiblePetForSuggestionInboxSql('p', userIdParam)}
    )
  )`;
}

/**
 * General inbox list/count: non-suggestion rows unchanged; suggestions require current access.
 * @param {string} userIdParam
 */
export function generalInboxIncludesSuggestionSql(userIdParam) {
  return `(
    kind != '${NOTIFICATION_KIND_SUGGESTION}'
    OR ${accessibleSuggestionPetSql(userIdParam)}
  )`;
}

/**
 * Suggestion list / for-you mark-all-read / active cap.
 * @param {string} userIdParam
 */
export function accessibleActiveSuggestionSql(userIdParam) {
  return accessibleSuggestionPetSql(userIdParam);
}

/**
 * Owner, co-parent, or household full-access (FR-SG-4 recipients). Not carers/fosters/guests.
 * @param {string} petIdParam
 * @param {string} userIdParam
 */
export function suggestionRecipientSql(petIdParam, userIdParam) {
  return `(
    EXISTS (
      SELECT 1 FROM pets p
      WHERE p.id = ${petIdParam} AND p.user_id = ${userIdParam}
    )
    OR EXISTS (
      SELECT 1 FROM pet_access pa
      WHERE pa.pet_id = ${petIdParam}
        AND pa.user_id = ${userIdParam}
        AND pa.role = '${CO_PARENT_ROLE}'
        AND COALESCE(pa.hidden, false) = false
    )
    OR EXISTS (
      SELECT 1 FROM household_pets hp
      INNER JOIN household_members hm ON hm.household_id = hp.household_id
      WHERE hp.pet_id = ${petIdParam}
        AND hm.user_id = ${userIdParam}
        AND hm.access_tier = 'full_access'
    )
  )`;
}

/**
 * @param {import('pg').Pool | import('pg').PoolClient} db
 */
export async function userIsSuggestionRecipient(db, userId, petId) {
  if (!userId || !petId) return false;
  const result = await db.query(
    `SELECT EXISTS (
       SELECT 1 WHERE ${suggestionRecipientSql('$2', '$1')}
     ) AS ok`,
    [userId, petId],
  );
  return result.rows[0]?.ok === true;
}

/**
 * Archive active suggestion inbox rows when the user no longer has pet access.
 * Idempotent; call after any grant mutation (recomputes access).
 *
 * @param {import('pg').Pool | import('pg').PoolClient} db
 */
export async function archiveActiveSuggestionsIfUserLostPetAccess(db, userId, petId) {
  if (!userId || !petId) return;
  if (await userCanAccessPet(db, petId, userId)) return;
  await db.query(
    `UPDATE notifications
     SET archived_at = NOW(), suggestion_state = 'suppressed'
     WHERE ${ACTIVE_SUGGESTION_USER_PET_WHERE}`,
    [userId, petId, NOTIFICATION_KIND_SUGGESTION],
  );
}

/**
 * After a pet leaves a household, re-check each remaining member.
 *
 * @param {import('pg').PoolClient} client
 */
export async function reconcileSuggestionsAfterHouseholdPetRemoved(client, householdId, petId) {
  const members = await client.query(
    'SELECT user_id FROM household_members WHERE household_id = $1',
    [householdId],
  );
  for (const row of members.rows) {
    await archiveActiveSuggestionsIfUserLostPetAccess(client, row.user_id, petId);
  }
}

/**
 * @param {import('pg').PoolClient} client
 */
export async function reconcileSuggestionsAfterHouseholdMemberRemoved(client, householdId, userId) {
  const pets = await client.query(
    'SELECT pet_id FROM household_pets WHERE household_id = $1',
    [householdId],
  );
  for (const row of pets.rows) {
    await archiveActiveSuggestionsIfUserLostPetAccess(client, userId, row.pet_id);
  }
}
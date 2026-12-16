/**
 * Role × action authority for intelligence (01D, R-034, D-024, D-028).
 * Pure matrix: the caller resolves the user's role for a pet (from current
 * access) and asks what that role may do. Mirrors the canonical matrix in
 * docs/domains/pet_care/features/care-intelligence.md. Unknown role or action
 * is denied.
 */

export const INTELLIGENCE_ROLE = Object.freeze({
  OWNER: 'owner',
  CO_PARENT: 'co_parent',
  HOUSEHOLD_FULL: 'household_full',
  FOSTER: 'foster',
  HOUSEHOLD_LOG_CARE: 'household_log_care',
  CARER: 'carer',
  ABSENCE_GUEST: 'absence_guest',
  ORG_VIEWER: 'org_viewer',
  NONE: 'none',
});

export const INTELLIGENCE_ACTION = Object.freeze({
  SEES: 'sees',
  RECEIVES_INBOX: 'receives_inbox',
  PERSONAL_FEEDBACK: 'personal_feedback',
  ACCEPT: 'accept',
  NOT_RELEVANT_PET: 'not_relevant_pet',
  DISMISS_SAFEGUARD: 'dismiss_safeguard',
  COMPLETE_WELFARE: 'complete_welfare',
});

const SHARED_DECISION_ROLES = new Set([
  INTELLIGENCE_ROLE.OWNER,
  INTELLIGENCE_ROLE.CO_PARENT,
  INTELLIGENCE_ROLE.HOUSEHOLD_FULL,
]);

const SEES_ROLES = new Set([
  INTELLIGENCE_ROLE.OWNER,
  INTELLIGENCE_ROLE.CO_PARENT,
  INTELLIGENCE_ROLE.HOUSEHOLD_FULL,
  INTELLIGENCE_ROLE.FOSTER,
  INTELLIGENCE_ROLE.HOUSEHOLD_LOG_CARE,
  INTELLIGENCE_ROLE.CARER,
  INTELLIGENCE_ROLE.ABSENCE_GUEST,
  INTELLIGENCE_ROLE.ORG_VIEWER,
]);

const ALLOWED = Object.freeze({
  [INTELLIGENCE_ACTION.SEES]: SEES_ROLES,
  [INTELLIGENCE_ACTION.PERSONAL_FEEDBACK]: SEES_ROLES,
  [INTELLIGENCE_ACTION.RECEIVES_INBOX]: SHARED_DECISION_ROLES,
  [INTELLIGENCE_ACTION.ACCEPT]: SHARED_DECISION_ROLES,
  [INTELLIGENCE_ACTION.NOT_RELEVANT_PET]: SHARED_DECISION_ROLES,
  [INTELLIGENCE_ACTION.DISMISS_SAFEGUARD]: SHARED_DECISION_ROLES,
  [INTELLIGENCE_ACTION.COMPLETE_WELFARE]: SHARED_DECISION_ROLES,
});

/**
 * @returns {boolean} true only when the role's matrix row allows the action
 */
export function authorizeIntelligence(role, action) {
  if (!Object.hasOwn(ALLOWED, action)) return false;
  return ALLOWED[action].has(role);
}

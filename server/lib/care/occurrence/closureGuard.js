/**
 * Changes that would close care at once (CARE-SCHEDULE-MANAGEMENT-R-014, D-CSM-037).
 *
 * Closing is permanent, so an edit, date move, postpone or resume that leaves
 * nothing to do needs the record owner and a confirmation of that exact
 * change. The check runs after the change is applied and before it commits:
 * whatever rule closed the care, the refusal rolls everything back.
 *
 * Recording care may still finish it: that is what the last date is for.
 */

import { userOwnsPet } from '../../petAccess.js';
import { isItemClosed } from '../item/itemStatus.js';
import { digest } from '../item/version.js';
import { CareCommandError } from './careCommandError.js';
import { LOGGING_EVENT_TYPES } from './commandAccess.js';

/**
 * What a request proposes, without the confirmation or the preconditions, so a
 * preview and the save it leads to propose the same thing.
 *
 * @param {import('express').Request|null} req
 * @returns {{ proposal: unknown, confirmation: string|null }}
 */
export function closureRequest(req) {
  const { closure_confirmation: confirmation = null, ...body } = req?.body || {};
  for (const precondition of ['version', 'preview_token']) delete body[precondition];
  const route = [req?.method ?? null, String(req?.originalUrl ?? '').split('?')[0]];
  return { proposal: [route, body], confirmation };
}

/**
 * What a preview says about closing: nothing is refused, because nothing is saved.
 *
 * @returns {Promise<{ closesCare: boolean, canClose: boolean, confirmation: string|null }>}
 */
export async function closureImpact({ db, before, after, userId, version, request }) {
  if (isItemClosed(before) || !isItemClosed(after)) {
    return { closesCare: false, canClose: false, confirmation: null };
  }
  const canClose = Boolean(userId) && await userOwnsPet(db, before.pet_id, userId);
  return {
    closesCare: true,
    canClose,
    confirmation: canClose ? closureConfirmation(version, request) : null,
  };
}

function closureConfirmation(version, request) {
  return digest(['closes_care', version, request.proposal]);
}

/**
 * @param {object} params
 * @param {object} params.db
 * @param {object} params.before item after catch-up, before the command
 * @param {object} params.after item after the command and its sync
 * @param {{ type: string }|null} params.event
 * @param {boolean} params.closesCare the command exists to close or create care
 * @param {string|null} params.userId null for system commands
 * @param {string} params.version item version the command started from
 * @param {{ proposal: unknown, confirmation: string|null }} params.request
 * @returns {Promise<boolean>} true when a confirmed change closed the care
 */
export async function assertMayCloseCare({
  db, before, after, event, closesCare, userId, version, request,
}) {
  if (isItemClosed(before)) return false;
  if (!isItemClosed(after)) {
    if (request.confirmation === null) return false;
    // The person agreed to close the care; this would now do something else.
    throw new CareCommandError(
      409,
      'closure_no_longer_applies',
      'This care changed while you were editing. Review the change again. Nothing has been saved.',
      { closes_care: false },
    );
  }
  if (closesCare || (event && LOGGING_EVENT_TYPES.has(event.type)) || !userId) return false;
  if (!(await userOwnsPet(db, before.pet_id, userId))) {
    throw new CareCommandError(
      403,
      'closure_owner_only',
      'This would close the care now, and only the owner can do that. Choose another date.',
      { closes_care: true },
    );
  }
  const expected = closureConfirmation(version, request);
  if (request.confirmation !== expected) {
    throw new CareCommandError(
      409,
      'closure_confirmation_required',
      'This would close the care now. It cannot be reopened. Nothing has been saved.',
      { closes_care: true, closure_confirmation: expected },
    );
  }
  return true;
}

/**
 * Who may run which care command (PEOPLE-CARE-TEAM-R-053).
 *
 * Checked inside the command transaction, on the locked item, against the
 * grants that exist at that moment. System commands (`userId` null: care tick,
 * repairs, seeds) are not user requests and are not restricted here.
 */

import { userCanManageCareItems } from '../../petAccess.js';
import {
  SCHEDULE_EVENT_COMPLETED,
  SCHEDULE_EVENT_COMPLETION_DATE_CHANGED,
  SCHEDULE_EVENT_RECORDED,
  SCHEDULE_EVENT_SKIPPED,
  SCHEDULE_EVENT_STACK_RESOLVED,
} from '../schedule/scheduleEventLedger.js';
import { CareCommandError } from './careCommandError.js';

/** Logging actions: the person who logged may undo them. Everything else is management. */
export const LOGGING_EVENT_TYPES = new Set([
  SCHEDULE_EVENT_COMPLETED,
  SCHEDULE_EVENT_SKIPPED,
  SCHEDULE_EVENT_STACK_RESOLVED,
  SCHEDULE_EVENT_RECORDED,
  SCHEDULE_EVENT_COMPLETION_DATE_CHANGED,
]);

function isOwnLogging(event, userId) {
  return Boolean(userId) && LOGGING_EVENT_TYPES.has(event.event_type) && event.actor_user_id === userId;
}

/** Read-side mirror of the command checks, so a client offers only what will be accepted. */
export function occurrencePermissions({ userId, canManage: manages, event, row }) {
  return {
    can_undo_last_action: Boolean(event) && (manages || isOwnLogging(event, userId)),
    can_change_completed_on: row.status === 'completed'
      && (manages || (Boolean(userId) && row.marked_by_user_id === userId)),
  };
}

function canManage(ctx) {
  return userCanManageCareItems(ctx.db, ctx.entry.pet_id, ctx.userId);
}

function refuse(code, message) {
  return new CareCommandError(403, code, message);
}

/** @param {{ db: object, entry: object, userId: string|null }} ctx */
export async function assertCanManageItem(ctx) {
  if (!ctx.userId || await canManage(ctx)) return;
  throw refuse('item_management_required', 'You can log this care but not change it');
}

/** Picking a next-date rule, or saving one, is a schedule decision. */
export async function assertCanChooseLateRule(ctx) {
  if (!ctx.userId || await canManage(ctx)) return;
  throw refuse(
    'late_choice_not_allowed',
    'You can record this care, but not choose what happens to the next date',
  );
}

/**
 * @param {object} ctx
 * @param {{ marked_by_user_id?: string|null }} row completed occurrence
 */
export async function assertCanCorrectRecord(ctx, row) {
  if (!ctx.userId || row.marked_by_user_id === ctx.userId || await canManage(ctx)) return;
  throw refuse('not_your_record', 'Only the person who recorded this care, or someone who manages it, can change it');
}

/**
 * @param {object} ctx
 * @param {{ event_type: string, actor_user_id?: string|null }} event ledger row being reversed
 */
export async function assertCanUndoEvent(ctx, event) {
  if (!ctx.userId) return;
  if (isOwnLogging(event, ctx.userId) || await canManage(ctx)) return;
  throw refuse('undo_not_allowed', 'You can only undo care that you recorded');
}

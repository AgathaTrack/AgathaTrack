/**
 * Preconditions for item saves (CARE-SCHEDULE-MANAGEMENT-R-015).
 *
 * Both are content digests, so nothing has to be stored or bumped, and a value
 * that was changed and changed back is not a conflict:
 * - `version` covers the whole item and its open dates. Full saves, schedule
 *   edits and date moves use it: anything newer makes them stale.
 * - `field_versions` cover one field each. A partial save uses only the fields
 *   it writes, so a recorded dose or a moved date never blocks a rename.
 */

import { createHash } from 'crypto';

import { dateToIsoDate } from '../../calendarDate.js';
import { CareCommandError } from '../occurrence/careCommandError.js';

const DATE_FIELDS = [
  'start_date', 'completed_on', 'repeat_end_date', 'schedule_anchor_date',
  'series_resumed_on', 'paused_since', 'paused_until',
];

const VALUE_FIELDS = [
  'name', 'type', 'dosage', 'notes', 'status', 'frequency', 'frequency_days', 'frequency_interval',
  'recurrence_anchor', 'late_completion_choice', 'schedule_times', 'remind_days_before',
  'health_issue_id', 'care_family', 'care_setting', 'care_planning', 'care_importance',
  'importance_overridden', 'provider_contact_id', 'provider_typed_name', 'care_blocks',
];

/** Fields a partial save may write. */
export const PATCHABLE_FIELDS = ['name', 'notes', 'remind_days_before'];

/** @param {unknown} value @returns {string} */
export function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);
}

/** The value as clients read it, so a stored NULL and its default are the same. */
export function patchableValue(entry, field) {
  if (field === 'remind_days_before') return entry.remind_days_before ?? 1;
  return entry[field] || '';
}

/**
 * @param {object} entry care_items row
 * @returns {Record<string, string>}
 */
export function careFieldVersions(entry) {
  return Object.fromEntries(PATCHABLE_FIELDS.map((f) => [f, digest([f, patchableValue(entry, f)])]));
}

/**
 * @param {object} entry care_items row, after catch-up
 * @param {object[]} openRows its open dates
 * @returns {string}
 */
export function careItemVersion(entry, openRows) {
  return digest([
    entry.id,
    VALUE_FIELDS.map((f) => entry[f] ?? null),
    DATE_FIELDS.map((f) => dateToIsoDate(entry[f]) ?? null),
    (openRows || []).map((o) => [
      o.id, dateToIsoDate(o.scheduled_date), o.scheduled_time ?? null, o.origin ?? null,
    ]),
  ]);
}

/** @param {string} expected @param {string} current */
export function assertCurrentVersion(expected, current) {
  if (expected === current) return;
  throw new CareCommandError(
    409,
    'care_item_changed',
    'This care changed while you were editing. Reload to see the latest version.',
  );
}

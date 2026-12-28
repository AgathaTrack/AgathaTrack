/**
 * Settings that a focused editor may save together (CARE-SCHEDULE-MANAGEMENT-R-018).
 *
 * A setting that is present is set, `null` clears it where that makes sense,
 * and a setting that is absent keeps its stored value.
 */

import { dateToIsoDate, normalizeCalendarDateInput } from '../calendarDate.js';
import { badRequest, CareCommandError } from '../care/occurrence/careCommandError.js';
import { normalizeTime } from '../care/schedule/scheduleTimes.js';

const FREQUENCIES = ['once', 'daily', 'weekly', 'monthly', 'yearly'];
const SCHEDULE_TYPES = ['from_due_date', 'from_completion'];
const MAX_INTERVAL = 999;
const MAX_REMIND_DAYS = 365;
const MAX_TIMES = 24;

const oneOf = (allowed) => (value) => allowed.includes(value);
const wholeNumber = (min, max) => (value) => Number.isInteger(value) && value >= min && value <= max;
const text = (value) => typeof value === 'string';
const optional = (check) => (value) => value === null || check(value);

/** Accepted settings. Enum values of the care category are checked by the save itself. */
const SETTINGS = {
  frequency: oneOf(FREQUENCIES),
  frequency_interval: wholeNumber(1, MAX_INTERVAL),
  recurrence_anchor: oneOf(SCHEDULE_TYPES),
  schedule_times: optional((value) => Array.isArray(value)
    && value.length <= MAX_TIMES && value.every((t) => text(t) && normalizeTime(t))),
  repeat_end_date: optional((value) => text(value) && Boolean(normalizeCalendarDateInput(value))),
  late_completion_choice: optional(text),
  remind_days_before: wholeNumber(0, MAX_REMIND_DAYS),
  care_family: text,
  care_setting: text,
  care_importance: text,
  dosage: text,
  care_blocks: (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
  provider_contact_id: optional(text),
  provider_typed_name: optional(text),
  health_issue_id: optional(text),
};

const optionalText = (value) => (typeof value === 'string' && value ? value : null);

/**
 * @param {unknown} body `{ fields, version, preview_token? }`
 * @returns {{ fields: Record<string, unknown>, version: string, previewToken: string|null }}
 */
export function parseSettingsPatch(body) {
  const fields = body?.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || !Object.keys(fields).length) {
    throw badRequest('fields_required', 'fields is required');
  }
  for (const [field, value] of Object.entries(fields)) {
    if (!Object.hasOwn(SETTINGS, field)) {
      throw badRequest('unsupported_field', 'This field cannot be saved here', { field });
    }
    if (!SETTINGS[field](value)) {
      throw badRequest('invalid_field', `${field} is not valid`, { field });
    }
  }
  const version = optionalText(body.version);
  if (!version) {
    throw new CareCommandError(
      409,
      'version_required',
      'This page is out of date. Reload it before saving. Nothing has been changed.',
    );
  }
  return { fields: { ...fields }, version, previewToken: optionalText(body.preview_token) };
}

/**
 * The stored item with the sent settings over it, as a full save expects it.
 * What is left out here (provider, category details, times, late-completion
 * choice, next date) is kept by the save when it is absent.
 *
 * @param {object} existing care_items row
 * @param {Record<string, unknown>} fields
 */
export function withSettings(existing, fields) {
  const merged = {
    name: existing.name,
    notes: existing.notes,
    frequency: existing.frequency || 'once',
    // The day count belongs to the older custom cadence.
    frequency_days: 'frequency' in fields ? null : existing.frequency_days,
    frequency_interval: existing.frequency_interval ?? 1,
    completed_on: dateToIsoDate(existing.completed_on),
    recurrence_anchor: existing.recurrence_anchor,
    repeat_end_date: dateToIsoDate(existing.repeat_end_date),
    care_family: existing.care_family,
    care_importance: existing.care_importance,
    health_issue_id: existing.health_issue_id,
    ...fields,
  };
  // A full save reads null as "not sent"; an empty list clears the times.
  if (merged.schedule_times === null) merged.schedule_times = [];
  if (merged.frequency === 'once') {
    merged.frequency_interval = 1;
    merged.repeat_end_date = null;
  }
  return merged;
}

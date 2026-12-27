/**
 * Partial save of an item's name, notes and reminder (CARE-SCHEDULE-MANAGEMENT-R-015).
 *
 * A field that is present is set, `null` or an empty string clears it, and a
 * field that is absent stays as it is. Every field sent carries the version it
 * was read at; one stale field refuses them all. Dates, status and history are
 * never touched, so nothing here goes on the schedule ledger.
 */

import { PATCHABLE_FIELDS, careFieldVersions, patchableValue } from '../../item/version.js';
import { CareCommandError, badRequest } from '../careCommandError.js';
import { assertItemOpen } from './assertItemOpen.js';

const MAX_REMIND_DAYS = 365;

function cleanValue(field, raw) {
  if (field === 'remind_days_before') {
    if (!Number.isInteger(raw) || raw < 0 || raw > MAX_REMIND_DAYS) {
      throw badRequest('invalid_reminder', `remind_days_before must be a whole number from 0 to ${MAX_REMIND_DAYS}`, { field });
    }
    return raw;
  }
  if (raw != null && typeof raw !== 'string') {
    throw badRequest('invalid_field', `${field} must be text`, { field });
  }
  const text = (raw ?? '').trim();
  if (field === 'name' && !text) throw badRequest('name_required', 'A name is required', { field });
  return text;
}

/**
 * @param {unknown} body `{ fields, field_versions }`
 * @returns {{ values: Record<string, unknown>, versions: Record<string, string> }}
 */
export function parseFieldPatch(body) {
  const fields = body?.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || !Object.keys(fields).length) {
    throw badRequest('fields_required', 'fields is required');
  }
  const versions = body.field_versions || {};
  const values = {};
  for (const [field, raw] of Object.entries(fields)) {
    if (!PATCHABLE_FIELDS.includes(field)) {
      throw badRequest('unsupported_field', 'This field cannot be saved on its own', { field });
    }
    if (typeof versions[field] !== 'string') {
      throw new CareCommandError(
        409,
        'version_required',
        'This page is out of date. Reload it before saving. Nothing has been changed.',
        { field },
      );
    }
    values[field] = cleanValue(field, raw);
  }
  return { values, versions };
}

/**
 * @param {object} ctx
 * @param {{ values: Record<string, unknown>, versions: Record<string, string> }} patch
 */
export async function patchFieldsCommand(ctx, { values, versions }) {
  assertItemOpen(ctx.entry);
  const { db, entry } = ctx;
  if ('remind_days_before' in values && entry.care_planning === 'unplanned') {
    throw badRequest('invalid_reminder', 'Recorded care has no reminder', { field: 'remind_days_before' });
  }
  const current = careFieldVersions(entry);
  // A value that is already saved is a retry of our own write, not a conflict.
  const changed = Object.keys(values).filter((f) => patchableValue(entry, f) !== values[f]);
  const stale = changed.filter((f) => versions[f] !== current[f]);
  if (stale.length) {
    throw new CareCommandError(
      409,
      'fields_changed',
      'Someone else changed this while you were editing. Nothing has been saved.',
      { fields: stale },
    );
  }
  if (changed.length) {
    const sets = changed.map((f, i) => `${f} = $${i + 1}`);
    await db.query(
      `UPDATE care_items SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${changed.length + 1}`,
      [...changed.map((f) => values[f]), entry.id],
    );
  }
  return { event: null, result: { changedFields: changed } };
}

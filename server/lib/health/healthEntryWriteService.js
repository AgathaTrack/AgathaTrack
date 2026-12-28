/**
 * Health entry create and update use cases extracted from CRUD routes.
 */

import { v4 as uuidv4 } from 'uuid';
import { assertAtLeastOneDate } from '../recurrenceHelper.js';
import { dateToIsoDate, normalizeCalendarDateInput } from '../calendarDate.js';
import { userCanManageCareItems, userCanManageHealthEntry, userOwnsPet } from '../petAccess.js';
import { assertCanManageItem } from '../care/occurrence/commandAccess.js';
import { assertItemOpen } from '../care/occurrence/commands/assertItemOpen.js';
import { withCareItemLock } from '../care/occurrence/careItemLock.js';
import { hasPetCapability, PET_CAPABILITIES } from '../petCapabilityPolicy.js';
import {
  rejectClientTypeField,
  resolveClassificationForWrite,
} from '../care/taxonomy/classification.js';
import { recordPetActivityForPet } from '../petActivity.js';
import { parseScheduleTimesInput } from '../care/item/index.js';
import {
  createInitialOccurrences,
  previewCareCommand,
  reconcileScheduleEdit,
  runCareCommand,
} from '../care/occurrence/index.js';
import {
  applyLateCompletionChoice,
  parseLateCompletionChoice,
} from '../care/item/index.js';
import { withSettings } from './entrySettingsPatch.js';
import { validateScheduleShape } from './scheduleValidation.js';
import {
  SCHEDULE_POLICY_VERSION,
  resolveRecurrenceAnchorForWrite,
} from '../care/schedule/index.js';
import { resolveCareBlocksForWrite } from '../care/categoryBlocks/index.js';
import {
  validateCareFamilyForWrite,
  validateCareSourceForWrite,
  resolveEntryProviderForWrite,
} from './healthEntryWriteSupport.js';

const MANAGEMENT_REQUIRED = {
  status: 403,
  error: 'You can log this care but not change it',
  code: 'item_management_required',
};

/** D8: a full save must say which version it edited, or it could undo newer work. */
const VERSION_REQUIRED = {
  status: 409,
  error: 'This page is out of date. Reload it before saving. Nothing has been changed.',
  code: 'version_required',
};

export async function createHealthEntry(pool, userId, body, req) {
          const data = body;
      const id = data.id || uuidv4();
      const petId = data.pet_id || data.petId;
      if (!(await hasPetCapability(pool, userId, petId, PET_CAPABILITIES.CARE_ITEM_MANAGE))) {
        return { status: 403, error: 'Forbidden', code: 'item_management_required' };
      }
      const startDate = normalizeCalendarDateInput(data.start_date || data.startDate);
      const nextDueDate = normalizeCalendarDateInput(data.next_due_date || data.nextDueDate);
      const completedOn = normalizeCalendarDateInput(data.completed_on || data.completedOn);
      const repeatEndDate = normalizeCalendarDateInput(data.repeat_end_date || data.repeatEndDate);
      const healthIssueId = data.health_issue_id || data.healthIssueId || null;
      try {
        assertAtLeastOneDate(nextDueDate, completedOn);
      } catch (e) {
        return { status: 400, error: e.message };
      }
      const typeRejection = rejectClientTypeField(data);
      if (!typeRejection.ok) {
        return { status: 400, error: typeRejection.error };
      }
      const scheduleTimes = parseScheduleTimesInput(data);
      const frequency = data.frequency || 'once';
      const careFamilyValidation = validateCareFamilyForWrite(
        data.care_family || data.careFamily,
        { requiredOnCreate: true },
      );
      if (!careFamilyValidation.ok) {
        return { status: 400, error: careFamilyValidation.error };
      }
      const careSourceValidation = validateCareSourceForWrite(
        data.care_source || data.careSource,
      );
      if (!careSourceValidation.ok) {
        return { status: 400, error: careSourceValidation.error };
      }
      const careFamily = careFamilyValidation.value;
      const classification = resolveClassificationForWrite({
        data,
        careFamily,
        frequency,
        completedOn,
        nextDueDate,
      });
      if (!classification.ok) {
        return { status: 400, error: classification.error };
      }
      const {
        care_setting: careSetting,
        care_planning: carePlanning,
        care_importance: careImportance,
        importance_overridden: importanceOverridden,
        type: derivedType,
        remind_days_before: remindDaysBefore,
      } = classification.value;
      let recurrenceAnchor;
      try {
        recurrenceAnchor = resolveRecurrenceAnchorForWrite({
          careFamily,
          explicitAnchor: data.recurrence_anchor ?? data.recurrenceAnchor,
        });
      } catch (e) {
        return { status: 400, error: e.message };
      }
      const scheduleShape = validateScheduleShape({
        carePlanning,
        completedOn,
        recurrenceAnchor,
        frequency,
        scheduleTimes,
        plannedDates: data.planned_dates ?? data.plannedDates,
      });
      if (!scheduleShape.ok) {
        return { status: 400, error: scheduleShape.error, code: scheduleShape.code };
      }
      const providerResolved = await resolveEntryProviderForWrite(pool, userId, petId, data);
      if (providerResolved.error) {
        return { status: 400, error: providerResolved.error, ...(providerResolved.code ? { code: providerResolved.code } : {}) };
      }
      const { providerContactId, providerTypedName } = providerResolved;
      const { careBlocks, dosage: resolvedDosage } = resolveCareBlocksForWrite({
        data,
        careFamily,
      });
      const lateChoice = parseLateCompletionChoice(data);
      if (lateChoice.error) return { status: 400, error: lateChoice.error };
      const insertRow = (db) => db.query(
        `INSERT INTO care_items (id, pet_id, user_id, name, type, dosage, frequency, frequency_days, frequency_interval, start_date, next_due_date, completed_on, recurrence_anchor, repeat_end_date, notes, health_issue_id, remind_days_before, schedule_times, status, care_family, care_setting, care_planning, care_importance, importance_overridden, care_source, schedule_policy_version, provider_contact_id, provider_typed_name, care_blocks)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29) RETURNING *`,
        [
          id, petId, userId,
          data.name || '',
          derivedType,
          resolvedDosage,
          frequency,
          data.frequency_days || data.frequencyDays || null,
          data.frequency_interval || data.frequencyInterval || 1,
          startDate, nextDueDate, completedOn,
          recurrenceAnchor, repeatEndDate,
          data.notes || '',
          healthIssueId,
          remindDaysBefore,
          scheduleTimes == null ? null : JSON.stringify(scheduleTimes),
          completedOn ? 'completed' : (data.status || 'active'),
          careFamily,
          careSetting,
          carePlanning,
          careImportance,
          importanceOverridden,
          careSourceValidation.value,
          SCHEDULE_POLICY_VERSION,
          providerContactId,
          providerTypedName,
          JSON.stringify(careBlocks),
        ]
      );
      const insertEntry = async (db) => {
        const inserted = await insertRow(db);
        await applyLateCompletionChoice(db, inserted.rows[0], lateChoice);
        return inserted;
      };
      const out = await runCareCommand(pool, {
        entryId: id,
        userId,
        req,
        beforeLock: insertEntry,
      }, (ctx) => createInitialOccurrences(ctx, {
        firstDate: nextDueDate || startDate || null,
        plannedDates: scheduleShape.plannedDates,
      }));
      const entry = out.entry;
      entry.pet_name = null;
      recordPetActivityForPet(pool, {
        petId,
        actorUserId: userId,
        eventType: 'health_log',
        metadata: { action: 'create', entry_type: derivedType },
      });
      return { status: 201, entry, openRows: out.openOccurrences, asOf: out.asOf };
}

/** Full save of the older form and of older clients (D8). */
export async function updateHealthEntry(pool, userId, entryId, body, req) {
  if (!body.version) return VERSION_REQUIRED;
  try {
    assertAtLeastOneDate(body.next_due_date || body.nextDueDate, body.completed_on || body.completedOn);
  } catch (e) {
    return { status: 400, error: e.message };
  }
  return saveEntry(pool, userId, entryId, () => body, req, { version: body.version });
}

/**
 * Checks an edit and turns it into the command that applies it.
 *
 * @param {(existing: object) => object} bodyFor the full set of values, given the stored row
 * @returns {Promise<{ status: number, error: string, code?: string }|{ command: (ctx: object) => Promise<object>, type: string }>}
 */
async function prepareEntryUpdate(pool, userId, entryId, bodyFor) {
          if (!(await userCanManageHealthEntry(pool, entryId, userId))) {
        return { status: 404, error: 'Entry not found' };
      }
      const existingResult = await pool.query(
        'SELECT * FROM care_items WHERE id = $1',
        [entryId],
      );
      if (existingResult.rows.length === 0) {
        return { status: 404, error: 'Entry not found' };
      }
      const existing = existingResult.rows[0];
      if (!(await userCanManageCareItems(pool, existing.pet_id, userId))) {
        return MANAGEMENT_REQUIRED;
      }
      const data = bodyFor(existing);
      const nextDueDate = normalizeCalendarDateInput(data.next_due_date || data.nextDueDate);
      const completedOn = normalizeCalendarDateInput(data.completed_on || data.completedOn);
      const repeatEndDate = normalizeCalendarDateInput(data.repeat_end_date || data.repeatEndDate);
      const healthIssueId = data.health_issue_id || data.healthIssueId || null;
      const typeRejection = rejectClientTypeField(data);
      if (!typeRejection.ok) {
        return { status: 400, error: typeRejection.error };
      }
      const lateChoice = parseLateCompletionChoice(data);
      if (lateChoice.error) return { status: 400, error: lateChoice.error };
      const frequency = data.frequency || 'once';
      const isRecurring = frequency && frequency !== 'once';
      const careFamilyInput =
        data.care_family || data.careFamily || (isRecurring ? existing.care_family : null);
      const careFamilyValidation = validateCareFamilyForWrite(
        careFamilyInput,
        { recurring: isRecurring },
      );
      if (!careFamilyValidation.ok) {
        return { status: 400, error: careFamilyValidation.error };
      }
      const careSourceValidation = validateCareSourceForWrite(
        data.care_source || data.careSource,
      );
      if (!careSourceValidation.ok) {
        return { status: 400, error: careSourceValidation.error };
      }
      const careFamily = careFamilyValidation.value;
      const classification = resolveClassificationForWrite({
        data,
        careFamily,
        frequency,
        completedOn,
        nextDueDate,
        existing,
      });
      if (!classification.ok) {
        return { status: 400, error: classification.error };
      }
      const {
        care_setting: careSetting,
        care_planning: carePlanning,
        care_importance: careImportance,
        importance_overridden: importanceOverridden,
        type: derivedType,
        remind_days_before: remindDaysBefore,
      } = classification.value;
      const careSource =
        careSourceValidation.value || existing.care_source || 'guardian_defined';
      const explicitAnchorProvided = (
        data.recurrence_anchor !== undefined
        || data.recurrenceAnchor !== undefined
      );
      const careFamilyChanged = careFamily !== existing.care_family;
      let recurrenceAnchor;
      try {
        if (explicitAnchorProvided) {
          recurrenceAnchor = resolveRecurrenceAnchorForWrite({
            careFamily,
            explicitAnchor: data.recurrence_anchor ?? data.recurrenceAnchor,
          });
        } else if (!careFamilyChanged && existing.recurrence_anchor) {
          recurrenceAnchor = existing.recurrence_anchor;
        } else {
          recurrenceAnchor = resolveRecurrenceAnchorForWrite({
            careFamily,
            explicitAnchor: null,
          });
        }
      } catch (e) {
        return { status: 400, error: e.message };
      }
      const providerResolved = await resolveEntryProviderForWrite(
        pool,
        userId,
        existing.pet_id,
        data,
        existing,
      );
      if (providerResolved.error) {
        return { status: 400, error: providerResolved.error, ...(providerResolved.code ? { code: providerResolved.code } : {}) };
      }
      const { providerContactId, providerTypedName } = providerResolved;
      const { careBlocks, dosage: resolvedDosage } = resolveCareBlocksForWrite({
        data,
        careFamily,
        existing,
        careFamilyChanged,
      });
      const parsedTimes = parseScheduleTimesInput(data);
      const scheduleTimes = parsedTimes === undefined ? existing.schedule_times : parsedTimes;
      const scheduleShape = validateScheduleShape({
        carePlanning,
        completedOn,
        recurrenceAnchor,
        frequency,
        scheduleTimes,
        existingCompletedOn: dateToIsoDate(existing.completed_on),
      });
      if (!scheduleShape.ok) {
        return { status: 400, error: scheduleShape.error, code: scheduleShape.code };
      }
      const status = carePlanning === 'unplanned'
        ? 'completed'
        : (existing.status || 'active');
      const command = async (ctx) => {
        await assertCanManageItem(ctx);
        const updated = await ctx.db.query(
          `UPDATE care_items SET name = $1, type = $2, dosage = $3, frequency = $4, frequency_days = $5,
            frequency_interval = $6, start_date = $7, completed_on = $8,
            recurrence_anchor = $9, repeat_end_date = $10, notes = $11,
            health_issue_id = $12, remind_days_before = $13, status = $14,
            care_family = $15, care_setting = $16, care_planning = $17, care_importance = $18,
            importance_overridden = $19, care_source = $20, schedule_policy_version = $21,
            provider_contact_id = $22, provider_typed_name = $23, care_blocks = $24,
            schedule_times = $25::jsonb, updated_at = NOW()
           WHERE id = $26 RETURNING *`,
          [
            data.name || '',
            derivedType,
            resolvedDosage,
            frequency,
            data.frequency_days || data.frequencyDays || null,
            data.frequency_interval || data.frequencyInterval || 1,
            // The start date is history: an edit never moves it.
            dateToIsoDate(existing.start_date), completedOn,
            recurrenceAnchor, repeatEndDate,
            data.notes || '',
            healthIssueId,
            remindDaysBefore,
            status,
            careFamily,
            careSetting,
            carePlanning,
            careImportance,
            importanceOverridden,
            careSource,
            SCHEDULE_POLICY_VERSION,
            providerContactId,
            providerTypedName,
            JSON.stringify(careBlocks),
            scheduleTimes == null ? null : JSON.stringify(scheduleTimes),
            entryId,
          ]
        );
        const edited = await applyLateCompletionChoice(ctx.db, updated.rows[0], lateChoice);
        return reconcileScheduleEdit({ ...ctx, entry: edited }, {
          before: ctx.entry,
          requestedNextDate: nextDueDate,
        });
      };
      return { command, type: derivedType };
}

/** Runs a prepared edit, or describes what it would do. */
async function saveEntry(pool, userId, entryId, bodyFor, req, { version, preview = false, previewToken = null }) {
  const prepared = await prepareEntryUpdate(pool, userId, entryId, bodyFor);
  if (prepared.error) return prepared;
  const run = { entryId, userId, req, expectedVersion: version };
  if (preview) {
    const seen = await previewCareCommand(pool, run, prepared.command);
    return seen ? { preview: seen } : { status: 404, error: 'Entry not found' };
  }
  const out = await runCareCommand(pool, { ...run, expectedPreview: previewToken }, prepared.command);
  if (!out) return { status: 404, error: 'Entry not found' };
  const entry = out.entry;
  entry.pet_name = null;
  recordPetActivityForPet(pool, {
    petId: entry.pet_id,
    actorUserId: userId,
    eventType: 'health_log',
    metadata: { action: 'update', entry_type: prepared.type },
  });
  return { entry, openRows: out.openOccurrences, asOf: out.asOf };
}

/**
 * Saves only the settings that were sent; every other value stays as stored
 * (CARE-SCHEDULE-MANAGEMENT-R-018).
 *
 * @param {{ version: string, fields: Record<string, unknown>, previewToken: string|null }} patch
 * @param {{ preview?: boolean }} [options]
 */
export async function updateEntrySettings(pool, userId, entryId, patch, req, { preview = false } = {}) {
  return saveEntry(
    pool,
    userId,
    entryId,
    (existing) => withSettings(existing, patch.fields),
    req,
    { version: patch.version, preview, previewToken: patch.previewToken },
  );
}

/** Record owner only, and never on closed care (PEOPLE-CARE-TEAM-R-053). */
export async function deleteHealthEntry(pool, userId, entryId) {
  if (!(await userCanManageHealthEntry(pool, entryId, userId))) {
    return { status: 404, error: 'Entry not found' };
  }
  const out = await withCareItemLock(pool, entryId, async (db, entry) => {
    if (!(await userOwnsPet(db, entry.pet_id, userId))) {
      return { status: 403, error: 'Only the pet owner can delete care', code: 'owner_only' };
    }
    assertItemOpen(entry);
    await db.query('DELETE FROM care_items WHERE id = $1', [entryId]);
    return { deleted: true };
  });
  return out ?? { status: 404, error: 'Entry not found' };
}

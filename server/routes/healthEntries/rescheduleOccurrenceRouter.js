import { asyncHandler } from '../../lib/http/asyncHandler.js';
import { normalizeCalendarDateInput } from '../../lib/calendarDate.js';
import { syncResolutionAfterAbsenceReschedule } from '../../lib/care/absence/syncResolutionAfterSchedule.js';
import { changeDateCommand } from '../../lib/care/occurrence/index.js';
import { commandResponse, occurrenceToMap } from '../../lib/care/item/index.js';
import { handleCommand } from './occurrencesRouter.js';

export function registerRescheduleOccurrenceRoutes(router, pool) {
  router.post('/:id/occurrences/:occId/reschedule', asyncHandler(async (req, res) => {
    const body = req.body || {};
    const occurrenceId = req.params.occId;
    const scheduledDate = normalizeCalendarDateInput(body.scheduled_date || body.scheduledDate);
    if (!scheduledDate) {
      return res.status(400).json({ error: 'scheduled_date is required' });
    }
    const absenceId = body.absence_id || body.absenceId || null;
    return handleCommand(pool, req, res, {
      manage: true,
      previewOf: occurrenceId,
      command: (ctx) => changeDateCommand(ctx, {
        occurrenceId,
        newDate: scheduledDate,
        scope: body.scope || 'this',
        reasonCode: body.reason_code || body.reasonCode || null,
        reasonNote: body.reason_note || body.reasonNote || body.notes || null,
      }),
      audit: (out) => ({
        action: 'health_occurrence.rescheduled',
        metadata: { occurrence_id: occurrenceId, scheduled_date: scheduledDate, scope: out.scope },
      }),
      afterCommand: async (db, entry, out, { userId }) => {
        if (absenceId && out.occurrence?.scheduled_date) {
          await syncResolutionAfterAbsenceReschedule(db, {
            healthEntryId: entry.id,
            petId: entry.pet_id,
            userId,
            absenceId,
            newScheduledDate: out.occurrence.scheduled_date,
            body: {
              looked_after_by: body.looked_after_by ?? body.lookedAfterBy,
              absence_note: body.absence_note ?? body.absenceNote,
            },
          });
        }
      },
      respond: async (out) => ({
        body: await commandResponse(pool, out, req, {
          occurrence: out.occurrence ? occurrenceToMap(out.occurrence) : null,
          warnings: out.warnings,
          scope: out.scope,
        }),
      }),
    });
  }));
}

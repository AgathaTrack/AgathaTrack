/**
 * Re-apply the "done after the due date" rule when a completion date is
 * corrected (D-CSM-034, D-CSM-026).
 *
 * The rule's earlier effect is taken back, then the rule is evaluated for the
 * corrected date as if the care were being recorded now: an explicit choice
 * made at completion stands, otherwise the item's saved rule applies if it
 * fits, otherwise the waiting date is kept. The schedule is left alone when
 * something else happened to it since, or when the waiting date has started.
 */

import {
  NEXT_CHOICE_KEEP,
  evaluateNextChoice,
  instantMinutes,
  pickWaitingOccurrence,
} from '../../schedule/lateCompletion.js';
import {
  SCHEDULE_EVENT_CADENCE_ADJUSTED,
  SCHEDULE_EVENT_COMPLETED,
  SCHEDULE_EVENT_COMPLETION_DATE_CHANGED,
  SCHEDULE_EVENT_SCHEDULE_CHANGED,
  UNDOABLE_EVENT_TYPES,
} from '../../schedule/scheduleEventLedger.js';
import { scheduleTimesFromEntry } from '../../schedule/scheduleTimes.js';
import { updateEntryFields } from '../entryRepository.js';
import {
  findOccurrence,
  listOpenRows,
  moveOpenOccurrence,
  restoreOccurrence,
} from '../occurrenceRepository.js';
import { syncOpenOccurrences } from '../syncOpenOccurrences.js';
import { applyNextChoice, lateRuleRecord } from './nextChoice.js';
import { dropGeneratedAfter, samePlacement } from './seriesPlacement.js';

/** Schedule edits cannot be undone, but they replace the dates the rule acted on. */
const SCHEDULE_EDITS = [SCHEDULE_EVENT_SCHEDULE_CHANGED, SCHEDULE_EVENT_CADENCE_ADJUSTED];

const at = (row) => instantMinutes(row.scheduled_date, row.scheduled_time);

/** The rule record of this completion, and whether it is the item's last action. */
async function lateRuleOf(db, entryId, occurrenceId) {
  const { rows } = await db.query(
    `SELECT event_type, health_occurrence_id, payload FROM care_schedule_events
     WHERE health_entry_id = $1 AND undone_at IS NULL
       AND ((event_type = ANY($2::text[]) AND payload IS NOT NULL) OR event_type = ANY($3::text[]))
     ORDER BY occurred_at DESC, created_at DESC`,
    [entryId, UNDOABLE_EVENT_TYPES, SCHEDULE_EDITS],
  );
  const event = rows.find((e) => e.health_occurrence_id === occurrenceId
    && [SCHEDULE_EVENT_COMPLETED, SCHEDULE_EVENT_COMPLETION_DATE_CHANGED].includes(e.event_type));
  return { rule: event?.payload?.late_rule ?? null, isLatest: Boolean(event) && rows[0] === event };
}

function hasEffects(effects) {
  return effects.skipped.length > 0 || effects.moved.length > 0 || Boolean(effects.anchor_before);
}

function canTakeBack(entry, rule, nowAt) {
  if (rule.waiting && at(rule.waiting) <= nowAt) return false;
  const { anchor_before: before, anchor_after: after } = rule.effects;
  return !before || samePlacement(entry, after);
}

async function takeBack(ctx, effects, nowAt) {
  const { db, asOf, trace } = ctx;
  let { entry } = ctx;
  for (const skipped of effects.skipped) {
    const before = await findOccurrence(db, entry.id, skipped.id);
    if (before?.status !== 'skipped') continue;
    await dropGeneratedAfter(db, entry.id, at(skipped));
    if (await restoreOccurrence(db, entry.id, skipped)) trace.reopenedRow(before);
  }
  // Earliest first, so no date lands on one that has not moved back yet.
  for (const moved of [...effects.moved].reverse()) {
    const open = await findOccurrence(db, entry.id, moved.id);
    if (open?.status !== 'pending') continue;
    trace.movedRow(open);
    await moveOpenOccurrence(db, {
      entryId: entry.id, occurrenceId: moved.id, date: moved.scheduled_date, origin: moved.origin,
    });
  }
  if (effects.anchor_before) {
    await dropGeneratedAfter(db, entry.id, nowAt);
    trace.markEntryChanged();
    entry = await updateEntryFields(db, entry.id, effects.anchor_before);
    const synced = await syncOpenOccurrences(db, entry, asOf);
    for (const id of synced.created) trace.createdRow(id, 'schedule');
    entry = synced.entry;
  }
  return entry;
}

/**
 * @param {object} ctx command context
 * @param {{ row: object, completedOn: string }} params `row` is the completed occurrence
 * @returns {Promise<{ appliedChoice: string|null, unchanged: boolean, lateRule: object|null }>}
 *   `unchanged`: the rule had moved a next date and that date was left as it is
 */
export async function reapplyLateRule(ctx, { row, completedOn }) {
  const { db, asOf } = ctx;
  const { rule, isLatest } = await lateRuleOf(db, ctx.entry.id, row.id);
  if (!rule) return { appliedChoice: null, unchanged: false, lateRule: null };
  const nowAt = instantMinutes(asOf.todayIso, asOf.nowTimeIso ?? '00:00');
  if (!isLatest || !canTakeBack(ctx.entry, rule, nowAt)) {
    return { appliedChoice: null, unchanged: hasEffects(rule.effects), lateRule: rule };
  }

  const entry = await takeBack(ctx, rule.effects, nowAt);
  const openRows = await listOpenRows(db, entry.id);
  const waiting = pickWaitingOccurrence({ closed: row, openOccurrences: openRows, asOf });
  const evaluation = evaluateNextChoice({
    closed: row,
    waiting,
    completedOn,
    completedTime: completedOn === asOf.todayIso ? asOf.nowTimeIso : null,
    multiTime: scheduleTimesFromEntry(entry).length > 1,
  });
  if (!evaluation.required) {
    return {
      appliedChoice: null,
      unchanged: false,
      lateRule: lateRuleRecord({ explicit: rule.explicit, waiting }),
    };
  }
  const appliedChoice = [rule.explicit, entry.late_completion_choice, NEXT_CHOICE_KEEP]
    .find((choice) => choice && evaluation.options.includes(choice));
  const effects = await applyNextChoice({ ...ctx, entry, openRows }, {
    choice: appliedChoice,
    closed: row,
    waiting,
    shift: evaluation.shift,
    completedOn,
    remainingOpen: openRows,
  });
  return {
    appliedChoice,
    unchanged: false,
    lateRule: lateRuleRecord({ explicit: rule.explicit, waiting, effects }),
  };
}

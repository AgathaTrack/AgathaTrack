/**
 * Care calendar query window (D-CAL-002) — distinct from planned-absence horizon.
 */

import {
  addCalendarDaysIso,
  normalizeCalendarDateInput,
} from '../../calendarDate.js';
import { PLANNED_ABSENCE_MAX_HORIZON_DAYS } from '../plannedAbsence.js';

export const CARE_CALENDAR_MAX_INCLUSIVE_DAYS = 42;
export const CARE_CALENDAR_STARTS_ON_FLOOR_DAYS = 70;
export const CARE_CALENDAR_VIEW_MONTH = 'month';
export const CARE_CALENDAR_VIEW_LEGACY = 'legacy';

/**
 * Inclusive calendar-day span between two YYYY-MM-DD values.
 *
 * @param {string} startsOn
 * @param {string} endsOn
 * @returns {number}
 */
export function inclusiveCalendarSpanDays(startsOn, endsOn) {
  const [sy, sm, sd] = startsOn.split('-').map(Number);
  const [ey, em, ed] = endsOn.split('-').map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.floor((end - start) / 86400000) + 1;
}

/**
 * @param {string} startsOn YYYY-MM-DD
 * @param {string} endsOn YYYY-MM-DD
 */
export function isExactCalendarMonthWindow(startsOn, endsOn) {
  const [sy, sm, sd] = startsOn.split('-').map(Number);
  const [ey, em, ed] = endsOn.split('-').map(Number);
  if (sy !== ey || sm !== em || sd !== 1) return false;
  const lastDay = new Date(sy, sm, 0).getDate();
  return ed === lastDay;
}

/**
 * @param {string|null|undefined} startsOn
 * @param {string|null|undefined} endsOn
 * @param {string} accountTodayIso users.timezone "today" for chrome caps
 * @param {string} [view] `month` or legacy padded window (default)
 * @returns {{ ok: true, starts_on: string, ends_on: string, view: string } | { ok: false, error: string, code: string }}
 */
export function validateCareCalendarWindow(startsOn, endsOn, accountTodayIso, view) {
  const normalizedView =
    view === CARE_CALENDAR_VIEW_MONTH ? CARE_CALENDAR_VIEW_MONTH : CARE_CALENDAR_VIEW_LEGACY;
  const starts = normalizeCalendarDateInput(startsOn);
  const ends = normalizeCalendarDateInput(endsOn);
  if (!starts || !ends) {
    return {
      ok: false,
      code: 'care_calendar_window_required',
      error: 'starts_on and ends_on are required calendar dates (YYYY-MM-DD)',
    };
  }
  if (ends < starts) {
    return {
      ok: false,
      code: 'care_calendar_window_order',
      error: 'ends_on must be on or after starts_on',
    };
  }
  const span = inclusiveCalendarSpanDays(starts, ends);
  const maxSpan =
    normalizedView === CARE_CALENDAR_VIEW_MONTH ? 31 : CARE_CALENDAR_MAX_INCLUSIVE_DAYS;
  if (span > maxSpan) {
    return {
      ok: false,
      code: 'care_calendar_window_span',
      error:
        normalizedView === CARE_CALENDAR_VIEW_MONTH
          ? 'Month view must cover a single calendar month (at most 31 inclusive days)'
          : `Calendar window may span at most ${CARE_CALENDAR_MAX_INCLUSIVE_DAYS} inclusive days`,
    };
  }
  if (
    normalizedView === CARE_CALENDAR_VIEW_MONTH &&
    !isExactCalendarMonthWindow(starts, ends)
  ) {
    return {
      ok: false,
      code: 'care_calendar_window_month_shape',
      error: 'Month view requires starts_on as the first day and ends_on as the last day of one month',
    };
  }
  if (normalizedView !== CARE_CALENDAR_VIEW_MONTH) {
    const minStart = addCalendarDaysIso(
      accountTodayIso,
      -CARE_CALENDAR_STARTS_ON_FLOOR_DAYS,
    );
    if (starts < minStart) {
      return {
        ok: false,
        code: 'care_calendar_window_past_floor',
        error: 'starts_on is before the earliest allowed calendar month',
      };
    }
  }
  const maxEnd = addCalendarDaysIso(accountTodayIso, PLANNED_ABSENCE_MAX_HORIZON_DAYS);
  if (ends > maxEnd) {
    return {
      ok: false,
      code: 'care_calendar_window_forward_cap',
      error: 'ends_on exceeds the maximum forward calendar horizon',
    };
  }
  return { ok: true, starts_on: starts, ends_on: ends, view: normalizedView };
}
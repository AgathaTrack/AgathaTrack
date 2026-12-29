/**
 * Dates that already hold recorded doses (D-CSM-042) — pure.
 *
 * A dose is recorded when it was marked done or skipped. Such a date can be
 * missing a series slot only because the times of day changed afterwards.
 */

/**
 * Whether a missing series slot stays missing because of the doses recorded on
 * its date. A date with as many recorded doses as the series has times of day
 * is complete (once a day: one dose). Otherwise new times start with the next
 * one still to come.
 *
 * @param {object} params
 * @param {Map<string, number>} params.recordedDays recorded doses per date
 * @param {string} params.date YYYY-MM-DD of the slot
 * @param {number} params.dosesPerDay times of day of the series (untimed: 1)
 * @param {boolean} params.hasStarted the slot's own moment has arrived
 * @returns {boolean}
 */
export function isSlotCoveredByRecord({ recordedDays, date, dosesPerDay, hasStarted }) {
  const recorded = recordedDays.get(date) ?? 0;
  return recorded > 0 && (recorded >= dosesPerDay || hasStarted);
}

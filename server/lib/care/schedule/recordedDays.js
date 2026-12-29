/**
 * Dates that already hold recorded doses (D-CSM-042) — pure.
 *
 * A dose is recorded when it was marked done or skipped. Such a date can be
 * missing a series slot only because the times of day changed afterwards.
 */

/**
 * @typedef {object} SeriesDay the series rows of one date, by time of day
 * @property {(string|null)[]} recorded times of the doses marked done or skipped
 * @property {(string|null)[]} other times of the rows in any other state
 */

/**
 * @param {Iterable<{ date: string, time: string|null, status: string }>} rows
 * @returns {Map<string, SeriesDay>}
 */
export function seriesDays(rows) {
  const days = new Map();
  for (const { date, time, status } of rows) {
    if (!days.has(date)) days.set(date, { recorded: [], other: [] });
    const recorded = status === 'completed' || status === 'skipped';
    days.get(date)[recorded ? 'recorded' : 'other'].push(time);
  }
  return days;
}

const minutes = (time) => (time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : 0);

/**
 * A recorded dose whose time is no longer in the schedule is still that dose:
 * it stands in for the nearest new time that has no row yet.
 */
function replacedTimes(day, times) {
  const free = times.filter((time) => !day.recorded.includes(time) && !day.other.includes(time));
  const replaced = new Set();
  const moved = day.recorded.filter((time) => !times.includes(time))
    .sort((a, b) => minutes(a) - minutes(b));
  for (const from of moved) {
    if (!free.length) break;
    const gap = (time) => Math.abs(minutes(time) - minutes(from));
    const nearest = free.reduce((best, time) => (gap(time) < gap(best) ? time : best));
    free.splice(free.indexOf(nearest), 1);
    replaced.add(nearest);
  }
  return replaced;
}

/**
 * Whether a missing series slot stays missing because of the doses recorded on
 * its date. That is so when the date has as many recorded doses as the series
 * has times of day, when the slot's moment has passed, or when a recorded dose
 * moved to this time.
 *
 * @param {object} params
 * @param {SeriesDay|undefined} params.day
 * @param {string|null} params.time time of day of the slot
 * @param {(string|null)[]} params.times times of day of the series (untimed: [null])
 * @param {boolean} params.hasStarted the slot's own moment has arrived
 * @returns {boolean}
 */
export function isSlotCoveredByRecord({ day, time, times, hasStarted }) {
  if (!day?.recorded.length) return false;
  return day.recorded.length >= times.length || hasStarted || replacedTimes(day, times).has(time);
}

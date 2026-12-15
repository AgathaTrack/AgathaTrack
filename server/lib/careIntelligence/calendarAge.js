/**
 * Canonical calendar-age utility for intelligence evaluators (01B, R-035).
 * Age is whole calendar months completed as of an explicit clock. Missing,
 * invalid or future dates of birth are `null` ("unknown"): nothing is inferred,
 * and callers must treat unknown as not meeting any age threshold (D-029).
 */

// Accept only YYYY-MM-DD, optionally followed by a full ISO time part (T...).
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T[0-9:.+\-Z]+)?$/;

/** @returns {{ y: number, m: number, d: number } | null} */
export function parseCalendarDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return { y: value.getUTCFullYear(), m: value.getUTCMonth() + 1, d: value.getUTCDate() };
  }
  const match = ISO_DATE.exec(String(value));
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

function compareDates(a, b) {
  if (a.y !== b.y) return a.y - b.y;
  if (a.m !== b.m) return a.m - b.m;
  return a.d - b.d;
}

/**
 * Whole calendar months from `dob` to `asOf`, respecting day of month.
 * @returns {number | null} null when dob is missing, invalid, or after asOf
 */
export function ageMonthsAsOf(dob, asOf) {
  const birth = parseCalendarDate(dob);
  const now = parseCalendarDate(asOf);
  if (!birth || !now) return null;
  if (compareDates(birth, now) > 0) return null;
  let months = (now.y - birth.y) * 12 + (now.m - birth.m);
  if (now.d < birth.d) months -= 1;
  return months;
}

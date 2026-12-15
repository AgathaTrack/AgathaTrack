/**
 * Current-care facts shared by S1 suppression and completion (01B, R-036).
 * A closed care row (ended or stopped_by_user) is historical and never counts
 * as current recurring care. Active and paused rows still count.
 */

export function isCurrentRecurringCare(entry, family) {
  return Boolean(entry)
    && entry.care_family === family
    && Boolean(entry.frequency)
    && entry.frequency !== 'once'
    && entry.status !== 'closed';
}

export function hasCurrentRecurringCare(entries, family) {
  return (entries || []).some((entry) => isCurrentRecurringCare(entry, family));
}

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

/**
 * A vet instruction suppresses rhythm only while it is active and recurring
 * (R-036). Paused, closed and one-off vet rows never suppress (CIM-25).
 */
export function isActiveVetCadence(entry, family) {
  return Boolean(entry)
    && entry.care_family === family
    && entry.care_source === 'vet_instruction'
    && entry.status === 'active'
    && Boolean(entry.frequency)
    && entry.frequency !== 'once';
}

export function hasActiveVetCadence(entries, family) {
  return (entries || []).some((entry) => isActiveVetCadence(entry, family));
}

/**
 * Deterministic effective care state for one family (R-036, 01B).
 * Precedence: an active or paused row wins over any closed history; among
 * closed rows, a recurring stop by the user wins over an end. Order-independent.
 * @returns {'active' | 'paused' | 'closed_ended' | 'closed_stopped' | 'none'}
 */
export function careStateFor(entries, family) {
  // One-off items are not current care (R-036): they never set active or paused.
  const rows = (entries || []).filter(
    (e) => e && e.care_family === family && e.frequency !== 'once',
  );
  if (rows.some((e) => e.status === 'active')) return 'active';
  if (rows.some((e) => e.status === 'paused')) return 'paused';
  if (rows.some((e) => e.status === 'closed' && e.care_closed_reason === 'stopped_by_user')) {
    return 'closed_stopped';
  }
  if (rows.some((e) => e.status === 'closed')) return 'closed_ended';
  return 'none';
}

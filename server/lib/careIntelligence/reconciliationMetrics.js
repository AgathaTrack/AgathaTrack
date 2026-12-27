/**
 * In-process counters for 01C reconciliation (no pet ids or clinical payloads).
 */

const buckets = {
  reconciles: 0,
  withdrawals: 0,
  failures: 0,
  lagMsTotal: 0,
  lagSamples: 0,
  contention: 0,
  timeouts: 0,
};

/** @param {{ family?: string }} [_meta] reserved for future per-family export */
export function recordReconcile(_meta = {}) {
  buckets.reconciles += 1;
}

export function recordWithdrawal(_meta = {}) {
  buckets.withdrawals += 1;
}

export function recordFailure(_meta = {}) {
  buckets.failures += 1;
}

/** Milliseconds between last successful evaluation and read clock when serving stored state. */
export function recordFreshnessLagMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return;
  buckets.lagMsTotal += ms;
  buckets.lagSamples += 1;
}

export function recordContention() {
  buckets.contention += 1;
}

export function recordTimeout() {
  buckets.timeouts += 1;
}

export function snapshotReconciliationMetrics() {
  return { ...buckets };
}

export function resetReconciliationMetricsForTests() {
  for (const key of Object.keys(buckets)) {
    buckets[key] = 0;
  }
}
'use strict';

const EXIT_UNRESOLVED = 2;
const EXIT_COPILOT_UNAVAILABLE = 3;
const EXIT_SECONDARY_PENDING = 4;
const EXIT_SECONDARY_BLOCKED = 5;
const EXIT_COPILOT_QUIESCENCE = 6;
const EXIT_PRIMARY_LIFECYCLE = 7;

/**
 * Compose babysit_pr_reviews.js gate exit from a collect/wait report (including secondaryGate).
 * Secondary requirements are evaluated before merge-permitting exit 0 or 3.
 * @param {object} report
 * @returns {number}
 */
function resolveBabysitGateExit(report) {
  if (report.summary.unresolvedCount > 0) return EXIT_UNRESOLVED;
  if (report.primaryLifecycleBlocksMerge) {
    const phase = report.primaryLifecycle?.phase;
    if (
      phase === 'missing' ||
      phase === 'config_blocked' ||
      (phase === 'in_progress' && report.timedOut) ||
      phase === 'unknown_marker_state'
    ) {
      return EXIT_PRIMARY_LIFECYCLE;
    }
  }
  const sec = report.secondaryGate;
  if (sec?.exitCode === EXIT_SECONDARY_BLOCKED) return EXIT_SECONDARY_BLOCKED;
  if (sec?.exitCode === EXIT_SECONDARY_PENDING) return EXIT_SECONDARY_PENDING;
  if (sec && sec.pass === false) return EXIT_SECONDARY_PENDING;
  if (report.copilotQuiescence?.active) return EXIT_COPILOT_QUIESCENCE;
  if (report.mergeReady) return 0;
  if (report.primaryLifecycleBlocksMerge) return EXIT_PRIMARY_LIFECYCLE;
  if (report.copilotUnavailable || report.cursorUnavailable) return EXIT_COPILOT_UNAVAILABLE;
  return EXIT_COPILOT_UNAVAILABLE;
}

function resolveBabysitWaitExit(report) {
  if (report.primaryLifecycleBlocksMerge) {
    const phase = report.primaryLifecycle?.phase;
    if (
      phase === 'missing' ||
      phase === 'config_blocked' ||
      (phase === 'in_progress' && report.timedOut)
    ) {
      return EXIT_PRIMARY_LIFECYCLE;
    }
  }
  if (report.copilotUnavailable || report.cursorUnavailable) return EXIT_COPILOT_UNAVAILABLE;
  return 0;
}

module.exports = {
  EXIT_UNRESOLVED,
  EXIT_COPILOT_UNAVAILABLE,
  EXIT_SECONDARY_PENDING,
  EXIT_SECONDARY_BLOCKED,
  EXIT_COPILOT_QUIESCENCE,
  EXIT_PRIMARY_LIFECYCLE,
  resolveBabysitGateExit,
  resolveBabysitWaitExit,
};
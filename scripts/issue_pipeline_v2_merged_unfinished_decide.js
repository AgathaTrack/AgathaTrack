'use strict';

const { respectMergedUnfinishedOwnerClear } = require('./issue_pipeline_v2_holds');

const HOUR = 60 * 60 * 1000;

/**
 * Hand-driven delivery merged into `main` with incomplete DoD: stall after closeout quiet (Spec E).
 * Does not launch agents. Returns a decision action or null when not applicable.
 */
function decideMergedUnfinishedHandDriven(facts, config, { none, setBlocked, stalledDetail }) {
  const delivery = facts.delivery || {};
  if (!delivery.mergedNotFinished || delivery.engineLaunched || delivery.busy || facts.shipLeaseFresh) {
    return null;
  }
  if (delivery.lastActivityAt == null || !Number.isFinite(delivery.lastActivityAt)) {
    return null;
  }
  const closeoutHours = config.limits.closeoutHours ?? 2;
  const closeoutQuiet = facts.now - delivery.lastActivityAt >= closeoutHours * HOUR;
  if (!closeoutQuiet) {
    return none('progress.closeout-wait');
  }
  if (
    respectMergedUnfinishedOwnerClear({
      blocked: facts.blocked,
      holds: facts.holds,
      alertPr: facts.mergedUnfinishedAlertPr,
    })
  ) {
    return none('progress.merged-unfinished-owner-cleared');
  }
  const pr = delivery.mergedPrNumbers?.at(-1) ?? null;
  const detail = {
    ...stalledDetail(facts),
    pr,
    issueBody: facts.body,
  };
  return setBlocked('stalled', 'progress.merged-unfinished', detail);
}

module.exports = { decideMergedUnfinishedHandDriven };
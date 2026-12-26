'use strict';

const { respectMergedUnfinishedOwnerClear, launchBackoffMs } = require('./issue_pipeline_v2_holds');

const MIN = 60000;
const HOUR = 60 * MIN;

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

function decideMergedCloseout(facts, config, { none, setBlocked, stalledDetail, backoffDelayMs, launchableAgents, pickAgent, noAgent }) {
  const delivery = facts.delivery || {};
  if (!delivery.mergedNotFinished || !delivery.engineLaunched) {
    return null;
  }
  const closeoutHours = config.limits.closeoutHours ?? 2;
  const closeoutQuiet =
    delivery.lastActivityAt != null && facts.now - delivery.lastActivityAt >= closeoutHours * HOUR;
  const launch = facts.launch || {};
  const runInFlight = Boolean(
    launch.runId && facts.now - launch.startedAt < config.limits.ackWindowMin * MIN,
  );
  const inactive =
    delivery.lastActivityAt != null &&
    facts.now - delivery.lastActivityAt >= config.limits.stalledInactivityHours * HOUR;
  if (delivery.closeoutOkForMerge) {
    if (delivery.busy && !inactive) {
      return none('progress.working');
    }
    if (delivery.busy && inactive) {
      return setBlocked('stalled', 'progress.stalled', stalledDetail(facts));
    }
    if (!closeoutQuiet) {
      return none('progress.closeout-done-wait');
    }
    return setBlocked('stalled', 'progress.stalled', stalledDetail(facts));
  }
  if (!delivery.closeoutMarkerForMerge && !closeoutQuiet) {
    return none('progress.closeout-wait');
  }
  if (runInFlight) {
    return none('progress.working');
  }
  const failedCloseouts = delivery.failedCloseouts || 0;
  if (failedCloseouts > config.limits.launchBackoffMin.length) {
    return setBlocked('launch-failed', 'progress.closeout-failed');
  }
  if (
    failedCloseouts > 0 &&
    facts.now - delivery.lastCloseoutFailureAt < backoffDelayMs(failedCloseouts, config)
  ) {
    return none('progress.backoff');
  }
  if (closeoutQuiet || failedCloseouts > 0) {
    if (delivery.busy && !inactive) {
      return none('progress.working');
    }
    const method = facts.deliveryMethod || 'PR';
    const capable = launchableAgents(config, method);
    if (capable.length === 0) {
      return noAgent('progress.no-launchable-agent');
    }
    return {
      type: 'launch',
      agent: pickAgent(capable, facts),
      method,
      purpose: 'closeout',
      mergeSha: delivery.lastMergeSha,
      row: 'progress.closeout',
    };
  }
  return none('progress.closeout-wait');
}

function decideCloseout(facts, config, { none, setBlocked, setStage, noAgent, launchableAgents, pickAgent, umbrellaBlocked, umbrellaWait }) {
  const closeout = facts.closeout;
  if (!closeout) return null;
  if (!closeout.authorized) {
    const closeoutHours = config.limits.closeoutHours ?? 2;
    const quietMs = closeoutHours * 60 * MIN;
    const activity = facts.now - (facts.delivery.lastActivityAt ?? facts.now);
    if (activity < quietMs) {
      return none('progress.closeout-wait');
    }
    const pr = closeout.pr;
    const alertPrs = facts.closeoutUnauthorizedAlertPrs;
    if (
      pr != null &&
      alertPrs?.has(Number(pr)) &&
      facts.blocked === 'stalled' &&
      facts.holds?.hold?.row === 'progress.closeout-unauthorized'
    ) {
      return none('progress.closeout-unauthorized');
    }
    return setBlocked('stalled', 'progress.closeout-unauthorized', {
      pr,
      reason:
        'The merged PR is not authorized for engine close-out (for example a hand merge, or a fix PR merged without auto-babysit+ and without matching the relaunched delivery worker author).',
      remedy:
        'Let the engine tick after a successful acceptance relaunch and an authorized worker merge, or apply the owner ship-closeout-adoption path on the issue, then clear the hold when authority is restored.',
    });
  }
  if (facts.unlinkedBabysitOpenPrs || closeout.running) return none('progress.closeout-working');

  const { rows, results, mergeSha, hash, pr } = closeout;
  const quietMs = (config.limits.closeoutHours ?? 2) * 60 * MIN;
  const inactiveMs = config.limits.stalledInactivityHours * 60 * MIN;
  const activity = facts.now - (facts.delivery.lastActivityAt ?? facts.now);
  // `busy` extends the wait to the stalled window only while a run may still be working: a handed-off
  // run has ended, so its leftover `busy` waits `closeoutHours` like any quiet merge (PIPE-V2-D-HANDOFF-002, #3136).
  const authorizedStaleBusy =
    closeout.authorized && facts.delivery.dodComplete && activity >= quietMs;
  const liveBusy = facts.delivery.busy && !closeout.workerHandedOff && !authorizedStaleBusy;
  if (!closeout.last && !closeout.workerExited
    && activity < (liveBusy ? Math.max(quietMs, inactiveMs) : quietMs)) {
    return none('progress.closeout-wait');
  }

  if (closeout.last?.kind === 'launch-failed') {
    const attempts = closeout.last.repair ? closeout.repairAttempts : closeout.verificationAttempts;
    if (facts.now - closeout.last.at < launchBackoffMs(attempts, config)) return none('progress.closeout-backoff');
  }

  const body = closeout.body;
  const progress = body !== facts.body ? { closeout: { mergeSha, pr, body } } : {};
  if (rows && results.length === rows && results.every((row) => row.status === 'met')) {
    if (umbrellaBlocked(facts)) {
      return progress.closeout ? { type: 'closeout-body', row: 'progress.closeout-evidence', ...progress }
        : umbrellaWait('progress.umbrella-waiting', facts);
    }
    return {
      ...setStage('In Main', 'progress.finished'),
      closeout: { mergeSha, pr, body, delivered: closeout.delivered },
    };
  }

  const unresolved = results.filter((row) => row.status !== 'met');
  const decision = unresolved.some((row) => row.status === 'decision');
  const missing = (unresolved.length ? unresolved.map((row) => `${row.text} (${row.evidence})`)
    : closeout.rowText).join('; ').slice(0, 1000);
  const detail = { pr, missing: missing.replace(/[<>]/g, ''), closeout: true };
  if (!rows || decision) return {
    ...setBlocked('decision', 'progress.closeout-decision', {
      ...detail, missing: detail.missing || 'Definition of Done has no delivery checkbox rows',
    }),
    ...progress,
  };

  if (closeout.repairForMerge) {
    return setBlocked('stalled', 'progress.closeout-repair-exhausted', {
      ...detail, missing: detail.missing || 'Repair worker exited without a new linked merge',
    });
  }
  const repair = unresolved.some((row) => row.status === 'missing');
  const exhausted = repair ? closeout.repairsStarted >= 2 || closeout.repairAttempts >= 3 : closeout.verificationAttempts >= 3;
  if (exhausted) return { ...setBlocked('stalled', 'progress.closeout-exhausted', detail), ...progress };

  const agents = launchableAgents(config, 'PR');
  if (!agents.length) return noAgent('progress.closeout-no-agent');
  return {
    type: 'closeout-launch', row: repair ? 'progress.closeout-repair' : 'progress.closeout',
    agent: pickAgent(agents, facts), method: 'PR', mergeSha, closeoutScope: { hash, repair, pr, mergeSha }, ...progress,
  };
}

module.exports = { decideMergedUnfinishedHandDriven, decideMergedCloseout, decideCloseout };
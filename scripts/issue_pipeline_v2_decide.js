'use strict';

/**
 * Pipeline v2 decision function (#2385): `decide(facts, config)` is pure. It returns one action
 * descriptor per issue per tick, or `{ type: 'none', reason }`. Readers build `facts`; adapters
 * apply the action. Nothing here touches GitHub.
 *
 * facts (all optional fields default to "nothing happened yet"):
 *   mode            'off' | 'dry-run' | 'on'
 *   now             epoch ms
 *   onBoard         issue is on the Pawpet board
 *   labels          string[]
 *   stage           raw `Stage` option name ('' when the board item has none)
 *   blocked         raw `Blocked` option name ('' when empty)
 *   humanCommentSinceBlock  a human with write access commented after `Blocked` was set
 *   escalation      an AGENTS.md escalation item was hit (agent-reported)
 *   followUp        { depth } when the issue is an intent-review follow-up
 *   bodyHash        hash of the current body
 *   lastBodyEditor  login of the last body editor, or null
 *   totalVotes      signed review verdicts since entry into In analysis + agent body edits (reactions are not votes)
 *   roundRobinAfter id last assigned on the board (newest v2:launch, then earlier picks this tick)
 *   roundRobinOrder startable ids in config order; the ring the cursor walks
 *   spec            { requestedAt, assignedTo, timedOut[], passedBy }
 *   review          { requestedHash, requestedAt, assignedTo, timedOut[], votes[{login,vote,hash}] }
 *   wip             In progress issues the engine launched (hand-driven and manual-only excluded)
 *   deliveryMethod  'PR' | 'light-plan' | 'execute-plan'
 *   launch          { runId, startedAt, busy, failures, lastFailureAt, confirmedDeliveryLaunch }
 *   delivery        { busy, dodComplete, openLinkedPrs, mergedIntoMain, lastActivityAt, resumed }
 *   reviewDebtSince epoch ms of the oldest unresolved review thread or pending Copilot request on a labeled auto-babysit PR (#2672)
 *   intentReview    { requested }
 *   prAuthors       logins that authored the issue's linked PRs
 *   uatContainsLatestMerge, prodContainsLatestMerge   booleans
 */

const { missionGuard } = require('./issue_pipeline_mission');
const { launchableAgents, resolveAgent, nextInLine, startableIds, reviewPoolIds } = require('./issue_pipeline_v2_config');
const { progressStallMissing } = require('./issue_pipeline_v2_release');
const { aatGateOn, acceptanceInMain, acceptanceInProgress, pathsWaiveBinds } = require('./issue_pipeline_v2_acceptance');
const { launchAllowedByGoLabel, actionRequiresLaunchScope } = require('./lib/pipeline_v2_scope');
const { decideRound, cursorLastUsed } = require('./issue_pipeline_v2_rounds');
const {
  decideEngineHold,
  holdCleared,
  launchBackoffMs,
} = require('./issue_pipeline_v2_holds');
const { decideMergedUnfinishedHandDriven: decideMergedUnfinishedHandDrivenImpl } = require('./issue_pipeline_v2_merged_unfinished_decide');
const duplicateDelivery = require('./issue_pipeline_v2_duplicate_delivery');
const { launchEndedWithoutDelivery } = require('./lib/pipeline_launch_runner_status');

function deliveryRunBlocksBabysitFallback(launch, facts) {
  if (!launch?.runId) {
    return false;
  }
  if (launchEndedWithoutDelivery(facts)) {
    return false;
  }
  if (launch.runnerState === 'failed' || launch.runnerState === 'finished') {
    return false;
  }
  return true;
}
const {
  PIPELINE_AUTHORS,
  duplicateDeliveryGroups,
  duplicateGroupsNeedHumanHold,
  umbrellaChildDeliveryInFlight,
} = duplicateDelivery;

const STAGES = [
  'Backlog',
  'To do',
  'In analysis',
  'Ready',
  'In progress',
  'In Main',
  'In UAT',
  'Done',
];

const MIN = 60 * 1000;
/** A `busy` doorbell holds a pickup for this many review timeouts, then the pickup moves on. */
const BUSY_HOLD_TIMEOUTS = 2;
const HOUR = 60 * MIN;

/** Canonical stage name; empty reads as Backlog; unknown names return null. */
const BEFORE_MAIN_STAGES = new Set(['Backlog', 'To do', 'In analysis', 'Ready', 'In progress']);

function canonicalStage(raw) {
  const text = String(raw || '').trim().toLowerCase();
  if (!text) {
    return 'Backlog';
  }
  return STAGES.find((stage) => stage.toLowerCase() === text) || null;
}

/**
 * The agent a wake rings. The holder is used only when the engine can start them. Otherwise the
 * next startable agent in the round robin, or null when none is startable.
 */
function wakePoolForStage(stage, config) {
  return stage === 'To do' || stage === 'In analysis' ? reviewPoolIds(config) : startableIds(config);
}

function wakeAgent(facts, stage, config) {
  const holder =
    stage === 'To do' ? facts.spec?.assignedTo : stage === 'In analysis' ? facts.review?.assignedTo : null;
  const startable = wakePoolForStage(stage, config);
  const timedOut = new Set(
    stage === 'To do'
      ? facts.spec?.timedOut || []
      : stage === 'In analysis'
        ? facts.review?.timedOut || []
        : [],
  );
  if (holder && startable.includes(holder) && !timedOut.has(holder)) {
    return holder;
  }
  const remaining = startable.filter((id) => !timedOut.has(id));
  return pickAgent(remaining.length > 0 ? remaining : startable, facts);
}

function factsForBlockedWakeTimeout({ facts, stage, heldId, humanCommentAt, config }) {
  const timeoutMs = config.limits.reviewTimeoutMin * MIN;
  const pastPickup = humanCommentAt && facts.now - humanCommentAt >= timeoutMs;
  if (!pastPickup || !heldId || !(facts.labels || []).includes('queued')) {
    return facts;
  }
  if (stage === 'To do') {
    return {
      ...facts,
      spec: {
        ...(facts.spec || {}),
        assignedTo: heldId,
        timedOut: [...new Set([...(facts.spec?.timedOut || []), heldId])],
      },
    };
  }
  if (stage === 'In analysis') {
    return {
      ...facts,
      review: {
        ...(facts.review || {}),
        assignedTo: heldId,
        timedOut: [...new Set([...(facts.review?.timedOut || []), heldId])],
      },
    };
  }
  return facts;
}

function none(reason) {
  return { type: 'none', reason };
}

/** No agent can take the work: a board-level error in the run summary, never a flag on the issue. */
function noAgent(row) {
  return { type: 'none', reason: row, boardError: true };
}

function setStage(to, row, extra = {}) {
  return { type: 'set-stage', to, row, ...extra };
}

function setBlocked(reason, row, detail) {
  const action = { type: 'set-blocked', reason, row };
  if (detail != null) {
    action.detail = detail;
  }
  return action;
}

/** Next startable id after the board cursor. Candidates stay in config order. */
function pickAgent(candidates, facts) {
  return nextInLine(candidates, facts.roundRobinAfter, facts.roundRobinOrder || candidates);
}

/** Retry a doorbell deferred at Claude runner cap; never over an active `busy` hold. */
function runnerQueuedRetry({ facts, config, stage, rowPrefix, assignedTo, requestedAt, allowed }) {
  const timeoutMs = config.limits.reviewTimeoutMin * MIN;
  const labels = facts.labels || [];
  // `allowed` is the caller's pool: the tier-a review pool for spec and review, every startable id for intent review.
  const startable = new Set(allowed);
  const withinPickupTimeout = requestedAt && facts.now - requestedAt < timeoutMs;
  if (
    labels.includes('queued') &&
    !labels.includes('busy') &&
    assignedTo &&
    startable.has(assignedTo) &&
    withinPickupTimeout
  ) {
    return {
      type: 'ring-doorbell',
      agent: assignedTo,
      stage,
      row: `${rowPrefix}.runner-queued`,
    };
  }
  return null;
}

/**
 * Next step once the spec holder is out. `usedUp` are the agents whose attempt is spent. A launch that failed spends
 * nothing (PIPE-V2-D-REV6-003): an agent not yet asked is rung at once; otherwise one whose launch failed is rung
 * again after `limits.launchBackoffMin`, and past that list the issue is `launch-failed`.
 */
function nextSpecPickup({ state, eligible, usedUp, facts, config, stage, rowPrefix, extra, row }) {
  const failures = state.launchFailures || [];
  const pool = eligible.filter((id) => !usedUp.has(id));
  if (pool.length === 0) {
    return setBlocked('stalled', `${rowPrefix}.stalled`);
  }
  const failedIds = new Set(failures.map((failure) => failure.type));
  let candidates = pool.filter((id) => !failedIds.has(id));
  if (candidates.length === 0) {
    const latest = failures.at(-1);
    if (failures.length > config.limits.launchBackoffMin.length) {
      return setBlocked('launch-failed', `${rowPrefix}.launch-failed`);
    }
    if (facts.now - latest.at < launchBackoffMs(failures.length, config)) {
      return none(`${rowPrefix}.launch-backoff`);
    }
    const others = pool.filter((id) => id !== latest.type);
    candidates = others.length > 0 ? others : pool;
  }
  return { type: 'reassign', stage, agent: pickAgent(candidates, facts), ...extra, row };
}

/** Timeout step for spec pickup. `eligible` is the startable pool for this request. */
function pickupTimeout({ state, eligible, facts, config, stage, rowPrefix }) {
  const timeoutMs = config.limits.reviewTimeoutMin * MIN;
  const startable = new Set(reviewPoolIds(config));
  const queuedRetry = runnerQueuedRetry({
    facts,
    config,
    stage,
    rowPrefix,
    assignedTo: state.assignedTo,
    requestedAt: state.requestedAt,
    allowed: startable,
  });
  if (queuedRetry) {
    return queuedRetry;
  }
  const held = state.assignedTo;
  const asked = new Set([...(state.timedOut || []), ...(held ? [held] : [])]);
  const neverStarted = new Set(state.neverStarted || []);
  const next = (failureClass) =>
    nextSpecPickup({
      state,
      eligible,
      usedUp: new Set([...asked].filter((id) => !neverStarted.has(id))),
      facts,
      config,
      stage,
      rowPrefix,
      extra: held ? { attempts: asked.size, failureClass } : {},
      row: held ? `${rowPrefix}.reassign` : `${rowPrefix}.assign`,
    });
  if (held && (state.ringFailed || neverStarted.has(held))) {
    return next('ring-failed');
  }
  // No assignee yet, or the assignee is not one the engine can start: pick now. Waiting out
  // reviewTimeoutMin for pawpet-claude is the churn this interim fix exists to stop.
  if (!held || !startable.has(held)) {
    return next('not-startable');
  }
  if (facts.now - state.requestedAt < timeoutMs) {
    return none(`${rowPrefix}.waiting`);
  }
  // Doorbell runs mark the issue `busy`; do not ring a second agent until that work finishes.
  // A doorbell run that ends without a vote never clears `busy` (the engine clears it only on a
  // stage advance or a Blocked write), so the hold lasts one extra timeout at most (soak-6, #2485).
  if ((facts.labels || []).includes('busy') && facts.now - state.requestedAt < BUSY_HOLD_TIMEOUTS * timeoutMs) {
    return none(`${rowPrefix}.waiting-busy`);
  }
  return next('timeout');
}

function decideToDo(facts, config) {
  const spec = facts.spec || {};
  if (spec.passedBy) {
    return setStage('In analysis', 'todo.dor-pass', { evidence: { passedBy: spec.passedBy } });
  }
  const logins = reviewPoolIds(config);
  if (!spec.requestedAt) {
    return {
      type: 'request-spec',
      agent: pickAgent(logins, facts),
      row: 'todo.request',
    };
  }
  return pickupTimeout({
    state: spec,
    eligible: logins,
    facts,
    config,
    stage: 'To do',
    rowPrefix: 'todo',
  });
}

/** Translate a round-model action into the action the apply path writes. */
function toLiveAction(plan, facts) {
  if (plan.type === 'request-round') {
    const round = { round: plan.round, tier: plan.tier, fallback: plan.fallback };
    if (plan.attempt === 1) {
      return { type: 'request-review', hash: plan.hash, agent: plan.agent, row: plan.row, ...round };
    }
    return {
      type: 'reassign',
      stage: 'In analysis',
      agent: plan.agent,
      attempts: plan.attempt - 1,
      failureClass: plan.failureClass,
      row: plan.row,
      ...round,
    };
  }
  if (plan.type === 'set-stage') {
    return setStage(plan.to, plan.row, { evidence: plan.evidence });
  }
  if (plan.type === 'set-blocked') {
    return setBlocked(plan.reason, plan.row);
  }
  return none(plan.reason);
}

/**
 * In analysis is decided by the round model (PIPE-V2-D-REV3-002 to 005). The live action is the plan,
 * so a verified green from another run converges, and a silent or failed holder is reassigned.
 */
/**
 * A doorbell deferred at the runner cap (`queued`) has not started, so it is not a failed attempt: the same
 * holder is rung again while the pickup is inside its timeout. `busy` means a run is already in flight.
 */
function queuedRetry(facts, config, timeoutMs) {
  const review = facts.review || {};
  const labels = facts.labels || [];
  const pool = new Set(reviewPoolIds(config));
  const inside = review.requestedAt && facts.now - review.requestedAt < timeoutMs;
  if (
    labels.includes('queued') &&
    !labels.includes('busy') &&
    review.assignedTo &&
    pool.has(review.assignedTo) &&
    review.requestedHash === facts.bodyHash &&
    inside
  ) {
    return { type: 'ring-doorbell', agent: review.assignedTo, stage: 'In analysis', row: 'analysis.runner-queued' };
  }
  return null;
}

function decideInAnalysis(facts, config) {
  const timeoutMs = config.limits.reviewTimeoutMin * MIN;
  const retry = queuedRetry(facts, config, timeoutMs);
  if (retry) return retry;
  const plan = decideRound({
    bodyHash: facts.bodyHash,
    rounds: facts.rounds || [],
    now: facts.now,
    lastUsed: cursorLastUsed(facts.roundRobinOrder || startableIds(config), facts.roundRobinAfter),
    config,
    silenceMs: (facts.labels || []).includes('busy') ? BUSY_HOLD_TIMEOUTS * timeoutMs : timeoutMs,
    holderFailed: Boolean(facts.review?.ringFailed),
    bodyAuthor: facts.roundPlan?.bodyProvenance ?? null,
  });
  return toLiveAction(plan, facts);
}

const backoffDelayMs = launchBackoffMs;

function decideReady(facts, config) {
  const launch = facts.launch || {};
  const failures = launch.failures || 0;
  // An issue started by /analyse-issue carries `analyse-only` and stops at Ready. Any tick reaches this row
  // (a board tick woken by a label or an agent comment does not carry the analyse mission), so the label
  // is what holds it. Removing the label, a human decision, lets the general pipeline launch delivery.
  // Owner `/ship-issue` pre-authorises delivery while `analyse-only` is still present (PIPE-V2-D-SHIP-006).
  const labelsNorm = (facts.labels || []).map((label) => String(label).trim().toLowerCase());
  const analyseOnly = labelsNorm.includes('analyse-only');
  const shipIssue = labelsNorm.includes('ship-issue');
  if (analyseOnly && !shipIssue) {
    return { type: 'none', reason: 'mission-analyse-complete', row: 'mission.analyse.complete' };
  }
  // Ready → In progress only after a confirmed engine delivery handoff (`busy` plus a launch or
  // launch-pending record). Orchestrator `busy`, spec doorbells, or a missing launch record must not promote.
  if (launch.confirmedDeliveryLaunch) {
    return setStage('In progress', 'ready.launched', { evidence: { runId: launch.runId || null } });
  }
  // `busy` without a confirmed delivery launch still blocks a second launch.
  if (launch.busy) {
    return none('ready.busy-without-confirmed-launch');
  }
  if (facts.deliveryProgrammeMismatch) {
    return setBlocked('question', 'ready.method-programme-mismatch');
  }
  const ownerApprovedDelivery = (facts.labels || []).some(
    (label) => String(label).trim().toLowerCase() === 'owner-approved-delivery',
  );
  if (launch.riskyScopePreflight && !ownerApprovedDelivery) {
    return setBlocked('sensitive', 'ready.risky-scope');
  }
  if (facts.deliveryMethod === 'execute-plan') {
    return setBlocked('decision', 'ready.method-owner-only');
  }
  if (launch.runId && facts.now - launch.startedAt < config.limits.ackWindowMin * MIN) {
    return none('ready.waiting-ack');
  }
  // A run without `busy` after the acknowledge window counts as one failed start.
  const failed = launch.runId ? failures + 1 : failures;
  if (failed > config.limits.launchBackoffMin.length) {
    return setBlocked('launch-failed', 'ready.launch-failed');
  }
  if (facts.wip >= config.limits.wip) {
    return none('ready.queued');
  }
  if (failed > 0) {
    const failedAt = launch.runId
      ? launch.startedAt + config.limits.ackWindowMin * MIN
      : launch.lastFailureAt;
    if (facts.now - failedAt < backoffDelayMs(failed, config)) {
      return none('ready.backoff');
    }
  }
  const capable = launchableAgents(config, facts.deliveryMethod);
  if (capable.length === 0) {
    return noAgent('ready.no-capable-agent');
  }
  return {
    type: 'launch',
    agent: pickAgent(capable, facts),
    method: facts.deliveryMethod,
    attempts: failed,
    row: 'ready.launch',
  };
}

function stalledDetail(facts) {
  const delivery = facts.delivery || {};
  return {
    delivery,
    linkedPrs: facts.linkedPrs,
    resumedExitSilent: delivery.resumedExitSilent,
    missing: progressStallMissing(delivery),
  };
}

function decideInProgress(facts, config) {
  const held = acceptanceInProgress(facts, config);
  if (held) return held;
  const verifiedCloseout = require('./issue_pipeline_v2_merged_unfinished_decide').decideCloseout(facts, config, {
    none, setBlocked, setStage, noAgent, launchableAgents, pickAgent, umbrellaBlocked, umbrellaWait,
  });
  if (verifiedCloseout) return verifiedCloseout;
  const delivery = facts.delivery || {};
  const finished =
    delivery.dodComplete &&
    (delivery.openLinkedPrs || 0) === 0 &&
    (delivery.mergedIntoMain || 0) >= 1 &&
    !delivery.busy;
  if (finished && umbrellaBlocked(facts)) {
    return umbrellaWait('progress.umbrella-waiting', facts);
  }
  if (finished) {
    return setStage(
      'In Main',
      'progress.finished',
      aatGateOn(facts, config) ? {} : { then: ['request-intent-review'] },
    );
  }
  const graceMin = config.limits.busyReleaseGraceMin ?? 30;
  const releasedAt = delivery.busyReleasedAt;
  if (
    !delivery.busy &&
    releasedAt != null &&
    Number.isFinite(releasedAt) &&
    facts.now - releasedAt < graceMin * MIN
  ) {
    return none('progress.busy-grace');
  }
  // D6: the engine-launched run is the one driver (Method: PR only). Two open pipeline PRs on one base is a human call.
  const duplicates =
    (facts.deliveryMethod || 'PR') === 'PR' && delivery.engineLaunched
      ? duplicateDeliveryGroups(facts)
      : [];
  if (duplicates.length > 0 && duplicateGroupsNeedHumanHold(facts, duplicates)) {
    return setBlocked('question', 'progress.duplicate-delivery', { duplicates });
  }
  if (umbrellaChildDeliveryInFlight(facts) && !delivery.busy) {
    return none('progress.umbrella-child-delivery');
  }
  const closeout = require('./issue_pipeline_v2_merged_unfinished_decide').decideMergedCloseout(facts, config, { none, setBlocked, stalledDetail, backoffDelayMs, launchableAgents, pickAgent, noAgent });
  if (closeout) {
    return closeout;
  }
  const mergedUnfinishedHand = decideMergedUnfinishedHandDrivenImpl(facts, config, {
    none,
    setBlocked,
    stalledDetail,
  });
  if (mergedUnfinishedHand) {
    return mergedUnfinishedHand;
  }
  const launch = facts.launch || {};
  const runInAckWindow = launch.runId && facts.now - launch.startedAt < config.limits.ackWindowMin * MIN;
  const handoffResumeMin = (config.limits.handoffResumeMin ?? 30) * MIN;
  const handoffQuiet =
    delivery.lastDoneHandoffAt != null &&
    (delivery.openLinkedPrs || 0) === 0 &&
    (facts.babysitOpenPrs || 0) === 0 &&
    (facts.unlinkedBabysitOpenPrs || 0) === 0 &&
    !runInAckWindow &&
    facts.now - delivery.lastDoneHandoffAt >= handoffResumeMin;
  const inactive =
    delivery.lastActivityAt != null &&
    facts.now - delivery.lastActivityAt >= config.limits.stalledInactivityHours * HOUR;
  const runEndedDead = launchEndedWithoutDelivery(facts);
  if (!delivery.busy || inactive || handoffQuiet || runEndedDead) {
    if (!delivery.engineLaunched) {
      return none('progress.hand-driven'); // not started by the engine, so not the engine's to restart
    }
    if (delivery.resumed) {
      return setBlocked('stalled', 'progress.stalled', stalledDetail(facts));
    }
    // A resume that could not start is an infrastructure fault: it is retried on the launch backoff.
    const failedResumes = delivery.failedResumes || 0;
    if (failedResumes > config.limits.launchBackoffMin.length) {
      return setBlocked('launch-failed', 'progress.resume-failed');
    }
    if (failedResumes > 0 && facts.now - delivery.lastResumeFailureAt < backoffDelayMs(failedResumes, config)) {
      return none('progress.backoff');
    }
    const method = facts.deliveryMethod || 'PR';
    const capable = launchableAgents(config, method);
    return capable.length === 0
      ? noAgent('progress.no-launchable-agent')
      : {
          type: 'resume',
          agent: pickAgent(capable, facts),
          method,
          row: runEndedDead ? 'progress.run-failed' : 'progress.resume',
        };
  }
  const babysitHours = config.limits.babysitFallbackHours ?? 4;
  const babysitStale =
    delivery.lastActivityAt != null && facts.now - delivery.lastActivityAt >= babysitHours * HOUR;
  const unlinkedOpen = (facts.unlinkedBabysitOpenPrs || 0) > 0;
  if (
    (facts.deliveryMethod || 'PR') === 'PR' &&
    delivery.busy &&
    (delivery.openLinkedPrs || 0) === 0 &&
    unlinkedOpen &&
    !deliveryRunBlocksBabysitFallback(launch, facts) &&
    babysitStale
  ) {
    const capable = launchableAgents(config, 'PR').filter(
      (id) => resolveAgent(config, id)?.runner === 'claude',
    );
    if (capable.length === 0) {
      return noAgent('progress.babysit-no-agent');
    }
    return {
      type: 'launch',
      agent: pickAgent(capable, facts),
      method: 'PR',
      purpose: 'babysit',
      stage: 'babysit',
      row: 'progress.babysit-unlinked',
    };
  }
  if (
    (facts.deliveryMethod || 'PR') === 'PR' &&
    delivery.busy &&
    (delivery.openLinkedPrs || 0) > 0 &&
    (facts.babysitOpenPrs || 0) > 0 &&
    !deliveryRunBlocksBabysitFallback(launch, facts) &&
    babysitStale &&
    !facts.shipLeaseFresh
  ) {
    const capable = launchableAgents(config, 'PR').filter(
      (id) => resolveAgent(config, id)?.runner === 'claude',
    );
    if (capable.length === 0) {
      return noAgent('progress.babysit-no-agent');
    }
    return {
      type: 'launch',
      agent: pickAgent(capable, facts),
      method: 'PR',
      purpose: 'babysit',
      stage: 'babysit',
      row: 'progress.babysit-fallback',
    };
  }
  // #2672: review debt (unresolved thread or pending Copilot review) that has aged past the same
  // threshold rings babysit even when the PR is not idle. Same guards as the idle row.
  const reviewDebtStale =
    facts.reviewDebtSince != null && facts.now - facts.reviewDebtSince >= babysitHours * HOUR;
  if (
    (facts.deliveryMethod || 'PR') === 'PR' &&
    delivery.busy &&
    (delivery.openLinkedPrs || 0) > 0 &&
    (facts.babysitOpenPrs || 0) > 0 &&
    !deliveryRunBlocksBabysitFallback(launch, facts) &&
    reviewDebtStale &&
    !facts.shipLeaseFresh
  ) {
    const capable = launchableAgents(config, 'PR').filter(
      (id) => resolveAgent(config, id)?.runner === 'claude',
    );
    if (capable.length === 0) {
      return noAgent('progress.babysit-no-agent');
    }
    return {
      type: 'launch',
      agent: pickAgent(capable, facts),
      method: 'PR',
      purpose: 'babysit',
      stage: 'babysit',
      row: 'progress.babysit-review-debt',
    };
  }
  return none('progress.working');
}

/** PIPE-UMB-D-001: an umbrella waits while any sub-issue is still short of In Main. */
function umbrellaBlocked(facts) {
  return (facts.umbrella?.blockers || []).length > 0;
}

function umbrellaWait(reason, facts) {
  return { type: 'none', reason, blockers: facts.umbrella.blockers };
}

function decideInMain(facts, config) {
  // First, so no acceptance run or intent review starts for an umbrella whose sub-issues are not done.
  if (umbrellaBlocked(facts)) return umbrellaWait('main.umbrella-waiting', facts);
  const sha = facts.delivery?.lastMergeSha;
  const acceptance = String(facts.acceptance || '').trim().toLowerCase();
  const pathsSkipped = aatGateOn(facts, config)
    && sha
    && acceptance === 'skipped'
    && pathsWaiveBinds(facts.aat || { waives: [] }, sha);
  if (aatGateOn(facts, config) && !pathsSkipped) {
    const acceptanceAction = acceptanceInMain(facts, config);
    if (launchAllowedByGoLabel({ labels: facts.labels || [], mode: facts.mode })) {
      return acceptanceAction;
    }
    // Without `go` a launch-only acceptance action is dry-run and never recorded, and the issue must not
    // finish before acceptance. Verdict-driven and write-only actions (fail, reset, waive, pass) still apply.
    if (actionRequiresLaunchScope(acceptanceAction)) {
      return none('main.acceptance-waits-go');
    }
    return acceptanceAction;
  }
  // An issue moved to In Main by hand may have no linked PR merged into `main`. There is then no
  // merge to review or to find in a deploy, and a request could never be satisfied: it would repeat
  // on every tick. Wait until a merge exists.
  if (!facts.delivery?.lastMergeSha) {
    return none('main.no-merge');
  }
  if (facts.intentReview?.requested) {
    const intentRetry = runnerQueuedRetry({
      facts,
      config,
      stage: 'In Main',
      rowPrefix: 'main.intent',
      assignedTo: facts.intentReview.agent,
      requestedAt: facts.intentReview.requestedAt,
      allowed: startableIds(config),
    });
    if (intentRetry) {
      return intentRetry;
    }
  } else if (launchAllowedByGoLabel({ labels: facts.labels || [], mode: facts.mode })) {
    const startable = startableIds(config);
    const deliverer = facts.deliveryLaunchAgentId || null;
    const independent = deliverer ? startable.filter((id) => id !== deliverer) : startable;
    const pool = independent.length > 0 ? independent : startable;
    if (pool.length > 0) {
      return { type: 'request-intent-review', agent: pickAgent(pool, facts), row: 'main.intent-request' };
    }
    // Intent review is non-gating; still evaluate UAT when nobody is startable for a ring.
  }
  // Without `go` the request is a launch and is dry-run, so no marker is ever written and the same request
  // would repeat on every tick. Skip it here and evaluate the finishing transition below.
  if (facts.uatContainsLatestMerge) {
    return setStage('In UAT', 'main.uat');
  }
  return none('main.waiting-uat');
}

function decideInUat(facts) {
  if (facts.prodContainsLatestMerge) {
    return setStage('Done', 'uat.prod', { close: true });
  }
  return none('uat.waiting-prod');
}

/**
 * One action per issue per decision. Guards first, then holds, then the stage rows.
 * @returns {{ type: string, reason?: string, row?: string }}
 */
function decide(facts, config) {
  if (!facts.mode || facts.mode === 'off') {
    return none('mode-off');
  }
  if (!facts.onBoard) {
    return none('not-on-board');
  }
  if ((facts.labels || []).includes('manual-only')) {
    return none('manual-only');
  }
  if (facts.blockedByReadError) {
    return { type: 'none', row: 'blocked-by.read-failed' };
  }
  if (facts.blockedByOpen?.length) {
    return { type: 'none', row: 'blocked-by', blockers: facts.blockedByOpen };
  }
  const stage = canonicalStage(facts.stage);
  if (stage === null) {
    return none('unknown-stage');
  }
  // Scoped missions (e.g. analyse) must not reopen closed delivery issues or release holds past Ready.
  const missionBlock = missionGuard(stage, facts.mission);
  if (missionBlock) {
    return missionBlock;
  }
  if (facts.closed) {
    // Closed while delivery was under way (a merge auto-closed it, for example): an issue must stay
    // open until Done. Once only: a second close is deliberate. `not_planned` is always deliberate.
    const underway = ['In progress', 'In Main', 'In UAT'].includes(stage);
    return underway && facts.closeReason === 'completed' && !facts.reopenedBefore
      ? { type: 'reopen', stage, row: 'closed.reopen' }
      : none('closed');
  }
  if (facts.blocked) {
    // `paused` and `sensitive` are owner holds: nothing happens, a comment wakes nobody, until the owner clears them.
    const blockedHold = String(facts.blocked).trim().toLowerCase();
    if (blockedHold === 'paused') {
      return none('blocked.paused');
    }
    if (blockedHold === 'sensitive') {
      return none('blocked.sensitive');
    }
    if (
      blockedHold === 'decision' &&
      stage === 'Ready' &&
      facts.deliveryMethod === 'execute-plan'
    ) {
      return none('blocked.method-owner-only');
    }
    // An engine hold (`stalled`, `launch-failed`) is re-evaluated on full facts and released when its cause is gone.
    const held = decideEngineHold(facts, config, decideStage);
    if (held) {
      return held;
    }
    if (facts.holds?.hold?.row?.startsWith('progress.closeout-')) return none('blocked.closeout');
    if (
      blockedHold === 'stalled' &&
      facts.holds?.hold?.row === 'progress.merged-unfinished'
    ) {
      return none('blocked.merged-unfinished');
    }
    // Otherwise only a human comment wakes a blocked issue, once per comment.
    const answered = (facts.wokenFor || []).includes(facts.humanCommentId);
    if (!(facts.humanCommentSinceBlock && !answered)) {
      return none(answered ? 'blocked.already-woken' : 'blocked');
    }
    const wakePool = wakePoolForStage(stage, config);
    const humanCommentAt = facts.humanCommentAt;
    const labels = facts.labels || [];
    if (labels.includes('queued') && labels.includes('busy')) {
      return none('blocked.waiting-busy');
    }
    const markerAssignedTo =
      stage === 'To do'
        ? facts.spec?.assignedTo
        : stage === 'In analysis'
          ? facts.review?.assignedTo
          : wakeAgent(facts, stage, config);
    const heldForQueued = markerAssignedTo || null;
    const queuedRetry = runnerQueuedRetry({
      facts,
      config,
      stage,
      rowPrefix: 'blocked',
      assignedTo: heldForQueued,
      requestedAt: humanCommentAt,
      allowed: wakePool,
    });
    if (queuedRetry) {
      return queuedRetry;
    }
    const wakeFacts = factsForBlockedWakeTimeout({ facts, stage, heldId: heldForQueued, humanCommentAt, config });
    const agent = wakeAgent(wakeFacts, stage, config);
    return agent
      ? {
          type: 'wake-stage-agent',
          stage,
          agent,
          commentId: facts.humanCommentId,
          row: 'blocked.wake',
        }
      : none('blocked.no-agent');
  }
  // A human cleared an engine hold: record the retry, so the stage's earlier attempts stop counting.
  if (holdCleared(facts)) {
    return { type: 'release-hold', by: 'human', from: facts.holds.hold.reason, row: 'blocked.cleared' };
  }
  return decideStage(facts, config);
}

/**
 * Backlog is human triage. An analyse wake moves an issue on: the engine sets To do, so the
 * `/analyse-issue` orchestrator never writes Stage (PIPE-V2-D-ANALYSE-003). A light-plan that a session
 * already started by hand moves to In progress (GITHUB-ISSUE-WORKFLOW-R-011). Everything else stays.
 */
function decideBacklog(facts) {
  if (facts.mission === 'analyse') {
    return setStage('To do', 'analyse.intake');
  }
  if (facts.lightPlanStart) {
    return setStage('In progress', `backlog.light-plan-${facts.lightPlanStart}`);
  }
  return none('stage-backlog');
}

/** The stage rows, for an issue that is not blocked (or an engine hold being re-evaluated). */
function decideStage(facts, config) {
  const stage = canonicalStage(facts.stage);
  const missionBlock = missionGuard(stage, facts.mission);
  if (missionBlock) {
    return missionBlock;
  }
  // `finish-work` recorded merged delivery (D-015): no earlier stage has work left to do.
  if (facts.deliveryRecorded && BEFORE_MAIN_STAGES.has(stage)) {
    return umbrellaBlocked(facts)
      ? umbrellaWait('delivered.umbrella-waiting', facts)
      : setStage('In Main', 'delivered.recorded');
  }
  if (!String(facts.stage || '').trim() && facts.followUp) {
    return facts.followUp.depth <= config.limits.followUpMaxDepth
      ? setStage('To do', 'followup.todo')
      : setStage('Backlog', 'followup.too-deep');
  }
  if (facts.escalation) {
    return setBlocked('decision', 'any.escalation');
  }
  switch (stage) {
    case 'Backlog':
      return decideBacklog(facts);
    case 'To do':
      return decideToDo(facts, config);
    case 'In analysis':
      return decideInAnalysis(facts, config);
    case 'Ready':
      return decideReady(facts, config);
    case 'In progress':
      return decideInProgress(facts, config);
    case 'In Main':
      return decideInMain(facts, config);
    case 'In UAT':
      return decideInUat(facts);
    default:
      return none(`stage-${stage.toLowerCase().replace(/ /g, '-')}`);
  }
}

module.exports = {
  BEFORE_MAIN_STAGES,
  STAGES,
  canonicalStage,
  decide,
  pickAgent,
  PIPELINE_AUTHORS,
  duplicateDeliveryGroups,
  duplicateGroupsNeedHumanHold,
  umbrellaChildDeliveryInFlight,
};

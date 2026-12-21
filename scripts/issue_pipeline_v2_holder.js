'use strict';

/**
 * Derived assignee (#2727, follow-up of #2696; PIPE-V2-D-2696-002). The GitHub assignee is the
 * current holder of the issue, worked out from facts the tick already read, not set on handoff and
 * cleared on a stage change. Pure: nothing here touches GitHub.
 *
 * `expectedHolder(facts, config)` returns, first match wins:
 *   1. the owner login (`limits.ownerAssignee`) on a `paused` or `sensitive` hold;
 *   2. the pool `actsAs` login of the delivery or babysit run in flight (`launch.busy`);
 *   3. the pool login of a doorbell (spec, review, intent) awaiting its verdict within the review
 *      timeout, when the engine can start that agent (the same runner gate `ring` applies);
 *   4. the pool login of a pending AAT: the newest acceptance launch has no pass or fail, and no
 *      reset, after it;
 *   otherwise `null` (nobody).
 * It returns `undefined` when the facts cannot say (`busy` without a known agent): the caller keeps
 * the assignees it has. `busy` stays authoritative for decisions; this only shows who holds it.
 *
 * `projectFacts(facts, action, applied, now)` gives the facts an action leaves behind, so apply can
 * compute the holder after its own writes. Nothing in decide reads `facts.assignees`.
 */

const { canonicalStage } = require('./issue_pipeline_v2_decide');
const { resolveAgent } = require('./issue_pipeline_v2_config');

const MIN = 60 * 1000;
const OWNER_HOLDS = new Set(['paused', 'sensitive']);
const DEFAULT_OWNER = 'KanopeeKa';
const DOORBELL_STAGES = new Set(['To do', 'In analysis', 'In Main']);

function ownerLoginOf(config) {
  return config.limits?.ownerAssignee || DEFAULT_OWNER;
}

function actsAsOf(config, agentId) {
  return resolveAgent(config, agentId)?.actsAs || agentId;
}

/** The engine can start this agent, so a doorbell rung to it starts a run (`ring` in apply). */
function startable(config, agentId) {
  const entry = resolveAgent(config, agentId);
  return Boolean(entry) && (config.launchRunners || []).includes(entry.runner);
}

/**
 * A doorbell holder while it awaits its verdict: requested, inside the timeout, not timed out, not
 * queued, and not yet answered by that agent.
 */
function awaitingDoorbell({ holder, requestedAt, timedOut, ringFailed, now, timeoutMs, config, verdicted }) {
  // A ring the engine could not start has no run behind it, so it holds nothing (#2727).
  if (ringFailed) return null;
  if (!holder || !requestedAt || now - requestedAt >= timeoutMs) return null;
  if ((timedOut || []).includes(holder) || !startable(config, holder)) return null;
  const login = actsAsOf(config, holder);
  return verdicted(login) ? null : login;
}

function doorbellHolder(facts, stage, config, now, timeoutMs) {
  if (stage === 'To do') {
    const spec = facts.spec || {};
    return awaitingDoorbell({
      holder: spec.assignedTo,
      requestedAt: spec.requestedAt,
      timedOut: spec.timedOut,
      ringFailed: spec.ringFailed,
      now,
      timeoutMs,
      config,
      verdicted: () => Boolean(spec.passedBy),
    });
  }
  if (stage === 'In analysis') {
    const review = facts.review || {};
    return awaitingDoorbell({
      holder: review.assignedTo,
      requestedAt: review.requestedAt,
      timedOut: review.timedOut,
      ringFailed: review.ringFailed,
      now,
      timeoutMs,
      config,
      verdicted: (login) =>
        (review.votes || []).some(
          (vote) => vote.login === login && (!review.requestedHash || vote.hash === review.requestedHash),
        ),
    });
  }
  if (stage === 'In Main' && facts.intentReview?.requested) {
    return awaitingDoorbell({
      holder: facts.intentReview.agent,
      requestedAt: facts.intentReview.requestedAt,
      timedOut: [],
      now,
      timeoutMs,
      config,
      verdicted: () => Boolean(facts.intentReview.doneAt),
    });
  }
  return null;
}

/** The newest AAT run (launch or relaunch) is pending: no pass, fail or reset for its merge since it started. */
function aatHolder(aat, config) {
  const runs = [...(aat?.launches || []), ...(aat?.relaunches || [])].sort((a, b) => a.createdAt - b.createdAt);
  const latest = runs.at(-1);
  if (!latest || latest.failed || !latest.agentId) return null;
  const settled = [...(aat.verdicts || []), ...(aat.resets || [])].some(
    (item) => item.sha === latest.sha && item.createdAt >= latest.createdAt,
  );
  return settled ? null : actsAsOf(config, latest.agentId);
}

/**
 * @param {object} facts   the tick's facts for one issue (see decide.js header)
 * @param {object} config  pipeline config
 * @returns {string|null|undefined} a login, `null` for nobody, or `undefined` when unknown
 */
function expectedHolder(facts = {}, config) {
  const blocked = String(facts.blocked || '').trim().toLowerCase();
  if (OWNER_HOLDS.has(blocked)) {
    return ownerLoginOf(config);
  }
  const launch = facts.launch || {};
  if (launch.busy) {
    const agent = launch.deliveryAgentId || facts.deliveryLaunchAgentId;
    return agent ? actsAsOf(config, agent) : undefined;
  }
  const now = facts.now ?? Date.now();
  const timeoutMs = (config.limits?.reviewTimeoutMin ?? 60) * MIN;
  const stage = canonicalStage(facts.stage);
  if (!(facts.labels || []).includes('queued') && DOORBELL_STAGES.has(stage)) {
    const holder = doorbellHolder(facts, stage, config, now, timeoutMs);
    if (holder) return holder;
  }
  return aatHolder(facts.aat, config);
}

const DOORBELL_LINE = /^(doorbell|doorbell-failed|runner-queued):/;

/**
 * Facts after an action, given the lines apply recorded for it (`applied`). Only what the holder
 * reads changes: the busy run, the doorbell holder of the stage, the AAT launch, the hold and the stage.
 */
function projectFacts(facts = {}, action = {}, applied = [], now = Date.now()) {
  const has = (pattern) => applied.some((line) => pattern.test(line));
  const next = { ...facts, now };
  const launch = { ...(facts.launch || {}) };
  if (has(/^(launch|resume):/)) {
    launch.busy = true;
    launch.deliveryAgentId = action.agent;
  }
  if (applied.includes('labels:busy-removed') && !has(/^(launch|resume):/)) {
    launch.busy = false;
  }
  next.launch = launch;
  if (action.type === 'aat-reset') {
    // A reset settles the newest AAT for its merge, so the post-action holder must see it (#2727).
    next.aat = {
      ...(facts.aat || { launches: [], verdicts: [], resets: [], relaunches: [] }),
      resets: [...(facts.aat?.resets || []), { sha: action.mergeSha, createdAt: now }],
    };
  }
  if (has(/^aat-(launch|relaunch)(-failed)?:/)) {
    const row = {
      sha: action.mergeSha || facts.delivery?.lastMergeSha,
      createdAt: now,
      failed: has(/^aat-(launch|relaunch)-failed:/),
      agentId: action.agent || null,
    };
    next.aat = { ...(next.aat || {}), launches: [...(next.aat?.launches || []), row] };
  }
  if (has(DOORBELL_LINE)) {
    const rung = applied.find((line) => line.startsWith('doorbell:'));
    const holder = rung ? rung.slice('doorbell:'.length) : null;
    const stage = canonicalStage(action.stage || facts.stage);
    const state = { assignedTo: holder, requestedAt: holder ? now : null };
    if (stage === 'To do') next.spec = { ...(facts.spec || {}), ...state };
    if (stage === 'In analysis') next.review = { ...(facts.review || {}), ...state };
    // A new request starts unanswered: an earlier request's done verdict does not carry over.
    if (stage === 'In Main') next.intentReview = { ...(facts.intentReview || {}), ...state, doneAt: null, requested: Boolean(holder) };
  }
  if (has(/^labels:queued-removed$/)) {
    next.labels = (facts.labels || []).filter((label) => label !== 'queued');
  }
  if (action.type === 'set-blocked') next.blocked = action.reason;
  if (action.type === 'release-hold') next.blocked = '';
  if (action.type === 'set-stage' && action.to) next.stage = action.to;
  return next;
}

module.exports = { expectedHolder, projectFacts, ownerLoginOf, actsAsOf };

'use strict';

/**
 * Decisions of the hourly Codex review watchdog (no I/O).
 * SSOT: docs/agent-efficiency/features/secondary-code-review.md (R-009, R-010)
 */

const { getSecondaryReviewConfig } = require('./secondary_review_config');
const { evaluateSecondaryGate } = require('./secondary_review_eval');
const {
  MARKER_AUTHOR,
  SECONDARY_PHASE,
  STATES,
  assessSecondaryActuatorLifecycle,
  hasCodexTriggerForHead,
  parseStateMarker,
} = require('./secondary_review_request_lib');

const MIN_MS = 60 * 1000;
/** CI must have been finished this long, so a PR that is still being edited does not spend a review round. */
const READY_SETTLE_MIN = 15;
const ALERT_PREFIX = '<!-- codex-review-watchdog:';
const ALERT_SUFFIX = '-->';
const MANUAL_REQUEST = /^\s*@codex\s+review\b/i;
const HEAD_MARKER = /<!-- head:([0-9a-f]+) -->/i;

const ALERTS = Object.freeze({
  NO_ANSWER: 'no_answer',
  UNREADABLE: 'unreadable_result',
  UNAVAILABLE: 'codex_unavailable',
  CONFIG: 'configuration',
  ROUNDS_SPENT: 'rounds_spent',
  BLOCKED: 'blocked',
  NOT_RECORDED: 'request_not_recorded',
});

// Never write the Codex mention in these texts: a comment that contains it can start a review.
const ALERT_TEXT = Object.freeze({
  [ALERTS.NO_ANSWER]: ['Codex was asked to review this commit and has not finished.',
    'Ask Codex again with a review comment, or check the Codex settings.'],
  [ALERTS.UNREADABLE]: ['Codex answered, but its result cannot be used as a review of this commit.',
    'Read the Codex comments on this PR, then ask Codex again with a review comment.'],
  [ALERTS.UNAVAILABLE]: ['Codex reports that it is unavailable (usage limit or account connection).',
    'Check the Codex account. The watchdog asks again after the cooldown.'],
  [ALERTS.CONFIG]: ['The review request could not be sent because of a configuration problem.',
    'Check the `OWNER_CODEX_REQUEST_TOKEN` secret and the last `secondary-review-request.yml` run.'],
  [ALERTS.ROUNDS_SPENT]: ['All automated Codex rounds are used, and this commit is not reviewed.',
    'Approve a waiver with `secondary-review-waiver.yml`, or ask Codex yourself with a review comment.'],
  [ALERTS.BLOCKED]: ['The Codex review is blocked for this commit.',
    'Check the last `secondary-review-request.yml` run.'],
  [ALERTS.NOT_RECORDED]: ['The watchdog started a review request, but the request was never recorded.',
    'Check the last `secondary-review-request.yml` run.'],
});

function isWatchedPull(pull, config = getSecondaryReviewConfig()) {
  return pull?.state === 'open' && !pull.draft && pull.base?.ref === 'main'
    && config.relaySenderAllowlist.includes(pull.user?.login);
}

/** A request for this head: a hand-written one (no head marker), or a trigger the actuator wrote for this head. */
function isRequestForHead(body, headSha) {
  if (!MANUAL_REQUEST.test(body)) return false;
  const marked = HEAD_MARKER.exec(body);
  return !marked || marked[1].toLowerCase() === String(headSha).toLowerCase();
}

/** Time of the latest Codex request for this head: the recorded one, or a hand-written comment. */
function latestRequestMs({ marker, issueComments, headSha }) {
  const times = (issueComments || [])
    .filter((c) => isRequestForHead(String(c.body || ''), headSha))
    .map((c) => Date.parse(c.created_at || ''));
  if (marker?.head_sha === headSha) times.push(Date.parse(marker.requested_at || marker.intent_at || ''));
  const known = times.filter(Number.isFinite);
  return known.length ? Math.max(...known) : null;
}

/**
 * What to do for one PR. `request` and `alertWhenReady` apply only once the head is ready for review.
 * @returns {{ request: boolean, alert: string|null, alertWhenReady?: boolean, detail: string }}
 */
function decideWatchdogAction({ pull, reviews = [], issueComments = [], env = process.env, now = Date.now() }) {
  const config = getSecondaryReviewConfig(env);
  const headSha = pull.head.sha;
  const gate = evaluateSecondaryGate({ pull, reviews, issueComments, env });
  if (gate.pass) return { request: false, alert: null, detail: gate.secondary.state };

  const lifecycle = assessSecondaryActuatorLifecycle({ pull, reviews, issueComments, env });
  const { state: marker } = parseStateMarker(issueComments);
  const { phase, reason } = lifecycle;

  if (phase === SECONDARY_PHASE.CONFIG_BLOCKED) {
    return { request: true, alert: ALERTS.CONFIG, detail: reason };
  }
  if (gate.secondary.reason === 'cooldown_active') {
    return { request: false, alert: ALERTS.UNAVAILABLE, detail: marker?.reason || 'cooldown_active' };
  }
  if (phase === SECONDARY_PHASE.PROVIDER_UNAVAILABLE) {
    return { request: lifecycle.recoveryRecommended, alert: ALERTS.UNAVAILABLE, detail: reason };
  }

  const askedAt = latestRequestMs({ marker, issueComments, headSha });
  const awaiting = askedAt !== null && now - askedAt < config.reviewTimeoutMin * MIN_MS;
  const codexBlocked = gate.secondary.codex?.blocked === true;
  const roundsSpent = reason === 'review_round_budget_exhausted'
    || (phase === SECONDARY_PHASE.STALE && Number(marker?.round || 0) >= config.maxReviewRounds);
  if (phase === SECONDARY_PHASE.BLOCKED && !codexBlocked && !roundsSpent) {
    return { request: false, alert: ALERTS.BLOCKED, detail: reason };
  }
  // Covers reviews asked for by hand too, so the watchdog does not ask twice.
  if (awaiting) return { request: false, alert: null, detail: 'awaiting_codex' };
  if (roundsSpent) {
    return { request: false, alert: ALERTS.ROUNDS_SPENT, alertWhenReady: true, detail: 'review_round_budget_exhausted' };
  }
  if (codexBlocked) return { request: false, alert: ALERTS.UNREADABLE, detail: gate.secondary.codex.reason };
  // An intent whose trigger never reached the PR was never a request, so recover it as the request script does.
  const abandonedIntent = marker?.state === STATES.CODEX_INTENT && marker.head_sha === headSha
    && !hasCodexTriggerForHead(issueComments, headSha);
  if (phase === SECONDARY_PHASE.IN_PROGRESS && abandonedIntent) {
    return { request: true, alert: null, detail: 'intent_without_trigger' };
  }
  if (phase === SECONDARY_PHASE.IN_PROGRESS) return { request: false, alert: ALERTS.NO_ANSWER, detail: reason };
  return { request: true, alert: null, detail: reason };
}

/** True when the last check on the head finished at least READY_SETTLE_MIN ago. */
function hasSettled(statusCheckRollup, now = Date.now()) {
  const finished = (statusCheckRollup || []).map((c) => Date.parse(c.completedAt || '')).filter(Number.isFinite);
  return finished.length > 0 && now - Math.max(...finished) >= READY_SETTLE_MIN * MIN_MS;
}

/** The actuator rewrote its state comment after the watchdog's dispatch (5 s of clock skew allowed). */
function requestRecordedSince(issueComments, dispatchedAt) {
  const { state } = parseStateMarker(issueComments);
  return Date.parse(state?.updated_at || '') >= dispatchedAt - 5000;
}

function hasAlertForHead(issueComments, headSha) {
  return (issueComments || []).some((c) => c.user?.login === MARKER_AUTHOR
    && String(c.body || '').startsWith(`${ALERT_PREFIX} ${headSha} `));
}

function buildAlertComment({ headSha, alert, detail, owners, runUrl }) {
  const [problem, nextStep] = ALERT_TEXT[alert];
  return [
    `${ALERT_PREFIX} ${headSha} ${alert} ${ALERT_SUFFIX}`,
    `${owners.map((o) => `@${o}`).join(' ')} **Codex review needs attention.** ${problem}`,
    '',
    `- **Commit:** \`${headSha.slice(0, 8)}\``,
    `- **Reason:** \`${detail}\``,
    `- **Next step:** ${nextStep}`,
    ...(runUrl ? [`- **Watchdog run:** ${runUrl}`] : []),
    '',
    'This PR cannot merge through babysit until Codex covers its latest commit. One alert is posted per commit.',
  ].join('\n');
}

module.exports = {
  ALERTS,
  ALERT_TEXT,
  READY_SETTLE_MIN,
  buildAlertComment,
  decideWatchdogAction,
  hasAlertForHead,
  hasSettled,
  isWatchedPull,
  requestRecordedSince,
};

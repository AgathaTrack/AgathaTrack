'use strict';

/**
 * Secondary review actuator state (Codex only; no fallback reviewer).
 * SSOT: docs/agent-efficiency/features/secondary-code-review.md
 */

const { getSecondaryReviewConfig } = require('./secondary_review_config');
const { assessCodexCoverage, CODEX_BOT_LOGIN } = require('./codex_review_adapter');
const { evaluateSecondaryRequirement } = require('./secondary_review_requirement');

const STATE_MARKER_PREFIX = '<!-- secondary-review-request:';
const STATE_MARKER_SUFFIX = '-->';
const MARKER_AUTHOR = 'github-actions[bot]';
const CODEX_REQUEST_MARKER = '<!-- secondary-codex-request:v1 -->';
const CODEX_TRIGGER_PHRASE_DEFAULT = '@codex review';

const STATES = Object.freeze({
  CODEX_INTENT: 'codex-intent',
  CODEX_REQUESTED: 'codex-requested',
  CODEX_COMPLETE: 'codex-complete',
  BLOCKED: 'blocked',
  UNAVAILABLE: 'unavailable',
});

const SECONDARY_PHASE = Object.freeze({
  NOT_REQUIRED: 'not_required',
  MISSING: 'missing',
  STALE: 'stale',
  IN_PROGRESS: 'in_progress',
  COMPLETE: 'complete',
  BLOCKED: 'blocked',
  CONFIG_BLOCKED: 'config_blocked',
  PROVIDER_UNAVAILABLE: 'provider_unavailable',
});

const CONFIG_FAILURE_REASONS = Object.freeze(
  new Set(['missing_owner_codex_token', 'codex_request_unknown_outcome', 'invalid_trigger_identity']),
);

const PROVIDER_UNAVAILABLE_CLASSIFICATIONS = Object.freeze(
  new Set([
    'provider-authentication-or-account-association-unavailable',
    'provider-reported-limit',
  ]),
);

const ACCOUNT_CONNECT_SNIPPET = 'create a Codex account and connect to github';
const USAGE_LIMIT_SNIPPET = 'reached your Codex usage limits';

function loginOf(entry) {
  return entry?.user?.login || '';
}

function isConfigurationFailureReason(reason) {
  return CONFIG_FAILURE_REASONS.has(String(reason || ''));
}

function isProviderUnavailableClassification(classification) {
  return PROVIDER_UNAVAILABLE_CLASSIFICATIONS.has(String(classification || ''));
}

function buildStateMarker(state) {
  return `${STATE_MARKER_PREFIX} ${JSON.stringify(state)} ${STATE_MARKER_SUFFIX}`;
}

function parseStateMarker(issueComments) {
  let found = { commentId: null, state: null };
  for (const comment of issueComments || []) {
    if (loginOf(comment) !== MARKER_AUTHOR) continue;
    const body = String(comment.body || '');
    const start = body.indexOf(STATE_MARKER_PREFIX);
    if (start === -1) continue;
    const end = body.indexOf(STATE_MARKER_SUFFIX, start + STATE_MARKER_PREFIX.length);
    if (end === -1) continue;
    try {
      const state = JSON.parse(body.slice(start + STATE_MARKER_PREFIX.length, end).trim());
      found = { commentId: comment.id ?? null, state };
    } catch {
      // ignore malformed
    }
  }
  return found;
}

/** Time left (ms) before Codex may be asked again on the same head after it reported itself unavailable. */
function requestCooldownRemainingMs(markerState, env = process.env) {
  const config = getSecondaryReviewConfig(env);
  const cooldownMin = config.cooldownMinDefault || 60;
  const requestedAt = Date.parse(markerState?.requested_at || markerState?.intent_at || '');
  if (!Number.isFinite(requestedAt)) return 0;
  const until = requestedAt + cooldownMin * 60 * 1000;
  return Math.max(0, until - Date.now());
}

function describeActuatorState(state) {
  switch (state.state) {
    case STATES.CODEX_INTENT:
      return 'Recording Codex review request intent before posting (recovery-safe).';
    case STATES.CODEX_REQUESTED:
      return 'Codex review requested for the current head commit.';
    case STATES.CODEX_COMPLETE:
      return 'Codex review covers the current head commit.';
    case STATES.BLOCKED:
      return `Secondary review blocked (${state.reason || 'blocked'}).`;
    case STATES.UNAVAILABLE:
      return `Secondary review unavailable (${state.reason || 'unknown'}).`;
    default:
      return 'Secondary review actuator state updated.';
  }
}

function buildStateCommentBody(state) {
  return `${buildStateMarker(state)}\n**Secondary review:** ${describeActuatorState(state)}`;
}

/**
 * @param {object} comment REST issue comment
 */
function classifyCodexConnectorComment(comment) {
  if (loginOf(comment) !== CODEX_BOT_LOGIN) return null;
  if (comment.user?.type !== 'Bot') return null;
  const body = String(comment.body || '');
  if (body.includes(ACCOUNT_CONNECT_SNIPPET)) {
    return 'provider-authentication-or-account-association-unavailable';
  }
  if (body.includes(USAGE_LIMIT_SNIPPET)) {
    return 'provider-reported-limit';
  }
  return null;
}

function hasCodexTriggerForHead(issueComments, headSha) {
  const head = String(headSha || '').toLowerCase();
  const headNeedle = `<!-- head:${head} -->`;
  for (let i = (issueComments || []).length - 1; i >= 0; i -= 1) {
    const body = String(issueComments[i].body || '');
    if (!body.includes(CODEX_REQUEST_MARKER)) continue;
    if (body.includes(headNeedle)) return true;
  }
  return false;
}

function buildCodexTriggerComment(headSha, config) {
  const phrase = config.codex?.triggerPhrase || CODEX_TRIGGER_PHRASE_DEFAULT;
  return `${phrase}\n\n${CODEX_REQUEST_MARKER}\n<!-- head:${String(headSha).toLowerCase()} -->`;
}

function findProviderSignal(issueComments, headSha) {
  const head = String(headSha || '').toLowerCase();
  if (!hasCodexTriggerForHead(issueComments, headSha)) return null;
  let triggerAt = 0;
  const headNeedle = `<!-- head:${head} -->`;
  for (const comment of issueComments || []) {
    const body = String(comment.body || '');
    if (!body.includes(CODEX_REQUEST_MARKER) || !body.includes(headNeedle)) continue;
    const created = Date.parse(comment.created_at || '');
    if (Number.isFinite(created)) triggerAt = Math.max(triggerAt, created);
  }
  for (let i = (issueComments || []).length - 1; i >= 0; i -= 1) {
    const comment = issueComments[i];
    const classification = classifyCodexConnectorComment(comment);
    if (!classification) continue;
    const created = Date.parse(comment.created_at || '');
    if (triggerAt && Number.isFinite(created) && created < triggerAt) continue;
    return { classification, createdAt: Number.isFinite(created) ? created : 0, headSha: head };
  }
  return null;
}

/**
 * Reconcile recorded intent with live Codex REST payloads before re-requesting.
 * @returns {{ action: 'wait'|'complete'|'blocked'|'request'|'unavailable', reason: string, classification?: string }}
 */
function reconcileCodexActuator({
  pull,
  issueComments = [],
  reviews = [],
  markerState,
  env = process.env,
}) {
  const config = getSecondaryReviewConfig(env);
  const headSha = String(pull?.head?.sha || '').toLowerCase();
  const codex = assessCodexCoverage({ headSha, reviews, issueComments });
  if (codex.covered) {
    return { action: 'complete', reason: codex.reason };
  }
  if (codex.blocked) {
    return { action: 'blocked', reason: codex.reason };
  }
  const providerSignal = findProviderSignal(issueComments, headSha);
  if (providerSignal && isProviderUnavailableClassification(providerSignal.classification)) {
    const recorded = markerState?.state === STATES.UNAVAILABLE && markerState.head_sha === headSha;
    if (recorded && requestCooldownRemainingMs(markerState, env) === 0) {
      return { action: 'request', reason: 'provider_retry', round: Number(markerState.round || 1) };
    }
    return {
      action: 'unavailable',
      reason: providerSignal.classification,
      classification: providerSignal.classification,
    };
  }
  if (codex.reason === 'review_running' || codex.reason === 'status_not_completed') {
    return { action: 'wait', reason: codex.reason };
  }
  if (!markerState) {
    return { action: 'request', reason: 'missing_dispatch', round: 1 };
  }
  if (markerState.head_sha && markerState.head_sha !== headSha) {
    const nextRound = Number(markerState.round || 0) + 1;
    if (nextRound > config.maxReviewRounds) {
      return { action: 'blocked', reason: 'review_round_budget_exhausted' };
    }
    return { action: 'request', reason: 'head_moved', round: nextRound };
  }
  if (markerState.state === STATES.BLOCKED) {
    return { action: 'blocked', reason: markerState.reason || 'blocked' };
  }
  if (markerState.state === STATES.UNAVAILABLE && markerState.reason === 'missing_owner_codex_token') {
    return { action: 'request', reason: 'credentials_recovered', round: Number(markerState.round || 0) + 1 };
  }
  if (markerState.state === STATES.CODEX_INTENT || markerState.state === STATES.CODEX_REQUESTED) {
    if (markerState.head_sha === headSha && hasCodexTriggerForHead(issueComments, headSha)) {
      return { action: 'wait', reason: 'intent_recorded_await_provider' };
    }
    if (markerState.state === STATES.CODEX_REQUESTED && markerState.head_sha === headSha) {
      return { action: 'blocked', reason: 'codex_request_unknown_outcome' };
    }
    return { action: 'request', reason: 'intent_without_trigger' };
  }
  if (markerState.state === STATES.CODEX_COMPLETE) {
    return { action: 'request', reason: 'stale_after_push' };
  }
  return { action: 'request', reason: 'uncovered' };
}

/**
 * Babysit merge-gate view of secondary actuator lifecycle (when mode is active).
 */
function assessSecondaryActuatorLifecycle({ pull, issueComments = [], reviews = [], env = process.env }) {
  const config = getSecondaryReviewConfig(env);
  if (config.effectiveMode === 'off') {
    return {
      required: false,
      phase: SECONDARY_PHASE.NOT_REQUIRED,
      reason: 'mode-off',
      mergeAllowed: true,
      recoveryRecommended: false,
    };
  }
  const requirement = evaluateSecondaryRequirement(pull, { env });
  if (!requirement.required) {
    return {
      required: false,
      phase: SECONDARY_PHASE.NOT_REQUIRED,
      reason: requirement.reason,
      mergeAllowed: true,
      recoveryRecommended: false,
    };
  }
  const headSha = String(pull?.head?.sha || '').toLowerCase();
  const { state: marker } = parseStateMarker(issueComments);
  const codex = assessCodexCoverage({ headSha, reviews, issueComments });
  if (codex.covered) {
    return {
      required: true,
      phase: SECONDARY_PHASE.COMPLETE,
      reason: codex.reason,
      mergeAllowed: true,
      recoveryRecommended: false,
    };
  }
  if (codex.blocked) {
    return {
      required: true,
      phase: SECONDARY_PHASE.BLOCKED,
      reason: codex.reason,
      mergeAllowed: false,
      recoveryRecommended: true,
    };
  }
  const signal = findProviderSignal(issueComments, headSha);
  if (signal && isProviderUnavailableClassification(signal.classification)) {
    return {
      required: true,
      phase: SECONDARY_PHASE.PROVIDER_UNAVAILABLE,
      reason: signal.classification,
      mergeAllowed: false,
      recoveryRecommended: marker?.state !== STATES.UNAVAILABLE || requestCooldownRemainingMs(marker, env) === 0,
    };
  }
  if (!marker) {
    return {
      required: true,
      phase: SECONDARY_PHASE.MISSING,
      reason: 'secondary_lifecycle_missing',
      mergeAllowed: false,
      recoveryRecommended: true,
    };
  }
  if (marker.head_sha && marker.head_sha !== headSha) {
    return {
      required: true,
      phase: SECONDARY_PHASE.STALE,
      reason: 'head_moved',
      mergeAllowed: false,
      recoveryRecommended: true,
    };
  }
  if (marker.state === STATES.BLOCKED) {
    return {
      required: true,
      phase: SECONDARY_PHASE.BLOCKED,
      reason: marker.reason || 'blocked',
      mergeAllowed: false,
      recoveryRecommended: false,
    };
  }
  if (marker.state === STATES.UNAVAILABLE) {
    if (isConfigurationFailureReason(marker.reason)) {
      return {
        required: true,
        phase: SECONDARY_PHASE.CONFIG_BLOCKED,
        reason: marker.reason,
        mergeAllowed: false,
        recoveryRecommended: true,
      };
    }
    if (isProviderUnavailableClassification(marker.reason)) {
      return {
        required: true,
        phase: SECONDARY_PHASE.PROVIDER_UNAVAILABLE,
        reason: marker.reason,
        mergeAllowed: false,
        recoveryRecommended: false,
      };
    }
    return {
      required: true,
      phase: SECONDARY_PHASE.BLOCKED,
      reason: marker.reason || 'unavailable',
      mergeAllowed: false,
      recoveryRecommended: true,
    };
  }
  if (marker.state === STATES.CODEX_INTENT || marker.state === STATES.CODEX_REQUESTED) {
    return {
      required: true,
      phase: SECONDARY_PHASE.IN_PROGRESS,
      reason: marker.state,
      mergeAllowed: false,
      recoveryRecommended: false,
    };
  }
  return {
    required: true,
    phase: SECONDARY_PHASE.MISSING,
    reason: 'unknown_marker_state',
    mergeAllowed: false,
    recoveryRecommended: true,
  };
}

function resolveTriggerToken(env, config) {
  const envKey = config.codex?.ownerTokenEnv || 'OWNER_CODEX_REQUEST_TOKEN';
  return String(env[envKey] || '').trim();
}

module.exports = {
  STATE_MARKER_PREFIX,
  MARKER_AUTHOR,
  CODEX_REQUEST_MARKER,
  CODEX_TRIGGER_PHRASE_DEFAULT,
  STATES,
  SECONDARY_PHASE,
  CONFIG_FAILURE_REASONS,
  PROVIDER_UNAVAILABLE_CLASSIFICATIONS,
  loginOf,
  isConfigurationFailureReason,
  isProviderUnavailableClassification,
  requestCooldownRemainingMs,
  buildStateMarker,
  parseStateMarker,
  buildStateCommentBody,
  classifyCodexConnectorComment,
  findProviderSignal,
  hasCodexTriggerForHead,
  buildCodexTriggerComment,
  reconcileCodexActuator,
  assessSecondaryActuatorLifecycle,
  resolveTriggerToken,
};

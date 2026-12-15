'use strict';

/**
 * Provider availability, cooldown, budget, and waiver controls (Phase 4A).
 */

const { getSecondaryReviewConfig } = require('./secondary_review_config');
const { parseStateMarker, STATES } = require('./secondary_review_request_lib');

const WAIVER_MARKER_PREFIX = '<!-- secondary-review-waiver:v1:';
const WAIVER_AUTHOR = 'github-actions[bot]';

function loginOf(entry) {
  return entry?.user?.login || '';
}

function parseWaiverMarker(issueComments) {
  for (let i = (issueComments || []).length - 1; i >= 0; i -= 1) {
    const comment = issueComments[i];
    if (loginOf(comment) !== WAIVER_AUTHOR) continue;
    const body = String(comment.body || '');
    const start = body.indexOf(WAIVER_MARKER_PREFIX);
    if (start === -1) continue;
    const end = body.indexOf(' -->', start);
    if (end === -1) continue;
    try {
      return JSON.parse(body.slice(start + WAIVER_MARKER_PREFIX.length, end).trim());
    } catch {
      return null;
    }
  }
  return null;
}

const SHA40 = /^[0-9a-f]{40}$/i;

function waiverCoversHead(waiver, headSha) {
  if (!waiver || waiver.approved !== true) return false;
  if (!SHA40.test(String(waiver.head_sha || '')) || !SHA40.test(String(headSha || ''))) return false;
  if (String(waiver.head_sha).toLowerCase() !== String(headSha).toLowerCase()) return false;
  const expires = Date.parse(waiver.expires_at || '');
  if (!Number.isFinite(expires) || Date.now() > expires) return false;
  return true;
}

function requestCooldownRemainingMs(markerState, env = process.env) {
  const config = getSecondaryReviewConfig(env);
  const cooldownMin = config.cooldownMinDefault || 60;
  const requestedAt = Date.parse(markerState?.requested_at || markerState?.intent_at || '');
  if (!Number.isFinite(requestedAt)) return 0;
  const until = requestedAt + cooldownMin * 60 * 1000;
  return Math.max(0, until - Date.now());
}

function budgetExhausted(markerState, env = process.env) {
  const config = getSecondaryReviewConfig(env);
  const maxRounds = config.maxReviewRounds || 2;
  const rounds = Number(markerState?.round || markerState?.rounds || 0);
  return rounds >= maxRounds;
}

/**
 * @returns {{ blocked: boolean, exitCode: number|null, reason: string|null, waiver: object|null, cooldownMs: number }}
 */
function assessSecondaryControls({ pull, issueComments = [], env = process.env }) {
  const headSha = pull?.head?.sha || '';
  const waiver = parseWaiverMarker(issueComments);
  if (waiverCoversHead(waiver, headSha)) {
    return { blocked: false, exitCode: null, reason: 'waiver', waiver, cooldownMs: 0 };
  }
  const { state: marker } = parseStateMarker(issueComments);
  if (marker?.state === STATES.BLOCKED) {
    return { blocked: true, exitCode: 5, reason: marker.reason || 'blocked', waiver: null, cooldownMs: 0 };
  }
  if (budgetExhausted(marker, env)) {
    return { blocked: true, exitCode: 5, reason: 'review_round_budget_exhausted', waiver: null, cooldownMs: 0 };
  }
  const cooldownMs = requestCooldownRemainingMs(marker, env);
  if (cooldownMs > 0 && marker?.state === STATES.UNAVAILABLE) {
    return { blocked: true, exitCode: 5, reason: 'cooldown_active', waiver: null, cooldownMs };
  }
  return { blocked: false, exitCode: null, reason: null, waiver: null, cooldownMs: 0 };
}

module.exports = {
  WAIVER_MARKER_PREFIX,
  parseWaiverMarker,
  waiverCoversHead,
  assessSecondaryControls,
};
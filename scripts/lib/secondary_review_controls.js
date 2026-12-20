'use strict';

/**
 * Provider availability, cooldown, budget, and waiver controls (Phase 4A).
 */

const { execFileSync } = require('child_process');
const { getSecondaryReviewConfig } = require('./secondary_review_config');
const { parseStateMarker, STATES } = require('./secondary_review_request_lib');

const WAIVER_MARKER_PREFIX = '<!-- secondary-review-waiver:v1:';
const WAIVER_AUTHOR = 'github-actions[bot]';
const WAIVER_WORKFLOW_PATH = '.github/workflows/secondary-review-waiver.yml';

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

function verifyWaiverWorkflowRun(waiver, env = process.env) {
  const runId = String(waiver?.waiver_run_id || '').trim();
  if (!/^\d+$/.test(runId)) return false;
  const repo = env.GITHUB_REPOSITORY;
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!repo || !token) return false;
  try {
    const raw = execFileSync(
      'gh',
      ['api', `repos/${repo}/actions/runs/${runId}`, '--jq', '{path,conclusion,event,head_branch}'],
      { encoding: 'utf8', env: { ...process.env, GH_TOKEN: token } },
    );
    const run = JSON.parse(raw);
    if (run.path !== WAIVER_WORKFLOW_PATH) return false;
    if (run.conclusion !== 'success') return false;
    if (run.event !== 'workflow_dispatch') return false;
    if (run.head_branch !== 'main') return false;
    return true;
  } catch {
    return false;
  }
}

function waiverCoversHead(waiver, headSha) {
  if (!waiver || waiver.approved !== true) return false;
  if (!/^\d+$/.test(String(waiver.waiver_run_id || ''))) return false;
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
  if (waiverCoversHead(waiver, headSha) && verifyWaiverWorkflowRun(waiver, env)) {
    return { blocked: false, exitCode: null, reason: 'waiver', waiver, cooldownMs: 0 };
  }
  const { state: marker } = parseStateMarker(issueComments);
  if (marker?.state === STATES.BLOCKED) {
    return { blocked: true, exitCode: 5, reason: marker.reason || 'blocked', waiver: null, cooldownMs: 0 };
  }
  if (marker?.head_sha && marker.head_sha !== headSha && budgetExhausted(marker, env)) {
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
  verifyWaiverWorkflowRun,
  assessSecondaryControls,
};

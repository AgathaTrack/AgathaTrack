'use strict';

/**
 * `/ship-issue` orchestrator lease markers on issue comments (#2697 P3).
 *
 * Hidden marker (edited in place on one comment):
 *   <!-- v2:ship lease=<id> at=<ISO-8601> next=<token> -->
 *
 * Fresh when `now - at` is strictly less than two stage heartbeats (60 min while
 * Backlog–In progress; 6 h from In Main onward). Stale leases do not suppress
 * watchdog or babysit fallback.
 *
 * @module scripts/issue_pipeline_v2_ship_lease
 */

const { TRUSTED_RUN_MARKER_AUTHORS } = require('./lib/pipeline_run_marker');

const MARKER = /<!--\s*v2:ship\s+([^>]*?)\s*-->/;
const KEYS = ['lease', 'at', 'next'];

/** One heartbeat while analysing or delivering; two make a stale lease. */
const HEARTBEAT_MS = {
  default: 60 * 60 * 1000,
  monitor: 6 * 60 * 60 * 1000,
};

const MONITOR_STAGES = new Set(['In Main', 'In UAT', 'Done']);

function heartbeatMsForStage(stage) {
  const s = String(stage || '').trim();
  return MONITOR_STAGES.has(s) ? HEARTBEAT_MS.monitor : HEARTBEAT_MS.default;
}

/** Attribute values: letters, digits, `._:-` only (same sanitization as round markers). */
function clean(value) {
  if (value === undefined || value === null || value === '') return null;
  return String(value).replace(/[^\w.:-]/g, '');
}

/**
 * @param {{ lease: string, at: string|Date, next?: string }} fields
 * @returns {string} Hidden HTML comment only (agents edit a comment body in place).
 */
function buildShipLeaseMarker(fields) {
  const lease = clean(fields.lease);
  const at = clean(fields.at instanceof Date ? fields.at.toISOString() : fields.at);
  const next = clean(fields.next);
  if (!lease || !at) {
    throw new Error('ship lease marker: lease and at are required');
  }
  const attrs = [`lease=${lease}`, `at=${at}`];
  if (next) attrs.push(`next=${next}`);
  return `<!-- v2:ship ${attrs.join(' ')} -->`;
}

/**
 * @param {string} body
 * @returns {{ lease: string, at: string, next?: string }|null}
 */
function parseShipLeaseMarker(body) {
  const match = MARKER.exec(String(body || ''));
  if (!match) return null;
  const out = {};
  for (const pair of match[1].split(/\s+/)) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const key = pair.slice(0, eq);
    if (KEYS.includes(key)) out[key] = pair.slice(eq + 1);
  }
  if (!out.lease || !out.at) return null;
  return out;
}

/**
 * Newest lease by parsed `at` timestamp (falls back to comment `updated_at`).
 * @param {object[]} comments GitHub issue comments oldest-first or any order
 * @returns {{ lease: string, atMs: number, next?: string, commentId?: number }|null}
 */
function inferLeaseStage(stage, labels) {
  if (stage) return stage;
  const norm = (labels || []).map((l) => String(l).trim().toLowerCase());
  if (norm.includes('ship-issue')) {
    return 'In Main';
  }
  return null;
}

function findLatestShipLease(comments) {
  let best = null;
  for (const comment of comments || []) {
    const author = comment?.user?.login;
    if (!author || !TRUSTED_RUN_MARKER_AUTHORS.has(author)) {
      continue;
    }
    const parsed = parseShipLeaseMarker(comment.body);
    if (!parsed) continue;
    const fromAttr = Date.parse(parsed.at);
    const fromComment = Date.parse(comment.updated_at || comment.created_at);
    const atMs = Number.isFinite(fromAttr) ? fromAttr : fromComment;
    if (!Number.isFinite(atMs)) continue;
    if (!best || atMs > best.atMs) {
      best = {
        lease: parsed.lease,
        atMs,
        next: parsed.next,
        commentId: comment.id,
      };
    }
  }
  return best;
}

/**
 * @param {{ comments: object[], now: number, stage?: string|null, labels?: string[] }} opts
 * @returns {boolean}
 */
function isFreshShipLease({ comments, now, stage = null, labels = [] }) {
  const latest = findLatestShipLease(comments);
  if (!latest) return false;
  const effectiveStage = inferLeaseStage(stage, labels);
  const windowMs = 2 * heartbeatMsForStage(effectiveStage);
  return now - latest.atMs < windowMs;
}

module.exports = {
  MARKER,
  HEARTBEAT_MS,
  MONITOR_STAGES,
  buildShipLeaseMarker,
  parseShipLeaseMarker,
  findLatestShipLease,
  isFreshShipLease,
  heartbeatMsForStage,
};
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
const KEYS = ['lease', 'at', 'next', 'cursor_agent', 'runner'];

/** One heartbeat while analysing or delivering; two make a stale lease. */
const HEARTBEAT_MS = {
  default: 60 * 60 * 1000,
  monitor: 6 * 60 * 60 * 1000,
};

/** `next=` value that retires a lease: the exiting session edits its own comment (#2905). */
const RELEASED = 'released';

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
  const cursorAgent = clean(fields.cursor_agent);
  const runner = clean(fields.runner);
  const lease = clean(fields.lease);
  const at = clean(fields.at instanceof Date ? fields.at.toISOString() : fields.at);
  const next = clean(fields.next);
  if (!lease || !at) {
    throw new Error('ship lease marker: lease and at are required');
  }
  const attrs = [`lease=${lease}`, `at=${at}`];
  if (next) attrs.push(`next=${next}`);
  // Provider ownership for the manual archive check (#2905): the actual Cursor agent id, or `runner=claude`.
  if (cursorAgent) attrs.push(`cursor_agent=${cursorAgent}`);
  if (runner) attrs.push(`runner=${runner}`);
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
        released: parsed.next === RELEASED,
      };
    }
  }
  return best;
}

/**
 * The issue comment that holds a specific lease id (trusted authors only).
 * @returns {{ commentId: number, lease: string, at: string, next?: string }|null}
 */
function findShipLeaseComment({ comments, lease }) {
  const id = clean(lease);
  if (!id) return null;
  for (const comment of comments || []) {
    const author = comment?.user?.login;
    if (!author || !TRUSTED_RUN_MARKER_AUTHORS.has(author)) continue;
    const parsed = parseShipLeaseMarker(comment.body);
    if (parsed?.lease === id) {
      return { commentId: comment.id, ...parsed };
    }
  }
  return null;
}

/**
 * @param {{ comments: object[], now: number, stage?: string|null, labels?: string[] }} opts
 * @returns {boolean}
 */
function isFreshShipLease({ comments, now, stage = null, labels = [] }) {
  const latest = findLatestShipLease(comments);
  if (!latest) return false;
  // A released lease carries no ownership in any stage; a newer lease by another session already won above.
  if (latest.released) return false;
  const effectiveStage = inferLeaseStage(stage, labels);
  const windowMs = 2 * heartbeatMsForStage(effectiveStage);
  return now - latest.atMs < windowMs;
}

/**
 * Retire a lease by rewriting its own comment body in place: `next=released`, `lease` and `at` kept,
 * handoff note appended. Idempotent. Refuses a comment that holds a different lease.
 * @returns {{ body: string, changed: boolean }}
 */
function releaseShipLeaseBody(body, { lease, handoff } = {}) {
  const parsed = parseShipLeaseMarker(body);
  if (!parsed) throw new Error('ship lease release: comment has no v2:ship marker');
  if (!lease || parsed.lease !== clean(lease)) {
    throw new Error(`ship lease release: comment holds lease ${parsed.lease}, not ${lease}`);
  }
  if (parsed.next === RELEASED) return { body: String(body), changed: false };
  const marker = buildShipLeaseMarker({
    lease: parsed.lease,
    at: parsed.at,
    next: RELEASED,
    cursor_agent: parsed.cursor_agent,
    runner: parsed.runner,
  });
  const note = handoff ? `\n\nReleased: ${String(handoff).trim()}` : '';
  return { body: String(body).replace(MARKER, marker) + note, changed: true };
}

/**
 * Wake guard (#2905): may a queued wake carrying `lease` claim work, refresh or re-arm?
 * Exits (`ok: false`) when the lease is unknown, released, or a different session holds a newer lease.
 * A new owner invocation uses a fresh lease id, so it never replays an old one.
 * @returns {{ ok: boolean, reason: 'active'|'no-lease-id'|'unknown-lease'|'released'|'superseded' }}
 */
function shipLeaseWakeGuard({ comments, lease }) {
  const id = clean(lease);
  if (!id) return { ok: false, reason: 'no-lease-id' };
  const latest = findLatestShipLease(comments);
  if (!latest) return { ok: false, reason: 'unknown-lease' };
  if (latest.lease !== id) {
    const known = (comments || []).some(
      (c) => TRUSTED_RUN_MARKER_AUTHORS.has(c?.user?.login) && parseShipLeaseMarker(c.body)?.lease === id,
    );
    return { ok: false, reason: known ? 'superseded' : 'unknown-lease' };
  }
  return latest.released ? { ok: false, reason: 'released' } : { ok: true, reason: 'active' };
}

module.exports = {
  RELEASED,
  releaseShipLeaseBody,
  shipLeaseWakeGuard,
  MARKER,
  HEARTBEAT_MS,
  MONITOR_STAGES,
  buildShipLeaseMarker,
  parseShipLeaseMarker,
  findLatestShipLease,
  findShipLeaseComment,
  isFreshShipLease,
  heartbeatMsForStage,
};
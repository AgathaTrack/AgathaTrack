'use strict';

const DELIVERED = 'v2:delivered';
/** Set by `finish-work` before In Main; asks the engine to move Stage. The engine removes it once moved. */
const DELIVERY_RECORDED_LABEL = 'delivery-recorded';
const NO_WORK = 'v2:no-work';
const MERGED_UNFINISHED = 'v2:merged-unfinished';
const REOPENED = 'v2:reopened';

const DELIVERED_MARKER = /<!--\s*v2:delivered\b[^>]*\bpr=(\d+)\b/i;
const NO_WORK_MARKER =
  /<!--\s*v2:no-work\b[^>]*\breason=("[^"]*"|[^\s>]+)(?:\s+by=([^\s>]+))?\s*-->/i;
const MERGED_UNFINISHED_MARKER = /<!--\s*v2:merged-unfinished\b[^>]*\bpr=(\d+)\b/i;
const REOPENED_MARKER = /<!--\s*v2:reopened\b/i;

function escapeReason(reason) {
  const text = String(reason || '').trim();
  if (!text) {
    return '""';
  }
  if (/[\s"<>]/.test(text)) {
    return JSON.stringify(text);
  }
  return text;
}

function buildDeliveredMarker(prNumber) {
  const pr = Number(prNumber);
  if (!Number.isInteger(pr) || pr < 1) {
    throw new Error('buildDeliveredMarker: pr must be a positive integer');
  }
  return `<!-- ${DELIVERED} pr=${pr} -->`;
}

function buildDeliveredComment(prNumber, prose) {
  const line = prose || `Delivery recorded for PR #${prNumber}.`;
  return `${buildDeliveredMarker(prNumber)}\n${line}`;
}

function buildNoWorkMarker({ reason, by }) {
  const actor = String(by || '').trim();
  if (!actor) {
    throw new Error('buildNoWorkMarker: by is required');
  }
  return `<!-- ${NO_WORK} reason=${escapeReason(reason)} by=${actor} -->`;
}

function buildNoWorkComment({ reason, by, prose }) {
  const line = prose || `No delivery work recorded (${String(reason || '').trim()}).`;
  return `${buildNoWorkMarker({ reason, by })}\n${line}`;
}

function buildMergedUnfinishedMarker(prNumber) {
  const pr = Number(prNumber);
  if (!Number.isInteger(pr) || pr < 1) {
    throw new Error('buildMergedUnfinishedMarker: pr must be a positive integer');
  }
  return `<!-- ${MERGED_UNFINISHED} pr=${pr} -->`;
}

function buildMergedUnfinishedComment(prNumber, prose) {
  const line =
    prose ||
    `PR #${prNumber} is merged but delivery Definition of Done is still incomplete; tick DoD then run finish-work --pr ${prNumber}.`;
  return `${buildMergedUnfinishedMarker(prNumber)}\n${line}`;
}

function parseDeliveredMarker(body) {
  const match = DELIVERED_MARKER.exec(String(body || ''));
  if (!match) {
    return null;
  }
  return { pr: Number(match[1]) };
}

function parseNoWorkMarker(body) {
  const match = NO_WORK_MARKER.exec(String(body || ''));
  if (!match) {
    return null;
  }
  let reason = match[1];
  if (reason.startsWith('"') && reason.endsWith('"')) {
    try {
      reason = JSON.parse(reason);
    } catch {
      reason = reason.slice(1, -1);
    }
  }
  return { reason: String(reason), by: match[2] || null };
}

function parseMergedUnfinishedMarker(body) {
  const match = MERGED_UNFINISHED_MARKER.exec(String(body || ''));
  if (!match) {
    return null;
  }
  return { pr: Number(match[1]) };
}

/** PR numbers that already have a `v2:merged-unfinished` alert on the issue (any author). */
function mergedUnfinishedAlertPrs(comments) {
  const prs = new Set();
  for (const comment of comments || []) {
    const parsed = parseMergedUnfinishedMarker(comment.body || '');
    if (parsed?.pr) {
      prs.add(parsed.pr);
    }
  }
  return prs;
}

/** Newest engine `v2:merged-unfinished` alert PR, if any. */
function latestMergedUnfinishedAlertPr(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  let latestAt = null;
  let pr = null;
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const parsed = parseMergedUnfinishedMarker(comment.body || '');
    if (!parsed) {
      continue;
    }
    const at = commentAtMs(comment);
    if (at != null && (latestAt == null || at > latestAt)) {
      latestAt = at;
      pr = parsed.pr;
    }
  }
  return pr;
}

function commentAtMs(comment) {
  const at = Date.parse(comment?.created_at || comment?.updated_at || '');
  return Number.isFinite(at) ? at : null;
}

/** Newest engine `v2:reopened` timestamp, if any. */
function latestReopenedAt(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  let latest = null;
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    if (!REOPENED_MARKER.test(comment.body || '')) {
      continue;
    }
    const at = commentAtMs(comment);
    if (at != null && (latest == null || at > latest)) {
      latest = at;
    }
  }
  return latest;
}

/**
 * `v2:no-work` markers before the latest `v2:reopened` do not block a later delivery close-out
 * (reopen rule).
 */
function listActiveNoWorkMarkers(comments, engineLogins) {
  const reopenedAt = latestReopenedAt(comments, engineLogins);
  const rows = [];
  for (const comment of comments || []) {
    const parsed = parseNoWorkMarker(comment.body || '');
    if (!parsed) {
      continue;
    }
    const at = commentAtMs(comment);
    if (reopenedAt != null && at != null && at < reopenedAt) {
      continue;
    }
    rows.push({
      ...parsed,
      at,
      author: comment.user?.login || null,
      commentId: comment.id ?? null,
    });
  }
  return rows.sort((a, b) => (a.at || 0) - (b.at || 0));
}

function findDeliveredMarkerForPr(comments, prNumber) {
  const want = Number(prNumber);
  for (const comment of comments || []) {
    const parsed = parseDeliveredMarker(comment.body || '');
    if (parsed?.pr === want) {
      return {
        ...parsed,
        author: comment.user?.login || null,
        at: commentAtMs(comment),
        commentId: comment.id ?? null,
      };
    }
  }
  return null;
}

module.exports = {
  DELIVERED,
  NO_WORK,
  MERGED_UNFINISHED,
  REOPENED,
  DELIVERED_MARKER,
  DELIVERY_RECORDED_LABEL,
  NO_WORK_MARKER,
  MERGED_UNFINISHED_MARKER,
  REOPENED_MARKER,
  buildDeliveredMarker,
  buildDeliveredComment,
  buildNoWorkMarker,
  buildNoWorkComment,
  buildMergedUnfinishedMarker,
  buildMergedUnfinishedComment,
  parseDeliveredMarker,
  parseNoWorkMarker,
  parseMergedUnfinishedMarker,
  mergedUnfinishedAlertPrs,
  latestMergedUnfinishedAlertPr,
  latestReopenedAt,
  listActiveNoWorkMarkers,
  findDeliveredMarkerForPr,
};
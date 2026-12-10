'use strict';

/**
 * Helpers for archiving idle AgathaTrack Cloud Agents (workflow + CLI).
 * Activity timestamp prefers message activity over coarse updatedAt when present.
 */

const DEFAULT_IDLE_HOURS = 24;
const DEFAULT_REPO = 'github.com/agathatrack/agathatrack';

/**
 * @param {string} url
 * @returns {string|null}
 */
function normalizeRepoKey(url) {
  if (!url) return null;
  const raw = String(url).trim().toLowerCase();
  const m = raw.match(/github\.com[/:]([^/]+)\/([^/.\s]+)/);
  if (m) return `github.com/${m[1]}/${m[2].replace(/\.git$/, '')}`;
  if (raw.startsWith('github.com/')) return raw.replace(/\.git$/, '');
  return null;
}

/** A usable timestamp from a number (ms) or string (ISO or numeric ms), else null. */
function parseTimestampMs(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const text = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(text)) {
    const n = Number(text);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const t = Date.parse(text);
  return Number.isFinite(t) && t > 0 ? t : null;
}

/** Tiers, most specific first. Each lists the ms and ISO field spellings; the newer valid value wins within a tier. */
const ACTIVITY_TIERS = [
  ['lastMessageActivityAtMs', 'lastMessageActivityAt'],
  ['lastActivityAtMs', 'lastActivityAt'],
  ['updatedAtMs', 'updatedAt'],
];

/**
 * Message activity, then generic activity, then `updatedAt`, whether the value is ISO or ms.
 * @param {object} agent
 * @returns {number|null}
 */
function resolveActivityAtMs(agent) {
  if (!agent || typeof agent !== 'object') return null;
  for (const tier of ACTIVITY_TIERS) {
    const values = tier.map((key) => parseTimestampMs(agent[key])).filter((v) => v !== null);
    if (values.length > 0) return Math.max(...values);
  }
  return null;
}

/**
 * @param {object} agent GET /v1/agents/{id} or list item
 * @param {string} repoKey normalized github.com/owner/repo
 */
function agentMatchesRepo(agent, repoKey) {
  const repos = agent.repos || agent.repoUrls || [];
  if (Array.isArray(repos) && repos.length > 0) {
    return repos.some((entry) => {
      const url = typeof entry === 'string' ? entry : entry?.url;
      return normalizeRepoKey(url) === repoKey;
    });
  }
  const fallback = agent.repoUrl || agent.repository || agent.repo;
  if (fallback) return normalizeRepoKey(fallback) === repoKey;
  return false;
}

/**
 * @param {object} opts
 * @returns {{ eligible: boolean, reason?: string, activityAtMs?: number }}
 */
function classifyIdleArchiveCandidate(agent, { now, idleMs, excludeBc, repoKey }) {
  const id = agent.id || agent.bcId;
  if (!id) return { eligible: false, reason: 'missing-id' };
  if (excludeBc && String(id) === String(excludeBc)) return { eligible: false, reason: 'excluded-bc' };
  const status = String(agent.status || '').toUpperCase();
  if (status === 'ARCHIVED') return { eligible: false, reason: 'already-archived' };
  if (status !== 'IDLE') return { eligible: false, reason: `status-${status || 'unknown'}` };
  const activityAtMs = resolveActivityAtMs(agent);
  if (!Number.isFinite(activityAtMs)) return { eligible: false, reason: 'no-activity-timestamp' };
  if (now - activityAtMs < idleMs) return { eligible: false, reason: 'not-idle-enough', activityAtMs };
  if (repoKey && !agentMatchesRepo(agent, repoKey)) return { eligible: false, reason: 'repo-mismatch', activityAtMs };
  return { eligible: true, activityAtMs };
}

function idleMsFromHours(hours) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0) return DEFAULT_IDLE_HOURS * 3600 * 1000;
  return h * 3600 * 1000;
}

module.exports = {
  DEFAULT_IDLE_HOURS,
  DEFAULT_REPO,
  normalizeRepoKey,
  parseTimestampMs,
  resolveActivityAtMs,
  agentMatchesRepo,
  classifyIdleArchiveCandidate,
  idleMsFromHours,
};
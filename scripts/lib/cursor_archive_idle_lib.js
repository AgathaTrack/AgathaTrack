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

/**
 * @param {object} agent
 * @returns {number|null}
 */
function resolveActivityAtMs(agent) {
  if (!agent || typeof agent !== 'object') return null;
  const msFields = ['lastMessageActivityAtMs', 'lastActivityAtMs', 'updatedAtMs'];
  for (const key of msFields) {
    const n = Number(agent[key]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const isoFields = ['lastMessageActivityAt', 'lastActivityAt', 'updatedAt', 'createdAt'];
  for (const key of isoFields) {
    const t = Date.parse(agent[key]);
    if (Number.isFinite(t)) return t;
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
  resolveActivityAtMs,
  agentMatchesRepo,
  classifyIdleArchiveCandidate,
  idleMsFromHours,
};
'use strict';

/**
 * @typedef {{ id: string, name?: string, status?: string, archived?: boolean, repoUrl?: string, url?: string }} IdleArchiveCandidate
 */

const AGATHATRACK_RE = /github\.com\/agathatrack\/agathatrack/i;

/**
 * Normalize repo URL from Cursor list payloads.
 * @param {IdleArchiveCandidate} row
 */
function agentRepoUrl(row) {
  const fromRepo = row.repos?.[0]?.url;
  if (fromRepo) {
    return String(fromRepo);
  }
  return String(row.repoUrl || '');
}

/**
 * @param {IdleArchiveCandidate} row
 * @param {string|null} repoFilter `agathatrack` slug or full URL substring; null = all repos
 */
function matchesRepoFilter(row, repoFilter) {
  if (!repoFilter) {
    return true;
  }
  const url = agentRepoUrl(row).toLowerCase();
  const needle = String(repoFilter).toLowerCase();
  return url.includes(needle) || AGATHATRACK_RE.test(url);
}

/**
 * @param {IdleArchiveCandidate[]} candidates
 * @param {{ excludeBcId?: string|null, repoFilter?: string|null, statuses?: Set<string> }} opts
 */
function filterIdleArchiveCandidates(candidates, opts = {}) {
  const statuses = opts.statuses ?? new Set(['IDLE', 'ERROR', 'EXPIRED']);
  const excludeBcId = opts.excludeBcId || null;
  const repoFilter = opts.repoFilter ?? 'agathatrack/agathatrack';

  return candidates.filter((row) => {
    if (!row?.id) {
      return false;
    }
    if (excludeBcId && row.id === excludeBcId) {
      return false;
    }
    if (row.archived) {
      return false;
    }
    const status = String(row.status || '').toUpperCase();
    if (!statuses.has(status)) {
      return false;
    }
    if (!matchesRepoFilter(row, repoFilter)) {
      return false;
    }
    return true;
  });
}

/**
 * Resolve Cursor User API key from env (dashboard / Actions).
 */
function resolveCursorUserApiKey() {
  return (
    process.env.cursor_api_key ||
    process.env.CURSOR_API_KEY ||
    process.env.OWNER_CURSOR_API_KEY ||
    process.env.CLOUD_AGENT_USER_API_KEY ||
    ''
  ).trim();
}

module.exports = {
  agentRepoUrl,
  filterIdleArchiveCandidates,
  matchesRepoFilter,
  resolveCursorUserApiKey,
};
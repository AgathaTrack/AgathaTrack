'use strict';

/**
 * Pure rules for archiving idle Cloud Agents. Thresholds and their justification live in
 * docs/agent-efficiency/pr-review-cost-efficiency.md §Cloud Agent session lifetime (one place).
 *
 * An agent is archivable only when ALL hold:
 *   - it has an id, is not archived already, is not the excluded (current) agent;
 *   - its status is terminal-ish (IDLE / ERROR / EXPIRED by default; never RUNNING);
 *   - its repo matches the filter;
 *   - it is not the launch agent of an issue still marked `busy`;
 *   - it has a parseable activity timestamp (lastActivityAt / updatedAt; createdAt is never used,
 *     because a long-lived agent with recent activity still has an old createdAt);
 *   - that timestamp is at least `idleHours` old.
 * Anything else is skipped with a reason, so the dry run shows why.
 */

const HOUR_MS = 60 * 60 * 1000;

/** Matches the pipeline watchdog window (.github/pipeline-agents.json limits.stalledInactivityHours). */
const DEFAULT_IDLE_HOURS = 24;

const DEFAULT_STATUSES = new Set(['IDLE', 'ERROR', 'EXPIRED']);

const AGATHATRACK_RE = /github\.com\/agathatrack\/agathatrack/i;

/** Engine launch markers on issues: `<!-- v2:launch run=… agent=bc-… purpose=… -->`. */
const LAUNCH_MARKER_RE = /<!--\s*v2:launch[\w-]*[^>]*?\bagent=([\w-]+)/g;

/**
 * @typedef {{
 *   id: string, name?: string, status?: string, archived?: boolean,
 *   repoUrl?: string, repos?: Array<{url?: string}>, url?: string,
 *   lastActivityAt?: string|number, updatedAt?: string|number
 * }} IdleArchiveCandidate
 */

/**
 * Normalise one agent payload (list row or GET /v1/agents/{id}) to the fields the rules use.
 * @param {Record<string, unknown>} item
 * @returns {IdleArchiveCandidate}
 */
function normalizeAgentPayload(item) {
  const src = item && typeof item === 'object' ? item : {};
  return {
    id: String(src.id || src.bcId || ''),
    name: src.name,
    status: src.status,
    archived: src.archived ?? src.isArchived,
    repoUrl: src.repoUrl,
    repos: src.repos,
    url: src.url,
    lastActivityAt: src.lastActivityAt,
    updatedAt: src.updatedAt,
  };
}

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
 * Parse a timestamp field. Numbers are epoch ms (values below 1e11 are treated as epoch seconds).
 * @returns {number|null}
 */
function parseTimeMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e11 ? value * 1000 : value;
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Most recent activity we can see: the newer of lastActivityAt and updatedAt. Null when neither parses.
 * @param {IdleArchiveCandidate} row
 * @returns {number|null}
 */
function agentActivityMs(row) {
  const times = [parseTimeMs(row.lastActivityAt), parseTimeMs(row.updatedAt)].filter((t) => t !== null);
  return times.length > 0 ? Math.max(...times) : null;
}

/**
 * Agent ids named by engine launch markers in issue comment bodies.
 * @param {string[]} bodies
 * @returns {Set<string>}
 */
function launchAgentIdsFromCommentBodies(bodies) {
  const ids = new Set();
  for (const body of bodies || []) {
    for (const match of String(body || '').matchAll(LAUNCH_MARKER_RE)) {
      ids.add(match[1]);
    }
  }
  return ids;
}

/**
 * Turn busy-issue facts into protected agent ids. An issue marked `busy` with no launch marker names
 * no agent, so the script cannot prove which Cloud Agent is running it: those issues are reported
 * and block --apply rather than being guessed at.
 * @param {Array<{ number: number, agentIds: string[] }>} busyIssues
 * @returns {{ protectedIds: Set<string>, unattributed: number[] }}
 */
function assessBusyIssues(busyIssues) {
  const protectedIds = new Set();
  const unattributed = [];
  for (const issue of busyIssues || []) {
    if (!issue.agentIds || issue.agentIds.length === 0) {
      unattributed.push(issue.number);
      continue;
    }
    for (const id of issue.agentIds) {
      protectedIds.add(id);
    }
  }
  return { protectedIds, unattributed };
}

/**
 * Decide which candidates may be archived. Each skipped row carries a reason for the dry-run report.
 * @param {IdleArchiveCandidate[]} candidates
 * @param {{
 *   excludeBcId?: string|null, repoFilter?: string|null, statuses?: Set<string>,
 *   idleHours?: number, now?: number, busyAgentIds?: Set<string>
 * }} opts
 * @returns {{ archive: Array<{ id: string, name?: string, status?: string, url?: string, idle_hours: number }>,
 *   skipped: Array<{ id: string, reason: string }> }}
 */
function classifyIdleArchiveCandidates(candidates, opts = {}) {
  const statuses = opts.statuses ?? DEFAULT_STATUSES;
  const excludeBcId = opts.excludeBcId || null;
  const repoFilter = opts.repoFilter ?? 'agathatrack/agathatrack';
  const idleHours = opts.idleHours ?? DEFAULT_IDLE_HOURS;
  const now = opts.now ?? Date.now();
  const busyAgentIds = opts.busyAgentIds ?? new Set();

  const archive = [];
  const skipped = [];
  for (const row of candidates || []) {
    if (!row?.id) {
      skipped.push({ id: '', reason: 'no-id' });
      continue;
    }
    if (excludeBcId && row.id === excludeBcId) {
      skipped.push({ id: row.id, reason: 'excluded' });
      continue;
    }
    if (row.archived) {
      skipped.push({ id: row.id, reason: 'archived' });
      continue;
    }
    const status = String(row.status || '').toUpperCase();
    if (!statuses.has(status)) {
      skipped.push({ id: row.id, reason: `status:${status || 'unknown'}` });
      continue;
    }
    if (!matchesRepoFilter(row, repoFilter)) {
      skipped.push({ id: row.id, reason: 'repo' });
      continue;
    }
    if (busyAgentIds.has(row.id)) {
      skipped.push({ id: row.id, reason: 'busy-on-issue' });
      continue;
    }
    const activity = agentActivityMs(row);
    if (activity === null) {
      skipped.push({ id: row.id, reason: 'no-activity-timestamp' });
      continue;
    }
    const idleMs = now - activity;
    if (idleMs < idleHours * HOUR_MS) {
      skipped.push({ id: row.id, reason: 'recent' });
      continue;
    }
    archive.push({
      id: row.id,
      name: row.name,
      status: row.status,
      url: row.url,
      idle_hours: Math.floor(idleMs / HOUR_MS),
    });
  }
  return { archive, skipped };
}

/**
 * Backwards-compatible list form: the agents that may be archived.
 * @param {IdleArchiveCandidate[]} candidates
 * @param {Parameters<typeof classifyIdleArchiveCandidates>[1]} [opts]
 */
function filterIdleArchiveCandidates(candidates, opts = {}) {
  return classifyIdleArchiveCandidates(candidates, opts).archive.map((row) => ({ id: row.id, name: row.name, status: row.status, url: row.url }));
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
  DEFAULT_IDLE_HOURS,
  HOUR_MS,
  agentActivityMs,
  agentRepoUrl,
  assessBusyIssues,
  classifyIdleArchiveCandidates,
  filterIdleArchiveCandidates,
  launchAgentIdsFromCommentBodies,
  matchesRepoFilter,
  normalizeAgentPayload,
  parseTimeMs,
  resolveCursorUserApiKey,
};

#!/usr/bin/env node
'use strict';

/**
 * Archive idle / errored Cloud Agents (reversible) so finished sessions stop accruing wake cost.
 *
 * Dry run is the default. Nothing is archived without --apply, and --apply is refused unless the
 * busy check ran cleanly (every busy issue has an attributable agent). Rules and thresholds:
 * docs/agent-efficiency/pr-review-cost-efficiency.md §Cloud Agent session lifetime.
 *
 * Requires a Cursor User API key: CURSOR_API_KEY or cursor_api_key in the environment.
 * The busy check requires GITHUB_TOKEN (or GH_TOKEN) with issues read; GITHUB_REPOSITORY selects the repo.
 *
 * Usage:
 *   node scripts/cursor_archive_idle_agents.js --dry-run
 *   node scripts/cursor_archive_idle_agents.js --dry-run --idle-hours 48 --exclude-bc bc-…
 *   node scripts/cursor_archive_idle_agents.js --apply --exclude-bc bc-…
 *   node scripts/cursor_archive_idle_agents.js --apply --ids-file /path/to/bc-ids.txt
 */

const fs = require('fs');
const path = require('path');
const { archiveAgent, getAgent, listAgents } = require('./lib/cursor_agents_api');
const { loadBusyIssueAgentIds } = require('./lib/cursor_archive_busy_issues');
const {
  DEFAULT_IDLE_HOURS,
  assessBusyIssues,
  classifyIdleArchiveCandidates,
  normalizeAgentPayload,
  resolveCursorUserApiKey,
} = require('./lib/cursor_archive_idle_agents_lib');

const DEFAULT_REPO_FILTER = 'agathatrack/agathatrack';
const DEFAULT_GITHUB_REPO = 'AgathaTrack/AgathaTrack';

function parseArgv(argv) {
  const out = {
    apply: false,
    excludeBc: null,
    idsFile: null,
    repoFilter: DEFAULT_REPO_FILTER,
    idleHours: DEFAULT_IDLE_HOURS,
    limit: 100,
    max: 10_000,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      out.apply = true;
    } else if (arg === '--dry-run') {
      out.apply = false;
    } else if (arg === '--exclude-bc' && argv[i + 1]) {
      out.excludeBc = argv[++i];
    } else if (arg === '--ids-file' && argv[i + 1]) {
      out.idsFile = argv[++i];
    } else if (arg === '--repo' && argv[i + 1]) {
      out.repoFilter = argv[++i];
    } else if (arg === '--idle-hours' && argv[i + 1]) {
      out.idleHours = Number(argv[++i]);
    } else if (arg === '--max' && argv[i + 1]) {
      out.max = Number(argv[++i]);
    }
  }
  if (!Number.isFinite(out.idleHours) || out.idleHours <= 0) {
    throw new Error('--idle-hours must be a positive number');
  }
  return out;
}

/**
 * @param {string} apiKey
 * @param {number} pageLimit
 */
async function fetchAllAgents(apiKey, pageLimit) {
  const rows = [];
  let cursor;
  for (;;) {
    const page = await listAgents(apiKey, { limit: pageLimit, cursor, includeArchived: false });
    if (!page.ok) {
      throw new Error(
        `list agents failed (${page.status}): ${JSON.stringify(page.payload).slice(0, 400)}`,
      );
    }
    const items = page.payload?.agents || page.payload?.items || [];
    for (const item of items) {
      rows.push(normalizeAgentPayload(item));
    }
    cursor = page.payload?.nextCursor;
    if (!cursor || items.length === 0) {
      break;
    }
  }
  return rows;
}

/** GET each id so status and timestamps are real; a row without them is skipped, never guessed. */
async function fetchAgentsByIds(apiKey, ids) {
  const rows = [];
  for (const id of ids) {
    const res = await getAgent(apiKey, id);
    if (!res.ok) {
      rows.push({ id, status: `HTTP_${res.status}` });
      continue;
    }
    const body = res.payload?.agent ?? res.payload;
    rows.push(normalizeAgentPayload({ ...body, id: body?.id || id }));
  }
  return rows;
}

function readIdsFile(idsFile) {
  const text = fs.readFileSync(idsFile, 'utf8');
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

/**
 * Busy check: which agents are attached to issues still marked busy. Never throws; reports status.
 */
async function busyCheck() {
  const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  const repo = (process.env.GITHUB_REPOSITORY || DEFAULT_GITHUB_REPO).trim();
  if (!token) {
    return { status: 'unavailable', reason: 'no GITHUB_TOKEN/GH_TOKEN', busyAgentIds: new Set(), unattributed: [] };
  }
  try {
    const busyIssues = await loadBusyIssueAgentIds({ token, repo });
    const { protectedIds, unattributed } = assessBusyIssues(busyIssues);
    return {
      status: 'ok',
      reason: null,
      busy_issues: busyIssues.length,
      busyAgentIds: protectedIds,
      unattributed,
    };
  } catch (err) {
    return { status: 'unavailable', reason: String(err.message || err), busyAgentIds: new Set(), unattributed: [] };
  }
}

function countBy(rows) {
  const out = {};
  for (const row of rows) {
    out[row.reason] = (out[row.reason] || 0) + 1;
  }
  return out;
}

async function main() {
  const opts = parseArgv(process.argv);
  const apiKey = resolveCursorUserApiKey();
  if (!apiKey) {
    console.error(
      'cursor_archive_idle_agents: set CURSOR_API_KEY or cursor_api_key (Cursor dashboard → API Keys)',
    );
    process.exit(1);
  }

  const candidates = opts.idsFile
    ? await fetchAgentsByIds(apiKey, readIdsFile(path.resolve(opts.idsFile)))
    : await fetchAllAgents(apiKey, opts.limit);

  const busy = await busyCheck();
  const { archive, skipped } = classifyIdleArchiveCandidates(candidates, {
    excludeBcId: opts.excludeBc,
    repoFilter: opts.repoFilter,
    idleHours: opts.idleHours,
    busyAgentIds: busy.busyAgentIds,
  });
  const archivable = archive.slice(0, opts.max);

  const summary = {
    mode: opts.apply ? 'apply' : 'dry-run',
    repo_filter: opts.repoFilter,
    idle_hours: opts.idleHours,
    exclude_bc: opts.excludeBc,
    scanned: candidates.length,
    busy_check: {
      status: busy.status,
      reason: busy.reason,
      busy_issues: busy.busy_issues ?? null,
      busy_issues_without_agent: busy.unattributed,
    },
    skipped_by_reason: countBy(skipped),
    apply_allowed: busy.status === 'ok' && busy.unattributed.length === 0,
    matched: archivable.length,
    agents: archivable,
  };
  console.log(JSON.stringify(summary, null, 2));

  if (!opts.apply) {
    console.error(
      `dry-run only — ${archivable.length} agent(s) would be archived; re-run with --apply`,
    );
    process.exit(0);
  }

  if (busy.status !== 'ok') {
    console.error(`refusing --apply: busy check unavailable (${busy.reason})`);
    process.exit(2);
  }
  if (busy.unattributed.length > 0) {
    console.error(
      `refusing --apply: busy issue(s) with no engine launch marker: ${busy.unattributed.join(', ')}. ` +
        'Clear or resolve those busy labels first; their agent cannot be identified.',
    );
    process.exit(2);
  }

  const results = { archived: [], failed: [] };
  for (const row of archivable) {
    const res = await archiveAgent(apiKey, row.id);
    if (res.ok) {
      results.archived.push(row.id);
    } else {
      results.failed.push({ id: row.id, status: res.status, payload: res.payload });
    }
  }
  console.log(JSON.stringify({ apply_results: results }, null, 2));
  process.exit(results.failed.length > 0 ? 1 : 0);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { main, parseArgv, fetchAllAgents };

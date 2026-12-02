#!/usr/bin/env node
'use strict';

/**
 * Archive idle / errored Cloud Agents (reversible) to stop subscription wakes on stale sessions.
 *
 * Requires a Cursor User API key: CURSOR_API_KEY or cursor_api_key in the environment
 * (Cursor dashboard → API Keys; add under Cloud Agents → Secrets for agent runs).
 *
 * Usage:
 *   node scripts/cursor_archive_idle_agents.js --dry-run
 *   node scripts/cursor_archive_idle_agents.js --apply --exclude-bc bc-db487064-...
 *   node scripts/cursor_archive_idle_agents.js --apply --ids-file /path/to/bc-ids.txt
 */

const fs = require('fs');
const path = require('path');
const { archiveAgent, listAgents } = require('./lib/cursor_agents_api');
const {
  filterIdleArchiveCandidates,
  resolveCursorUserApiKey,
} = require('./lib/cursor_archive_idle_agents_lib');

const DEFAULT_REPO_FILTER = 'agathatrack/agathatrack';

function parseArgv(argv) {
  const out = {
    apply: false,
    excludeBc: null,
    idsFile: null,
    repoFilter: DEFAULT_REPO_FILTER,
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
    } else if (arg === '--max' && argv[i + 1]) {
      out.max = Number(argv[++i]);
    }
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
      const id = item.id || item.bcId;
      rows.push({
        id,
        name: item.name,
        status: item.status,
        archived: item.archived ?? item.isArchived,
        repoUrl: item.repoUrl,
        repos: item.repos,
        url: item.url,
      });
    }
    cursor = page.payload?.nextCursor;
    if (!cursor || items.length === 0) {
      break;
    }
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

async function main() {
  const opts = parseArgv(process.argv);
  const apiKey = resolveCursorUserApiKey();
  if (!apiKey) {
    console.error(
      'cursor_archive_idle_agents: set CURSOR_API_KEY or cursor_api_key (Cursor dashboard → API Keys)',
    );
    process.exit(1);
  }

  let candidates;
  if (opts.idsFile) {
    const ids = readIdsFile(path.resolve(opts.idsFile));
    candidates = ids.map((id) => ({ id, status: 'IDLE' }));
  } else {
    candidates = await fetchAllAgents(apiKey, opts.limit);
  }

  const filtered = filterIdleArchiveCandidates(candidates, {
    excludeBcId: opts.excludeBc,
    repoFilter: opts.repoFilter,
  }).slice(0, opts.max);

  const summary = {
    mode: opts.apply ? 'apply' : 'dry-run',
    repo_filter: opts.repoFilter,
    exclude_bc: opts.excludeBc,
    matched: filtered.length,
    agents: filtered.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
      url: row.url,
    })),
  };
  console.log(JSON.stringify(summary, null, 2));

  if (!opts.apply) {
    console.error(
      `dry-run only — ${filtered.length} agent(s) would be archived; re-run with --apply`,
    );
    process.exit(0);
  }

  const results = { archived: [], failed: [] };
  for (const row of filtered) {
    const res = await archiveAgent(apiKey, row.id);
    if (res.ok) {
      results.archived.push(row.id);
    } else {
      results.failed.push({
        id: row.id,
        status: res.status,
        payload: res.payload,
      });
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
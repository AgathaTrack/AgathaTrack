#!/usr/bin/env node
'use strict';

/**
 * Archive idle Cloud Agents for AgathaTrack (manual workflow; dry-run default).
 *
 * Usage:
 *   node scripts/cursor_archive_idle_agents.js --dry-run --exclude-bc bc-...
 *   node scripts/cursor_archive_idle_agents.js --apply --exclude-bc bc-...
 *
 * Requires CURSOR_API_KEY or cursor_api_key. Never logs the key.
 */

const { CURSOR_API_BASE } = require('../.github/scripts/execute-plan-launch');
const {
  DEFAULT_IDLE_HOURS,
  DEFAULT_REPO,
  classifyIdleArchiveCandidate,
  idleMsFromHours,
  normalizeRepoKey,
} = require('./lib/cursor_archive_idle_lib');

const FETCH_TIMEOUT_MS = 30_000;
const PAGE_LIMIT = 100;
const GET_DELAY_MS = 50;

function usage() {
  console.error(
    'Usage: node scripts/cursor_archive_idle_agents.js (--dry-run|--apply) --exclude-bc <bc-id> [--idle-hours N] [--repo github.com/owner/repo]',
  );
}

function parseArgs(argv) {
  let apply = false;
  let dryRun = false;
  let excludeBc = '';
  let idleHours = DEFAULT_IDLE_HOURS;
  let repoKey = DEFAULT_REPO;
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') apply = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--exclude-bc') {
      excludeBc = argv[++i] || '';
    } else if (arg === '--idle-hours') {
      idleHours = Number(argv[++i]);
    } else if (arg === '--repo') {
      const raw = argv[++i] || '';
      const normalized = normalizeRepoKey(raw);
      if (!normalized) {
        console.error(`Invalid --repo (expected github.com/owner/repo URL): ${raw}`);
        process.exit(2);
      }
      repoKey = normalized;
    } else if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    }
  }
  if (!apply && !dryRun) dryRun = true;
  if (apply && dryRun) {
    console.error('Choose exactly one of --dry-run or --apply');
    process.exit(2);
  }
  if (!excludeBc) {
    usage();
    process.exit(2);
  }
  return { apply, dryRun, excludeBc, idleHours, repoKey };
}

async function cursorFetch(fetchFn, apiKey, method, path, body) {
  const response = await fetchFn(`${CURSOR_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) {
    throw new Error(`Cursor ${method} ${path} (${response.status}): ${JSON.stringify(payload).slice(0, 300)}`);
  }
  return payload;
}

async function listAgentPages(fetchFn, apiKey) {
  const items = [];
  let cursor;
  do {
    const qs = new URLSearchParams({ limit: String(PAGE_LIMIT), includeArchived: 'false' });
    if (cursor) qs.set('cursor', cursor);
    const page = await cursorFetch(fetchFn, apiKey, 'GET', `/v1/agents?${qs}`);
    items.push(...(page.items || []));
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run(opts, deps = {}) {
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const apiKey = deps.apiKey || process.env.CURSOR_API_KEY || process.env.cursor_api_key;
  if (!apiKey) {
    throw new Error('CURSOR_API_KEY (or cursor_api_key) is required');
  }
  const now = deps.now ?? Date.now();
  const idleMs = idleMsFromHours(opts.idleHours);
  const list = await listAgentPages(fetchFn, apiKey);
  const results = { scanned: list.length, candidates: 0, archived: 0, lines: [] };

  for (const summary of list) {
    await sleep(deps.getDelayMs ?? GET_DELAY_MS);
    const agent = await cursorFetch(fetchFn, apiKey, 'GET', `/v1/agents/${summary.id}`);
    const verdict = classifyIdleArchiveCandidate(agent, {
      now,
      idleMs,
      excludeBc: opts.excludeBc,
      repoKey: opts.repoKey,
    });
    if (!verdict.eligible) continue;
    results.candidates += 1;
    const idleH = Math.floor((now - verdict.activityAtMs) / 3600000);
    const line = `${agent.id}\t${agent.status}\tidle~${idleH}h\t${agent.name || ''}`.trim();
    results.lines.push(line);
    if (opts.apply) {
      await cursorFetch(fetchFn, apiKey, 'POST', `/v1/agents/${agent.id}/archive`);
      results.archived += 1;
    }
  }

  return results;
}

async function main() {
  const opts = parseArgs(process.argv);
  const results = await run(opts);
  const mode = opts.apply ? 'apply' : 'dry-run';
  console.log(`cursor_archive_idle_agents: mode=${mode} repo=${opts.repoKey} idleHours=${opts.idleHours}`);
  console.log(`scanned=${results.scanned} candidates=${results.candidates} archived=${results.archived}`);
  for (const line of results.lines) console.log(line);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = { parseArgs, run, cursorFetch, listAgentPages };
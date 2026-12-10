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
const { readOwnershipView } = require('./lib/cursor_archive_ownership');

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

function githubGetter(deps) {
  if (deps.githubGetJson) return deps.githubGetJson;
  const token = deps.githubToken || process.env.GITHUB_TOKEN;
  if (!token) return null;
  const fetchFn = deps.fetchFn || globalThis.fetch;
  return async (path) => {
    const response = await fetchFn(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`GitHub GET ${path} (${response.status})`);
    return JSON.parse(await response.text());
  };
}

function loadOwnershipConfig(deps) {
  // A config that cannot be loaded makes the ownership mapping unknown: let the error surface (incomplete scan).
  const configLib = require('./issue_pipeline_v2_config');
  const config = deps.pipelineConfig || (deps.loadConfigFn || configLib.loadConfig)();
  const claudeAgentLogins = new Set(
    (config.agents || []).map((a) => a.id || a.login).filter((id) => configLib.resolveAgent(config, id)?.runner === 'claude'),
  );
  return { engineLogins: config.engine?.logins || [], claudeAgentLogins };
}

/**
 * Ownership reader: full REST read of open issues and comments for the repository. Returns a function so the
 * view can be refreshed before each write.
 */
function ownershipReader(opts, deps, nowFn) {
  if (deps.readOwnership) return deps.readOwnership;
  const getJson = githubGetter(deps);
  const [, owner, repo] = String(opts.repoKey || '').split('/');
  return async () => {
    let cfg;
    try {
      cfg = loadOwnershipConfig(deps);
    } catch (error) {
      return { complete: false, error: `pipeline config: ${String(error?.message || error).slice(0, 200)}`, protectedIds: new Map(), unresolved: [], nonCursor: 0, issuesScanned: 0 };
    }
    if (!getJson) return { complete: false, error: 'GITHUB_TOKEN is required to read ownership', protectedIds: new Map(), unresolved: [], nonCursor: 0, issuesScanned: 0 };
    return readOwnershipView({
      getJson,
      owner,
      repo,
      now: nowFn(),
      idleMs: idleMsFromHours(opts.idleHours),
      ...cfg,
    });
  };
}

async function run(opts, deps = {}) {
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const apiKey = deps.apiKey || process.env.CURSOR_API_KEY || process.env.cursor_api_key;
  if (!apiKey) {
    throw new Error('CURSOR_API_KEY (or cursor_api_key) is required');
  }
  const nowFn = () => deps.now ?? Date.now();
  const now = nowFn();
  const idleMs = idleMsFromHours(opts.idleHours);
  const classifyOpts = { idleMs, excludeBc: opts.excludeBc, repoKey: opts.repoKey };
  const readOwnership = ownershipReader(opts, deps, nowFn);
  const results = {
    scanned: 0,
    candidates: 0,
    archived: 0,
    skipped: { ineligible: 0, owned: 0 },
    unresolved: 0,
    ownershipComplete: true,
    refused: null,
    stopped: null,
    lines: [],
  };

  // Ownership first: apply must refuse before any write when it is incomplete or unresolved.
  let view = await readOwnership();
  results.ownershipComplete = Boolean(view.complete);
  results.unresolved = view.unresolved?.length || 0;
  if (opts.apply && (!view.complete || view.unresolved.length > 0)) {
    results.refused = !view.complete
      ? `ownership read incomplete: ${view.error || 'unknown'}`
      : `unresolved ownership: ${view.unresolved.map((u) => `#${u.issue} ${u.reason}`).join(', ')}`;
    return results;
  }

  const list = await listAgentPages(fetchFn, apiKey);
  results.scanned = list.length;

  for (const summary of list) {
    await sleep(deps.getDelayMs ?? GET_DELAY_MS);
    const agent = await cursorFetch(fetchFn, apiKey, 'GET', `/v1/agents/${summary.id}`);
    const verdict = classifyIdleArchiveCandidate(agent, { now, ...classifyOpts });
    if (!verdict.eligible) {
      results.skipped.ineligible += 1;
      continue;
    }
    if (view.protectedIds.has(String(agent.id))) {
      results.skipped.owned += 1;
      continue;
    }
    results.candidates += 1;
    const idleH = Math.floor((now - verdict.activityAtMs) / 3600000);
    const line = `${agent.id}\t${agent.status}\tidle~${idleH}h\t${agent.name || ''}`.trim();
    results.lines.push(line);
    if (!opts.apply) continue;

    // Recheck near the write: fresh ownership, then fresh Cursor status and activity, then the write.
    try {
      view = await readOwnership();
      if (!view.complete || view.unresolved.length > 0) {
        results.stopped = !view.complete
          ? `ownership refresh incomplete: ${view.error || 'unknown'}`
          : `ownership became unresolved: ${view.unresolved.map((u) => `#${u.issue} ${u.reason}`).join(', ')}`;
        break;
      }
      const fresh = await cursorFetch(fetchFn, apiKey, 'GET', `/v1/agents/${agent.id}`);
      const recheck = classifyIdleArchiveCandidate(fresh, { now: nowFn(), ...classifyOpts });
      if (!recheck.eligible || view.protectedIds.has(String(agent.id))) {
        results.skipped[recheck.eligible ? 'owned' : 'ineligible'] += 1;
        results.candidates -= 1;
        results.lines.pop();
        continue;
      }
      await cursorFetch(fetchFn, apiKey, 'POST', `/v1/agents/${agent.id}/archive`);
      results.archived += 1;
    } catch (error) {
      results.stopped = `recheck or archive failed for ${agent.id}: ${String(error?.message || error).slice(0, 200)}`;
      break;
    }
  }

  return results;
}

async function main() {
  const opts = parseArgs(process.argv);
  const results = await run(opts);
  const mode = opts.apply ? 'apply' : 'dry-run';
  console.log(`cursor_archive_idle_agents: mode=${mode} repo=${opts.repoKey} idleHours=${opts.idleHours}`);
  console.log(
    `scanned=${results.scanned} candidates=${results.candidates} archived=${results.archived} ` +
      `skipped_ineligible=${results.skipped.ineligible} skipped_owned=${results.skipped.owned} ` +
      `unresolved=${results.unresolved} ownership=${results.ownershipComplete ? 'complete' : 'INCOMPLETE'}`,
  );
  if (!results.ownershipComplete) {
    console.log('WARNING: ownership read incomplete; this is not an empty complete result. Apply is refused.');
  }
  for (const line of results.lines) console.log(line);
  if (results.refused) {
    console.error(`REFUSED (no archive writes made): ${results.refused}`);
    process.exit(3);
  }
  if (results.stopped) {
    console.error(`STOPPED after ${results.archived} archive write(s): ${results.stopped}`);
    process.exit(3);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = { parseArgs, run, cursorFetch, listAgentPages };
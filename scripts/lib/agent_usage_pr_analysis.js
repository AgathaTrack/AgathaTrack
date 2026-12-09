'use strict';

/**
 * Pull-request side of the weekly agent usage report. Categories are a
 * title-keyword HEURISTIC, not a classification. Near-duplicate detection is
 * normalised-title token Jaccard (on the opened set). Fetching uses `gh api` REST search only
 * (no `gh pr`, no GraphQL), and the runner is injectable for tests.
 */

const { execFileSync } = require('child_process');

const DAY_MS = 86_400_000;
const DUPLICATE_THRESHOLD = 0.6;
const DEFAULT_REPO = 'AgathaTrack/AgathaTrack';

/** First matching rule wins; anything unmatched is "product". */
const CATEGORY_RULES = [
  ['sync', /\bsync\b|merge commit|->|→|\bmerge (main|origin|develop)\b/i],
  ['deps', /dependabot|\bbump\b|\bdeps?\b|dependenc|\bupgrade\b/i],
  ['agent-pipeline-infra', /pipeline|babysit|execute[- ]plan|cursor|\bagents?\b|\bci\b|workflow|runner|skill|pre-push|governance|\bscripts?\b|\be2e\b|\buat\b|\blint\b/i],
];

function categorise(title) {
  for (const [name, pattern] of CATEGORY_RULES) {
    if (pattern.test(title)) return name;
  }
  return 'product';
}

/**
 * Drop "(#123)" references, everything from a trailing "Refs" onwards, and
 * punctuation, then return the lowercase token set.
 */
function titleTokens(title) {
  const cleaned = String(title)
    .replace(/\(#\d+\)/g, ' ')
    .replace(/\bRefs\b.*$/i, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  return new Set(cleaned.split(/\s+/).filter(Boolean));
}

function jaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return shared / (a.size + b.size - shared);
}

const HAS = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);

/** One result list: a bare array or a search envelope. Truncated or incomplete envelopes are rejected. */
function listFrom(json, label) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.items)) {
    if (json.incomplete_results === true) {
      throw new Error(`${label}: GitHub marked the search result incomplete (incomplete_results: true); re-run it`);
    }
    if (Number.isInteger(json.total_count) && json.total_count > json.items.length) {
      throw new Error(`${label}: truncated, ${json.items.length} of ${json.total_count} PRs present; fetch every page or narrow the window`);
    }
    return json.items;
  }
  throw new Error(`${label} must be an array of PRs or a search result with an "items" array`);
}

/**
 * Offline PR input contract (--prs). Either
 *   - a list (array or `{ items }` search envelope): every PR opened OR merged in the window, or
 *   - `{ "opened": <list>, "merged": <list> }`: the two searches (created: and merged:) kept apart.
 * Each PR is a search item (`number, title, state, created_at, pull_request.merged_at`) or the flat form
 * (`number, title, state, createdAt, mergedAt`). The merge date must be present: a timestamp, or an explicit
 * null for a PR that is not merged. A missing field is rejected, since it cannot be told from "not merged".
 */
function prItemsFrom(json) {
  if (json && !Array.isArray(json) && (HAS(json, 'opened') || HAS(json, 'merged'))) {
    if (!HAS(json, 'opened') || !HAS(json, 'merged')) {
      throw new Error('PR JSON with groups needs both "opened" and "merged"');
    }
    return {
      shape: 'two-groups',
      items: [...listFrom(json.opened, '"opened"'), ...listFrom(json.merged, '"merged"')],
    };
  }
  return { shape: 'single-list', items: listFrom(json, 'PR JSON') };
}

function normalisePr(item) {
  const pr = item.pull_request ?? {};
  const mergedKey = [[pr, 'merged_at'], [item, 'merged_at'], [item, 'mergedAt']].find(([o, k]) => HAS(o, k));
  const created = item.created_at ?? item.createdAt;
  return {
    number: item.number,
    title: String(item.title ?? ''),
    state: item.state === 'open' ? 'open' : 'closed',
    createdAt: created ?? null,
    mergedAt: mergedKey ? (mergedKey[0][mergedKey[1]] ?? null) : undefined,
    url: item.html_url ?? item.url ?? null,
  };
}

/** Normalise, validate and de-duplicate by PR number. */
function normalisePrs(items) {
  const byNumber = new Map();
  const problems = [];
  for (const item of items) {
    const pr = normalisePr(item);
    if (!Number.isInteger(pr.number)) { problems.push('a PR without a number'); continue; }
    if (!Number.isFinite(Date.parse(pr.createdAt))) { problems.push(`#${pr.number}: missing or invalid created date`); continue; }
    if (pr.mergedAt === undefined) { problems.push(`#${pr.number}: merge date field missing (use null when not merged)`); continue; }
    if (pr.mergedAt !== null && !Number.isFinite(Date.parse(pr.mergedAt))) { problems.push(`#${pr.number}: invalid merge date`); continue; }
    const seen = byNumber.get(pr.number);
    if (seen && seen.mergedAt !== pr.mergedAt) {
      problems.push(`#${pr.number}: appears twice with different merge dates`);
      continue;
    }
    byNumber.set(pr.number, pr);
  }
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join('; ');
    throw new Error(`PR input is incomplete: ${shown}${problems.length > 5 ? `; and ${problems.length - 5} more` : ''}`);
  }
  return [...byNumber.values()];
}

function nearDuplicatePairs(prs) {
  const tokenised = prs.map((p) => ({ number: p.number, title: p.title, tokens: titleTokens(p.title) }));
  const pairs = [];
  for (let i = 0; i < tokenised.length; i++) {
    for (let j = i + 1; j < tokenised.length; j++) {
      const similarity = jaccard(tokenised[i].tokens, tokenised[j].tokens);
      if (similarity >= DUPLICATE_THRESHOLD) {
        pairs.push({
          similarity,
          a: { number: tokenised[i].number, title: tokenised[i].title },
          b: { number: tokenised[j].number, title: tokenised[j].title },
        });
      }
    }
  }
  return pairs.sort((x, y) => y.similarity - x.similarity || x.a.number - y.a.number || x.b.number - y.b.number);
}

function inWindow(iso, start, end) {
  if (iso == null) return false;
  const t = Date.parse(iso);
  return t >= start && t < end;
}

/**
 * Count PRs in an inclusive UTC window: opened by createdAt, merged by mergedAt (a PR opened earlier counts
 * as merged here; one merged after the window does not). Categories use the same event dates; near-duplicates
 * use the opened set.
 * @param {unknown[]} items raw PR objects (search-result shape or flattened)
 * @param {{ from: string, to: string, totalTokens: number }} opts
 */
function analysePullRequests(items, opts) {
  const start = Date.parse(`${opts.from}T00:00:00Z`);
  const end = Date.parse(`${opts.to}T00:00:00Z`) + DAY_MS;
  const all = normalisePrs(items);
  const opened = all.filter((p) => inWindow(p.createdAt, start, end));
  const merged = all.filter((p) => inWindow(p.mergedAt, start, end));
  const closedUnmerged = opened.filter((p) => p.state === 'closed' && !p.mergedAt);
  const stillOpen = opened.filter((p) => p.state === 'open');
  const considered = new Set([...opened, ...merged].map((p) => p.number));

  const categories = ['product', 'agent-pipeline-infra', 'sync', 'deps'].map((name) => ({
    category: name,
    opened: opened.filter((p) => categorise(p.title) === name).length,
    merged: merged.filter((p) => categorise(p.title) === name).length,
  }));

  return {
    window: { from: opts.from, to: opts.to },
    excludedOutsideWindow: all.length - considered.size,
    opened: opened.length,
    merged: merged.length,
    mergedOpenedEarlier: merged.filter((p) => !inWindow(p.createdAt, start, end)).length,
    closedUnmerged: closedUnmerged.length,
    open: stillOpen.length,
    tokensPerMergedPr: merged.length > 0 ? opts.totalTokens / merged.length : null,
    tokensPerMergedPrNote: 'Window usage tokens divided by PRs merged in the window, repository-wide. Tokens are not attributed to individual PRs.',
    categories,
    categoryNote: 'Heuristic: category is inferred from title keywords only, so treat it as directional. Opened counts use createdAt, merged counts use mergedAt.',
    nearDuplicates: nearDuplicatePairs(opened),
    duplicateThreshold: DUPLICATE_THRESHOLD,
  };
}

/** Default runner: `gh` with the given argv, returns stdout. */
function ghRunner(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const SEARCH_CAP = 1000;

/** Page through one `gh api -X GET search/issues` query. Throws unless every matching PR was fetched. */
function searchAll(query, { run, perPage, label }) {
  const items = [];
  let totalCount = 0;
  const maxPages = Math.ceil(SEARCH_CAP / perPage);
  for (let page = 1; page <= maxPages; page++) {
    const body = JSON.parse(run([
      'api', '-X', 'GET', 'search/issues',
      '-f', `q=${query}`, '-f', `per_page=${perPage}`, '-f', `page=${page}`,
    ]));
    if (body.incomplete_results === true) {
      throw new Error(`${label} search was incomplete (incomplete_results: true); re-run it`);
    }
    totalCount = body.total_count ?? 0;
    items.push(...(body.items ?? []));
    if ((body.items ?? []).length < perPage || items.length >= totalCount) break;
  }
  if (items.length < totalCount) {
    throw new Error(`${label} search matched ${totalCount} PRs but only ${items.length} can be fetched (GitHub search returns at most ${SEARCH_CAP}); use a shorter window`);
  }
  return { query, items, totalCount };
}

/**
 * Fetch PRs opened (`created:`) and merged (`merged:`) in [from, to], de-duplicated by number downstream.
 * Search items carry `pull_request.merged_at`, so no per-PR request is needed.
 * @param {{ repo?: string, from: string, to: string, run?: (args: string[]) => string, perPage?: number }} opts
 */
function fetchPullRequests(opts) {
  const repo = opts.repo ?? DEFAULT_REPO;
  const run = opts.run ?? ghRunner;
  const perPage = opts.perPage ?? 100;
  const opened = searchAll(`repo:${repo} is:pr created:${opts.from}..${opts.to}`, { run, perPage, label: 'created:' });
  const merged = searchAll(`repo:${repo} is:pr is:merged merged:${opts.from}..${opts.to}`, { run, perPage, label: 'merged:' });
  return { opened, merged, items: [...opened.items, ...merged.items] };
}

module.exports = {
  analysePullRequests,
  categorise,
  titleTokens,
  jaccard,
  nearDuplicatePairs,
  prItemsFrom,
  normalisePrs,
  fetchPullRequests,
  DUPLICATE_THRESHOLD,
  DEFAULT_REPO,
};

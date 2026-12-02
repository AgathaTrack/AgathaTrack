'use strict';

/**
 * Pull-request side of the weekly agent usage report. Categories are a
 * title-keyword HEURISTIC, not a classification. Near-duplicate detection is
 * normalised-title token Jaccard. Fetching uses `gh api` REST search only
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

/** Accept a bare array or the `gh api search/issues` envelope `{ items: [...] }`. */
function prItemsFrom(json) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.items)) return json.items;
  throw new Error('PR JSON must be an array or a search result with an "items" array');
}

function normalisePr(item) {
  const pr = item.pull_request ?? {};
  return {
    number: item.number,
    title: String(item.title ?? ''),
    state: item.state === 'open' ? 'open' : 'closed',
    createdAt: item.created_at ?? item.createdAt ?? null,
    mergedAt: pr.merged_at ?? item.merged_at ?? item.mergedAt ?? null,
    url: item.html_url ?? item.url ?? null,
  };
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

/**
 * @param {unknown[]} items raw PR objects (search-result shape or flattened)
 * @param {{ from: string, to: string, totalTokens: number }} opts window in UTC days, inclusive
 */
function analysePullRequests(items, opts) {
  const start = Date.parse(`${opts.from}T00:00:00Z`);
  const end = Date.parse(`${opts.to}T00:00:00Z`) + DAY_MS;
  const all = items.map(normalisePr);
  const prs = all.filter((p) => {
    const created = Date.parse(p.createdAt);
    return created >= start && created < end;
  });
  const merged = prs.filter((p) => p.mergedAt);
  const closedUnmerged = prs.filter((p) => p.state === 'closed' && !p.mergedAt);
  const open = prs.filter((p) => p.state === 'open');

  const categories = ['product', 'agent-pipeline-infra', 'sync', 'deps'].map((name) => {
    const inCategory = prs.filter((p) => categorise(p.title) === name);
    return {
      category: name,
      opened: inCategory.length,
      merged: inCategory.filter((p) => p.mergedAt).length,
    };
  });

  const pairs = nearDuplicatePairs(prs);
  return {
    window: { from: opts.from, to: opts.to },
    excludedOutsideWindow: all.length - prs.length,
    opened: prs.length,
    merged: merged.length,
    closedUnmerged: closedUnmerged.length,
    open: open.length,
    tokensPerMergedPr: merged.length > 0 ? opts.totalTokens / merged.length : null,
    tokensPerMergedPrNote: 'Window tokens divided by merged PRs in the window. Tokens are not attributed to individual PRs.',
    categories,
    categoryNote: 'Heuristic: category is inferred from title keywords only, so treat it as directional.',
    nearDuplicates: pairs,
    duplicateThreshold: DUPLICATE_THRESHOLD,
  };
}

/** Default runner: `gh` with the given argv, returns stdout. */
function ghRunner(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/**
 * Page through `gh api -X GET search/issues` for PRs created in [from, to].
 * Search caps results at 1000; `truncated` is true when fewer were fetched than matched.
 * @param {{ repo?: string, from: string, to: string, run?: (args: string[]) => string,
 *   perPage?: number, maxPages?: number }} opts
 */
function fetchPullRequests(opts) {
  const repo = opts.repo ?? DEFAULT_REPO;
  const run = opts.run ?? ghRunner;
  const perPage = opts.perPage ?? 100;
  const maxPages = opts.maxPages ?? 10;
  const query = `repo:${repo} is:pr created:${opts.from}..${opts.to}`;
  const items = [];
  let totalCount = 0;
  for (let page = 1; page <= maxPages; page++) {
    const body = JSON.parse(run([
      'api', '-X', 'GET', 'search/issues',
      '-f', `q=${query}`,
      '-f', `per_page=${perPage}`,
      '-f', `page=${page}`,
    ]));
    totalCount = body.total_count ?? 0;
    items.push(...(body.items ?? []));
    if ((body.items ?? []).length < perPage) break;
  }
  return { query, items, totalCount, truncated: items.length < totalCount };
}

module.exports = {
  analysePullRequests,
  categorise,
  titleTokens,
  jaccard,
  nearDuplicatePairs,
  prItemsFrom,
  fetchPullRequests,
  DUPLICATE_THRESHOLD,
  DEFAULT_REPO,
};

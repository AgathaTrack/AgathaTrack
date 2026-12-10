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

/**
 * Version of the PR counting rules recorded in each report. 1 (implicit when absent): raw-row coverage and no
 * group membership checks. 2: distinct-number coverage and membership checks. A baseline below 2 cannot supply
 * PR deltas to --previous.
 */
const PR_COVERAGE_VERSION = 2;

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

/** Distinct PR numbers in a list. Coverage counts these, never raw rows. */
function distinctNumbers(rows) {
  return new Set(rows.map((row) => row?.number)).size;
}

/**
 * One result list: a bare array, or an envelope with `items`. A bare array or an envelope without `total_count`
 * is taken as complete (the operator supplies the full list). When `total_count` is present it must be a
 * non-negative safe integer and must equal the number of distinct PRs. Duplicate rows never count towards it.
 * Rows are returned unchanged, so conflicting duplicates still reach normalisePrs.
 */
function listFrom(json, label) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.items)) {
    if (json.incomplete_results === true) {
      throw new Error(`${label}: GitHub marked the search result incomplete (incomplete_results: true); re-run it`);
    }
    if (HAS(json, 'total_count')) {
      const total = json.total_count;
      if (!Number.isSafeInteger(total) || total < 0) {
        throw new Error(`${label}: total_count must be a non-negative integer, got ${JSON.stringify(total)}`);
      }
      const distinct = distinctNumbers(json.items);
      if (distinct < total) {
        throw new Error(`${label}: truncated, ${distinct} of ${total} PRs present (${json.items.length} rows); fetch every page or narrow the window`);
      }
      if (distinct > total) {
        throw new Error(`${label}: ${distinct} distinct PRs present but total_count is ${total}; the envelope does not match its items`);
      }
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
    const opened = listFrom(json.opened, '"opened"');
    const merged = listFrom(json.merged, '"merged"');
    return { shape: 'two-groups', items: [...opened, ...merged], groups: { opened, merged } };
  }
  return { shape: 'single-list', items: listFrom(json, 'PR JSON'), groups: null };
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
/** Epoch milliseconds for a date string, or null for an absent date. */
function instantOf(value) {
  return value == null ? null : Date.parse(value);
}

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
    // Compare instants, not strings: the same time written two ways is not a conflict.
    if (seen && instantOf(seen.createdAt) !== instantOf(pr.createdAt)) {
      problems.push(`#${pr.number}: appears twice with different created dates`);
      continue;
    }
    if (seen && instantOf(seen.mergedAt) !== instantOf(pr.mergedAt)) {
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
/**
 * Two-group input: every PR in "opened" must have been created in the window and every PR in "merged" must have
 * been merged in it. Otherwise a PR is silently dropped while its search still reports it, and the count is wrong.
 */
function assertGroupMembership(groups, start, end) {
  for (const p of normalisePrs(groups.opened)) {
    if (!inWindow(p.createdAt, start, end)) {
      throw new Error(`"opened": #${p.number} was created ${p.createdAt}, outside the window; the opened list must hold only PRs created in it`);
    }
  }
  for (const p of normalisePrs(groups.merged)) {
    if (!inWindow(p.mergedAt, start, end)) {
      const when = p.mergedAt ? `was merged ${p.mergedAt}` : 'is not merged';
      throw new Error(`"merged": #${p.number} ${when}, outside the window; the merged list must hold only PRs merged in it`);
    }
  }
}

function analysePullRequests(items, opts) {
  const start = Date.parse(`${opts.from}T00:00:00Z`);
  const end = Date.parse(`${opts.to}T00:00:00Z`) + DAY_MS;
  if (opts.groups) assertGroupMembership(opts.groups, start, end);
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
    coverageVersion: PR_COVERAGE_VERSION,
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

/**
 * Page through one `gh api -X GET search/issues` query. Every page needs `items` and a valid `total_count`; the
 * first page's total governs the whole search and a later change fails the run. Coverage is the number of
 * distinct PR numbers, so a repeated row cannot stand in for a missing one. Raw rows (including duplicates) are
 * returned so that normalisePrs still sees conflicting duplicates.
 */
function searchAll(query, { run, perPage, label }) {
  const items = [];
  const seen = new Set();
  let expected = null;
  const maxPages = Math.ceil(SEARCH_CAP / perPage);
  for (let page = 1; page <= maxPages; page++) {
    const body = JSON.parse(run([
      'api', '-X', 'GET', 'search/issues',
      '-f', `q=${query}`, '-f', `per_page=${perPage}`, '-f', `page=${page}`,
    ]));
    if (body.incomplete_results === true) {
      throw new Error(`${label} search was incomplete (incomplete_results: true); re-run it`);
    }
    if (!Array.isArray(body.items)) {
      throw new Error(`${label} search page ${page} has no items array; re-run it`);
    }
    if (!Number.isSafeInteger(body.total_count) || body.total_count < 0) {
      throw new Error(`${label} search page ${page} has no valid total_count; re-run it`);
    }
    if (expected === null) {
      expected = body.total_count;
      if (expected > SEARCH_CAP) {
        throw new Error(`${label} search matched ${expected} PRs, above GitHub's ${SEARCH_CAP}-result search cap (only ${SEARCH_CAP} can be fetched); use a shorter window`);
      }
    } else if (body.total_count !== expected) {
      throw new Error(`${label} search total changed from ${expected} to ${body.total_count} while paging; the results shifted, so re-run the report`);
    }
    items.push(...body.items);
    for (const item of body.items) seen.add(item?.number);
    if (body.items.length < perPage || seen.size >= expected) break;
  }
  if (seen.size < expected) {
    throw new Error(`${label} search matched ${expected} PRs but only ${seen.size} distinct PRs were fetched; the results shifted or are incomplete, so re-run the report`);
  }
  if (seen.size > expected) {
    throw new Error(`${label} search returned ${seen.size} distinct PRs but total_count is ${expected}; re-run the report`);
  }
  return { query, items, totalCount: expected, distinct: seen.size, duplicateRows: items.length - seen.size };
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
  PR_COVERAGE_VERSION,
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

'use strict';

/**
 * Linked-PR discovery for pipeline v2 (PIPE-V2-D-LINK-001): timeline, issue comments,
 * `v2:delivered` markers, and a bounded GitHub search fallback.
 */

const { isAutoBabysitTarget } = require('./auto_babysit_scope');
const { rest } = require('../../.github/scripts/github-project-lib');
const { fetchAllPages } = require('../issue_pipeline_v2_comments');
const { acceptsDeliveryPrLinkage } = require('./deferred_debt_delivery_linkage');

const DELIVERED = 'v2:delivered';
const DELIVERED_MARKER = /<!--\s*v2:delivered\b[^>]*\bpr=(\d+)\b/i;

const DELIVERY_STAGE = ['In', ' progress'].join('');
const SEARCH_STAGES = new Set([DELIVERY_STAGE, 'In Main', 'In UAT']);

function stageAllowsSearch(stage) {
  return SEARCH_STAGES.has(String(stage || '').trim());
}
const VIA_RANK = { timeline: 0, delivered: 1, comment: 2, search: 3 };

/**
 * Does `text` link to the issue with a closing or `Refs` keyword? Accepts `#n` and the full
 * `owner/repo#n` form of this repository; the same number in another repository is not a link.
 */
function linksIssue(text, issueNumber, repository = process.env.GITHUB_REPOSITORY) {
  const prefix = repository ? `(?:${escapeRegExp(repository)})?` : '';
  const pattern = new RegExp(`\\b(?:fixes|closes|resolves|refs)\\s+${prefix}#${issueNumber}\\b`, 'i');
  return pattern.test(String(text || ''));
}

/** Head of a light-plan or execute-plan release PR; same branch pattern as `isIntegrationBase`. */
const INTEGRATION_HEAD = /^cursor\/.+-integration-/;

/** Newest linked PR merged from an integration branch into `main`, or null. Any other merge is not a release. */
function mergedReleasePr(prs) {
  const releases = (prs || [])
    .filter((pr) => pr.merged && pr.base === 'main' && INTEGRATION_HEAD.test(pr.head || ''))
    .sort((a, b) => String(a.mergedAt).localeCompare(String(b.mergedAt)));
  return releases.at(-1)?.number ?? null;
}

/** First GitHub sub-issue number referenced in `text` from `childNumbers` (umbrella rollup PRs). */
function firstRefsChild(text, childNumbers) {
  const body = String(text || '');
  for (const number of childNumbers) {
    if (linksIssue(body, number)) {
      return number;
    }
  }
  return null;
}

/** Body or PR title must carry the link keyword (PIPE-V2-D-LINK-001). */
function prLinksIssue(pr, issueNumber) {
  return linksIssue(pr?.body, issueNumber) || linksIssue(pr?.title, issueNumber);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function prMentionPattern(owner, repo) {
  const o = escapeRegExp(owner);
  const r = escapeRegExp(repo);
  return new RegExp(`(?:#(\\d+)|https?://github\\.com/${o}/${r}/pull/(\\d+))`, 'gi');
}

function collectMentionedPrNumbers(comments, owner, repo) {
  const numbers = new Set();
  const re = prMentionPattern(owner, repo);
  for (const comment of comments || []) {
    const text = comment.body || '';
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      const number = Number(match[1] || match[2]);
      if (Number.isInteger(number) && number > 0) {
        numbers.add(number);
      }
    }
  }
  return numbers;
}

/** PR numbers from issue timeline `cross-referenced` events (same repo). */
function collectCrossReferencedPrNumbers(timeline, owner, repo) {
  const numbers = new Set();
  for (const event of timeline || []) {
    const source = event.event === 'cross-referenced' ? event.source?.issue : null;
    if (
      source?.pull_request &&
      source.repository?.name === repo &&
      (source.repository?.owner?.login || owner) === owner
    ) {
      const number = Number(source.number);
      if (Number.isInteger(number) && number > 0) {
        numbers.add(number);
      }
    }
  }
  return numbers;
}

function collectDeliveredPrNumbers(comments) {
  const numbers = new Set();
  for (const comment of comments || []) {
    const match = DELIVERED_MARKER.exec(comment.body || '');
    if (match) {
      numbers.add(Number(match[1]));
    }
  }
  return numbers;
}

/** Newest timeline `unlabeled` for `busy` (PIPE-V2-D-LINK-003). */
function busyReleasedAtFromTimeline(timeline) {
  let latest = null;
  for (const event of timeline || []) {
    if (event.event === 'unlabeled' && event.label?.name === 'busy') {
      const at = Date.parse(event.created_at);
      if (Number.isFinite(at) && (latest == null || at > latest)) {
        latest = at;
      }
    }
  }
  return latest;
}

/** Immutable PR head for merge-bound CI evidence (post-merge branch pushes must not rewrite it). */
async function mergeEvidenceHeadSha({ restFn, base, number, token, pull }) {
  if (!pull?.merged) {
    return pull?.head?.sha || null;
  }
  const mergedAt = Date.parse(pull.merged_at);
  const updatedAt = Date.parse(pull.updated_at);
  if (Number.isFinite(mergedAt) && Number.isFinite(updatedAt) && updatedAt <= mergedAt + 2000) {
    return pull.head?.sha || null;
  }
  try {
    const commits = await fetchAllPages({ path: `${base}/pulls/${number}/commits`, token, restFn });
    return commits.at(-1)?.sha || null;
  } catch {
    return null;
  }
}

function primaryVia(sources) {
  let best = 'timeline';
  let rank = Number.POSITIVE_INFINITY;
  for (const via of sources) {
    const next = VIA_RANK[via];
    if (next != null && next < rank) {
      rank = next;
      best = via;
    }
  }
  return best;
}

function describePrState(pr) {
  if (pr.state === 'open') {
    return 'open';
  }
  if (pr.merged) {
    return pr.base === 'main' ? 'merged into main' : `merged into ${pr.base}`;
  }
  return 'closed unmerged';
}

/**
 * A resume that left no non-engine comment after the newest successful `v2:resume` (PIPE-V2-D-LINK / R-EXIT).
 */
function deriveResumedExitSilent(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  let lastResumeAt = null;
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    if (!/<!--\s*v2:resume\b[^>]*\bok=1\b/.test(comment.body || '')) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (Number.isFinite(at)) {
      lastResumeAt = lastResumeAt == null || at > lastResumeAt ? at : lastResumeAt;
    }
  }
  if (lastResumeAt == null) {
    return false;
  }
  for (const comment of comments || []) {
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at) || at <= lastResumeAt) {
      continue;
    }
    if (!engine.has(comment.user?.login)) {
      return false;
    }
  }
  return true;
}

function buildProgressFinishChecklist(delivery, linkedPrs) {
  const merged = delivery?.mergedIntoMain || 0;
  const open = delivery?.openLinkedPrs || 0;
  const prSummary =
  linkedPrs.length > 0
    ? linkedPrs.map((pr) => `#${pr.number} ${describePrState(pr)} (via ${pr.via || 'timeline'})`).join('; ')
    : 'none';
  const lines = [
    `Not finished: ${merged >= 1 ? '✓' : '✗'} linked PR merged into main (${merged} found; considered ${prSummary})`,
    `${delivery?.dodComplete ? '✓' : '✗'} Definition of Done ticked`,
    `${open === 0 ? '✓' : '✗'} no open linked PR (${open} open)`,
    `${delivery?.busy ? '✗' : '✓'} busy released`,
  ];
  return lines.join(' · ');
}

async function searchMergedPrs({ owner, repo, issueNumber, token, restFn, searchMemo }) {
  const key = `${owner}/${repo}#${issueNumber}`;
  if (searchMemo?.has(key)) {
    return searchMemo.get(key);
  }
  const query = `repo:${owner}/${repo} is:pr is:merged "#${issueNumber}"`;
  let numbers = [];
  try {
    const payload = await restFn(
      'GET',
      `/search/issues?q=${encodeURIComponent(query)}&per_page=30`,
      token,
    );
    numbers = (payload?.items || [])
      .map((item) => Number(item.number))
      .filter((n) => Number.isInteger(n) && n > 0);
  } catch (error) {
    console.log(
      JSON.stringify({
        event: 'list_linked_prs_search_failed',
        issue: issueNumber,
        error: String(error?.message || error),
      }),
    );
    numbers = [];
  }
  searchMemo?.set(key, numbers);
  return numbers;
}

function normalizeListLinkedPrsResult(result) {
  if (Array.isArray(result)) {
    return { prs: result, busyReleasedAt: null };
  }
  return {
    prs: result?.prs || [],
    busyReleasedAt: result?.busyReleasedAt ?? null,
  };
}

/**
 * @returns {Promise<{ prs: Array<object>, busyReleasedAt: number|null }>}
 */
async function listLinkedPrs({
  owner,
  repo,
  issueNumber,
  token,
  restFn = rest,
  comments,
  stage,
  searchMemo,
  issue,
}) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  let issueForLinkage = issue;
  if (!issueForLinkage) {
    issueForLinkage = await restFn('GET', `${base}/issues/${issueNumber}`, token);
  }
  if (issueForLinkage && !acceptsDeliveryPrLinkage(issueForLinkage)) {
    const timeline = await fetchAllPages({ path: `${base}/issues/${issueNumber}/timeline`, token, restFn });
    console.log(
      JSON.stringify({
        event: 'list_linked_prs_deferred_debt',
        issue: issueNumber,
        reason: 'contextual-ref-only',
      }),
    );
    return { prs: [], busyReleasedAt: busyReleasedAtFromTimeline(timeline) };
  }

  const timeline = await fetchAllPages({ path: `${base}/issues/${issueNumber}/timeline`, token, restFn });
  const busyReleasedAt = busyReleasedAtFromTimeline(timeline);

  const sources = new Map();
  const add = (number, via) => {
    if (!Number.isInteger(number) || number <= 0) {
      return;
    }
    const set = sources.get(number) || new Set();
    set.add(via);
    sources.set(number, set);
  };

  for (const event of timeline) {
    const source = event.event === 'cross-referenced' ? event.source?.issue : null;
    if (
      source?.pull_request &&
      source.repository?.name === repo &&
      (source.repository?.owner?.login || owner) === owner
    ) {
      add(source.number, 'timeline');
    }
  }

  for (const number of collectMentionedPrNumbers(comments, owner, repo)) {
    add(number, 'comment');
  }
  for (const number of collectDeliveredPrNumbers(comments)) {
    add(number, 'delivered');
  }

  const pullCache = new Map();
  const fetchPull = async (number) => {
    if (!pullCache.has(number)) {
      try {
        pullCache.set(number, await restFn('GET', `${base}/pulls/${number}`, token));
      } catch {
        pullCache.set(number, null);
      }
    }
    return pullCache.get(number);
  };

  const prs = [];
  // A linked number whose PR could not be read is dropped from `prs`; `incomplete` tells callers the list
  // may be missing a PR, so a close decision must not rest on it.
  let incomplete = false;
  for (const number of [...sources.keys()].sort((a, b) => a - b)) {
    const pull = await fetchPull(number);
    if (!pull) {
      incomplete = true;
      continue;
    }
    if (!prLinksIssue(pull, issueNumber)) {
      if (sources.get(number)?.has('delivered')) {
        console.log(
          JSON.stringify({
            event: 'list_linked_prs_delivered_ignored',
            issue: issueNumber,
            pr: number,
            reason: 'pr-does-not-link-issue',
          }),
        );
      }
      continue;
    }
    prs.push({
      number,
      state: pull.state,
      autoBabysit: isAutoBabysitTarget(pull),
      merged: Boolean(pull.merged),
      mergedAt: pull.merged_at || null,
      mergeSha: pull.merge_commit_sha || null,
      headSha: await mergeEvidenceHeadSha({ restFn, base, number, token, pull }),
      base: pull.base?.ref,
      head: pull.head?.ref,
      author: pull.user?.login,
      updatedAt: pull.updated_at,
      via: primaryVia(sources.get(number)),
    });
  }

  const mergedIntoMain = prs.filter((pr) => pr.merged && pr.base === 'main').length;
  if (mergedIntoMain === 0 && stageAllowsSearch(stage)) {
    const fromSearch = await searchMergedPrs({ owner, repo, issueNumber, token, restFn, searchMemo });
    for (const number of fromSearch) {
      if (sources.has(number)) {
        continue;
      }
      const pull = await fetchPull(number);
      if (!pull) {
        incomplete = true;
        continue;
      }
      if (!prLinksIssue(pull, issueNumber)) {
        continue;
      }
      sources.set(number, new Set(['search']));
      prs.push({
        number,
        state: pull.state,
        autoBabysit: isAutoBabysitTarget(pull),
        merged: Boolean(pull.merged),
        mergedAt: pull.merged_at || null,
        mergeSha: pull.merge_commit_sha || null,
        headSha: await mergeEvidenceHeadSha({ restFn, base, number, token, pull }),
        base: pull.base?.ref,
        head: pull.head?.ref,
        author: pull.user?.login,
        updatedAt: pull.updated_at,
        via: 'search',
      });
    }
    prs.sort((a, b) => a.number - b.number);
  }

  console.log(
    JSON.stringify({
      event: 'list_linked_prs',
      issue: issueNumber,
      count: prs.length,
      prs: prs.map((pr) => ({ number: pr.number, via: pr.via, merged: pr.merged, base: pr.base })),
    }),
  );

  return { prs, busyReleasedAt, incomplete };
}

module.exports = {
  DELIVERED,
  DELIVERED_MARKER,
  linksIssue,
  prLinksIssue,
  mergedReleasePr,
  firstRefsChild,
  collectMentionedPrNumbers,
  collectCrossReferencedPrNumbers,
  busyReleasedAtFromTimeline,
  deriveResumedExitSilent,
  buildProgressFinishChecklist,
  listLinkedPrs,
  normalizeListLinkedPrsResult,
  describePrState,
};
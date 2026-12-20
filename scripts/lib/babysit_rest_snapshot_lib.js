'use strict';

/**
 * REST-only GitHub reads for the babysit scripts (/babysit, /babysit-plus, /babysit-uat).
 *
 * `gh pr view|list|checks|merge` and `gh repo view` run on GitHub GraphQL, and Claude Code cloud
 * sessions refuse GraphQL. The babysit scripts therefore read pulls, check runs and commit statuses
 * through `gh api` REST, which works in every environment. Review-thread resolution has no REST
 * source: the script tries GraphQL first and uses the CCR review-thread route only when GraphQL is
 * refused (`isCcrGraphqlRefusal`). That route is joined to the REST review comments by
 * `buildReviewThreadsResponse`, which fails closed on any mismatch.
 *
 * Snapshot field names match `gh pr view --json` so the callers keep their logic.
 * Policy: docs/agent-efficiency/autonomous-pr-policy.md §Automatic reviews.
 * @module scripts/lib/babysit_rest_snapshot_lib
 */

const CCR_GRAPHQL_REFUSAL = /GitHub GraphQL is not available/;
const PER_PAGE = 100;
const PAGE_CAP = 50;
const THREAD_COMMENT_CAP = 10;

class RestSnapshotError extends Error {}

/** True when `gh` failed because the Claude Code session refuses GitHub GraphQL. */
function isCcrGraphqlRefusal(text) {
  return CCR_GRAPHQL_REFUSAL.test(String(text || ''));
}

const upper = (value) => (value === null || value === undefined ? null : String(value).toUpperCase());

/** GraphQL `author.login` drops the `[bot]` suffix that REST `user.login` keeps. */
function graphqlLogin(login) {
  return String(login || '').replace(/\[bot\]$/, '');
}

/** `owner/repo` from a github.com remote URL, or null. */
function slugFromRemote(remoteUrl) {
  const match = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(String(remoteUrl || '').trim());
  return match ? match[1] : null;
}

/** REST `mergeable` (true / false / null while GitHub computes it) → GraphQL-style enum. */
function mergeableFromRest(value) {
  if (value === true) return 'MERGEABLE';
  if (value === false) return 'CONFLICTING';
  return 'UNKNOWN';
}

function stateFromRest(pull) {
  if (pull.merged === true || pull.merged_at) return 'MERGED';
  const normalized = upper(pull.state);
  return normalized === 'CLOSED' ? 'CLOSED' : 'OPEN';
}

/**
 * statusCheckRollup items shaped like GraphQL: check runs carry `state` (the conclusion once completed,
 * otherwise PENDING) so isPrCiGreen() reads them the same way; commit statuses are StatusContext.
 */
/**
 * Keep only the newest entry per name, as GraphQL's statusCheckRollup does. A re-run or a
 * superseded run (for example a cancelled run replaced by a successful one) stays in the REST
 * lists, so counting every entry would report a green check as failing.
 */
function newestPerName(items, nameOf) {
  const byName = new Map();
  for (const item of items) {
    const key = nameOf(item);
    const current = byName.get(key);
    if (!current || (item.id ?? 0) > (current.id ?? 0)) {
      byName.set(key, item);
    }
  }
  return [...byName.values()];
}

function checkRollupFromRest({ checkRuns = [], statuses = [] } = {}) {
  const runs = newestPerName(checkRuns, (run) => run.name).map((run) => ({
    __typename: 'CheckRun',
    name: run.name,
    status: upper(run.status),
    conclusion: upper(run.conclusion),
    state: run.status === 'completed' && run.conclusion ? upper(run.conclusion) : 'PENDING',
  }));
  const contexts = newestPerName(statuses, (status) => status.context).map((status) => ({
    __typename: 'StatusContext',
    context: status.context,
    state: upper(status.state),
  }));
  return [...runs, ...contexts];
}

/** Projects a REST pull (plus its rollup, when requested) onto exactly the requested field names. */
function pullSnapshot(pull, fields, rollup = null) {
  const values = {
    number: pull.number,
    url: pull.html_url,
    baseRefName: pull.base?.ref,
    headRefName: pull.head?.ref,
    labels: (pull.labels || []).map((label) => ({ name: label.name })),
    updatedAt: pull.updated_at,
    title: pull.title,
    body: pull.body ?? '',
    mergeable: mergeableFromRest(pull.mergeable),
    statusCheckRollup: rollup,
    state: stateFromRest(pull),
    isDraft: pull.draft === true,
    headRefOid: pull.head?.sha ?? null,
  };
  return Object.fromEntries(fields.map((field) => [field, values[field]]));
}

/**
 * GraphQL-shaped `reviewThreads` response built from the CCR thread list (resolved state, comment ids)
 * joined with the REST review comments (author, body, path, line, url). Every REST comment must belong
 * to exactly one thread, so a truncated or empty thread list fails.
 */
function buildReviewThreadsResponse({ threads, comments }) {
  if (!Array.isArray(threads)) throw new RestSnapshotError('ccr/review_threads did not return an array');
  if (!Array.isArray(comments)) throw new RestSnapshotError('review comments did not return an array');
  const byId = new Map(comments.map((c) => [c.id, c]));
  const seen = new Set();

  const nodes = threads.map((thread, index) => {
    const ids = thread?.comment_ids;
    if (typeof thread?.resolved !== 'boolean' || !Array.isArray(ids) || ids.length === 0) {
      throw new RestSnapshotError(`thread ${index} is malformed (needs boolean resolved and comment_ids)`);
    }
    const threadComments = ids.map((id) => {
      const comment = byId.get(id);
      if (!comment) throw new RestSnapshotError(`thread comment ${id} is missing from the REST review comments`);
      if (seen.has(id)) throw new RestSnapshotError(`comment ${id} appears in more than one thread`);
      seen.add(id);
      return comment;
    });
    threadComments.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id);
    if (threadComments[0].in_reply_to_id) {
      throw new RestSnapshotError(`thread ${index} has no root comment (first is a reply to ${threadComments[0].in_reply_to_id})`);
    }
    return {
      isResolved: thread.resolved,
      comments: {
        nodes: threadComments.slice(0, THREAD_COMMENT_CAP).map((c) => ({
          author: { login: graphqlLogin(c.user?.login) },
          body: c.body || '',
          path: c.path || null,
          line: c.line ?? null,
          url: c.html_url || null,
        })),
      },
    };
  });

  const orphans = comments.filter((c) => !seen.has(c.id));
  if (orphans.length > 0) {
    throw new RestSnapshotError(`${orphans.length} REST review comment(s) belong to no CCR thread (e.g. ${orphans[0].id})`);
  }
  return {
    data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } },
  };
}

/**
 * Every page of a REST list. `api(path)` returns one parsed page; the list is either the body itself
 * or `body[key]`. Fails closed past the page cap.
 */
function collectPages(api, pathNoQuery, key) {
  const items = [];
  for (let page = 1; page <= PAGE_CAP; page += 1) {
    const body = api(`${pathNoQuery}?per_page=${PER_PAGE}&page=${page}`);
    const list = Array.isArray(body) ? body : (body?.[key] || []);
    items.push(...list);
    if (list.length < PER_PAGE) return items;
  }
  throw new RestSnapshotError(`${pathNoQuery} has more than ${PAGE_CAP * PER_PAGE} items; inspect the GitHub UI`);
}

/** statusCheckRollup for a head SHA, from every check run and commit status. */
function fetchCheckRollup({ api, repoPath, sha }) {
  const checkRuns = collectPages(api, `repos/${repoPath}/commits/${sha}/check-runs`, 'check_runs');
  const statuses = collectPages(api, `repos/${repoPath}/commits/${sha}/status`, 'statuses');
  return checkRollupFromRest({ checkRuns, statuses });
}

/**
 * One PR as `gh pr view --json <fields>` would print it.
 * `api(path)` is a `gh api` JSON call (`repoPath` may be `{owner}/{repo}`, which gh resolves).
 */
function fetchPullSnapshot({ api, repoPath, number, fields }) {
  const pull = api(`repos/${repoPath}/pulls/${number}`);
  const rollup = fields.includes('statusCheckRollup')
    ? fetchCheckRollup({ api, repoPath, sha: pull.head.sha })
    : null;
  return pullSnapshot(pull, fields, rollup);
}

/** The first `limit` open PRs on `base`, as `gh pr list --state open --base --limit --json` would print them. */
function fetchOpenPullSnapshots({ api, repoPath, base, limit, fields }) {
  const pulls = api(`repos/${repoPath}/pulls?state=open&base=${encodeURIComponent(base)}&per_page=${limit}`);
  return (Array.isArray(pulls) ? pulls : [])
    .slice(0, limit)
    .map((pull) => fetchPullSnapshot({ api, repoPath, number: pull.number, fields }));
}

function openPullList({ api, repoPath, base, limit }) {
  const pulls = api(`repos/${repoPath}/pulls?state=open&base=${encodeURIComponent(base)}&per_page=${limit}`);
  return (Array.isArray(pulls) ? pulls : []).slice(0, limit);
}

/**
 * The first `limit` open PRs on `base` from the list call alone: one API call, no per-PR reads.
 * Only for fields the list carries (number, url, labels, branches, title, body, updatedAt, state).
 * `mergeable` and `statusCheckRollup` need a per-PR read, so they are rejected here.
 */
function fetchOpenPullListing({ api, repoPath, base, limit, fields }) {
  const needsDetail = fields.filter((field) => field === 'mergeable' || field === 'statusCheckRollup');
  if (needsDetail.length > 0) {
    throw new RestSnapshotError(`fetchOpenPullListing cannot read ${needsDetail.join(', ')} from the list; use fetchOpenPullCandidates`);
  }
  return openPullList({ api, repoPath, base, limit }).map((pull) => pullSnapshot(pull, fields, null));
}

/**
 * The first `limit` open PRs on `base` with `mergeable`, one pull read each. The check rollup is read
 * only for MERGEABLE PRs, the only ones a competing-green check counts; every other PR gets
 * `statusCheckRollup: null`. Calls grow with the list, not with its check-run pages.
 */
function fetchOpenPullCandidates({ api, repoPath, base, limit, fields }) {
  return openPullList({ api, repoPath, base, limit }).map((listed) => {
    const pull = api(`repos/${repoPath}/pulls/${listed.number}`);
    const mergeable = mergeableFromRest(pull.mergeable) === 'MERGEABLE';
    const rollup = mergeable && fields.includes('statusCheckRollup')
      ? fetchCheckRollup({ api, repoPath, sha: pull.head.sha })
      : null;
    return pullSnapshot(pull, fields, rollup);
  });
}

module.exports = {
  CCR_GRAPHQL_REFUSAL,
  RestSnapshotError,
  buildReviewThreadsResponse,
  checkRollupFromRest,
  collectPages,
  fetchCheckRollup,
  fetchOpenPullCandidates,
  fetchOpenPullListing,
  fetchOpenPullSnapshots,
  fetchPullSnapshot,
  graphqlLogin,
  isCcrGraphqlRefusal,
  mergeableFromRest,
  pullSnapshot,
  slugFromRemote,
};

'use strict';

/**
 * Pipeline v2 review-debt reader (#2672, gap Phase 3b). Reads how long a pipeline-authored PR has
 * carried review debt: an unresolved review thread (any reviewer) or a Copilot review request that
 * is still pending. Read-only. The decide row `progress.babysit-review-debt` compares the age with
 * `limits.babysitFallbackHours`.
 *
 * Age is measured from the oldest item of debt:
 *   - an unresolved thread: the creation time of its first comment;
 *   - a pending Copilot request: the `review_requested` timeline event for the Copilot reviewer,
 *     or the PR's `updated_at` when that event is missing (a conservative stand-in).
 */

const { graphql, rest } = require('../.github/scripts/github-project-lib');
const { fetchAllPages } = require('./issue_pipeline_v2_comments');
const { assessCursorReviewStatus, isCopilotLogin, loginOf } = require('./lib/pr_review_request_lib');
const { isClaudeCodeSession } = require('./lib/execute_plan_github');

const THREAD_PAGE_CAP = 20;

const REVIEW_THREAD_AGES_QUERY = `
query($owner: String!, $repo: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          isResolved
          comments(first: 1) { nodes { createdAt } }
        }
      }
    }
  }
}`;

/**
 * Oldest unresolved review thread (epoch ms) from the CCR route (`ccr/review_threads`, resolved state
 * and comment ids) joined with the REST review comments (creation times). Claude Code cloud sessions
 * cannot reach GraphQL, so they read this route instead. A thread comment missing from the REST
 * comments fails the read.
 */
async function oldestUnresolvedThreadAtCcr({ owner, repo, prNumber, token, restFn = rest }) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const threads = await restFn('GET', `${base}/pulls/${Number(prNumber)}/ccr/review_threads`, token);
  if (!Array.isArray(threads)) throw new Error(`ccr review_threads did not return an array for PR #${prNumber}`);
  const comments = await fetchAllPages({ path: `${base}/pulls/${Number(prNumber)}/comments`, token, restFn });
  const createdById = new Map(comments.map((c) => [c.id, Date.parse(c.created_at)]));
  // Coverage first, as the CCR join in ccr_gh_shim_lib does: every thread comment is listed once, and
  // every REST review comment belongs to a thread. A truncated thread list must fail, not read as no debt.
  const accounted = new Set();
  for (const thread of threads) {
    const ids = thread?.comment_ids;
    if (typeof thread?.resolved !== 'boolean' || !Array.isArray(ids) || ids.length === 0) {
      throw new Error(`malformed ccr review thread for PR #${prNumber}`);
    }
    for (const id of ids) {
      if (accounted.has(id)) throw new Error(`review comment ${id} appears in more than one thread for PR #${prNumber}`);
      accounted.add(id);
    }
  }
  let oldest = null;
  for (const thread of threads) {
    if (thread.resolved) continue;
    const times = thread.comment_ids.map((id) => {
      if (!createdById.has(id)) throw new Error(`review thread comment ${id} missing for PR #${prNumber}`);
      return createdById.get(id);
    });
    const first = Math.min(...times);
    if (Number.isFinite(first) && (oldest === null || first < oldest)) oldest = first;
  }
  const orphans = comments.filter((c) => !accounted.has(c.id));
  if (orphans.length > 0) {
    throw new Error(`${orphans.length} review comment(s) belong to no thread for PR #${prNumber} (e.g. ${orphans[0].id})`);
  }
  return oldest;
}

/**
 * Oldest unresolved review thread (epoch ms), or null. In a Claude Code session the CCR route is used;
 * elsewhere GraphQL. Every page is read, up to the cap.
 */
async function oldestUnresolvedThreadAt({
  owner,
  repo,
  prNumber,
  token,
  graphqlFn = graphql,
  restFn = rest,
  ccr = isClaudeCodeSession(),
}) {
  if (ccr) return oldestUnresolvedThreadAtCcr({ owner, repo, prNumber, token, restFn });
  let oldest = null;
  let after = null;
  for (let page = 0; page < THREAD_PAGE_CAP; page += 1) {
    const data = await graphqlFn(token, REVIEW_THREAD_AGES_QUERY, { owner, repo, number: Number(prNumber), after });
    const connection = data?.repository?.pullRequest?.reviewThreads;
    if (!connection || !Array.isArray(connection.nodes)) {
      throw new Error(`review threads query returned no reviewThreads for PR #${prNumber}`);
    }
    for (const thread of connection.nodes) {
      if (thread.isResolved) continue;
      const createdAt = Date.parse(thread.comments?.nodes?.[0]?.createdAt || '');
      if (Number.isFinite(createdAt) && (oldest === null || createdAt < oldest)) oldest = createdAt;
    }
    if (!connection.pageInfo?.hasNextPage) return oldest;
    if (!connection.pageInfo.endCursor) {
      throw new Error(`review threads page for PR #${prNumber} has a next page but no cursor`);
    }
    after = connection.pageInfo.endCursor;
  }
  throw new Error(`PR #${prNumber} has more than ${THREAD_PAGE_CAP * 100} review threads`);
}

/** When the Copilot review that is still requested was asked for (epoch ms), or null when no Copilot request is pending. */
async function copilotRequestSince({ owner, repo, prNumber, token, restFn = rest }) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const pull = await restFn('GET', `${base}/pulls/${prNumber}`, token);
  if (!(pull?.requested_reviewers || []).some((r) => isCopilotLogin(loginOf(r)))) return null;
  const [issueComments, reviews, reviewComments] = await Promise.all([
    fetchAllPages({ path: `${base}/issues/${prNumber}/comments`, token, restFn }),
    fetchAllPages({ path: `${base}/pulls/${prNumber}/reviews`, token, restFn }),
    fetchAllPages({ path: `${base}/pulls/${prNumber}/comments`, token, restFn }),
  ]);
  const cursor = assessCursorReviewStatus({ issueComments, reviews, reviewComments });
  if (cursor.supersedesCopilot) return null;
  const timeline = await fetchAllPages({ path: `${base}/issues/${prNumber}/timeline`, token, restFn });
  const requests = timeline
    .filter((e) => e.event === 'review_requested' && isCopilotLogin(loginOf(e.requested_reviewer)))
    .map((e) => Date.parse(e.created_at))
    .filter(Number.isFinite);
  if (requests.length > 0) return Math.max(...requests);
  return Date.parse(pull.updated_at) || null;
}

/**
 * Epoch ms of the oldest review debt on one PR, or null when the PR carries none.
 * @returns {Promise<number|null>}
 */
async function prReviewDebtSince({ owner, repo, prNumber, token, graphqlFn = graphql, restFn = rest, ccr }) {
  const threadAt = await oldestUnresolvedThreadAt({ owner, repo, prNumber, token, graphqlFn, restFn, ccr });
  const copilotAt = await copilotRequestSince({ owner, repo, prNumber, token, restFn });
  const times = [threadAt, copilotAt].filter((t) => t != null);
  return times.length > 0 ? Math.min(...times) : null;
}

/**
 * Oldest review debt across the open pipeline-authored PRs (epoch ms), or null when none has debt.
 * A PR whose read fails is logged and skipped: an unknown age never launches a babysit.
 */
async function readReviewDebtSince({ owner, repo, prNumbers, token, log = console.log, ...io }) {
  let oldest = null;
  for (const prNumber of prNumbers) {
    try {
      const at = await prReviewDebtSince({ owner, repo, prNumber, token, ...io });
      if (at != null && (oldest === null || at < oldest)) oldest = at;
    } catch (error) {
      log(`review-debt read failed for PR #${prNumber}: ${error.message}`);
    }
  }
  return oldest;
}

module.exports = {
  oldestUnresolvedThreadAt,
  oldestUnresolvedThreadAtCcr,
  copilotRequestSince,
  prReviewDebtSince,
  readReviewDebtSince,
};

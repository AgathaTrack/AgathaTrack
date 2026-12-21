'use strict';

const { graphql, rest, assertGraphqlAvailable, isGraphqlUnavailableError } = require('../.github/scripts/github-project-lib');

/**
 * Body edit history. REST and the issue timeline record no body edits, so the editor of the last
 * body change comes from `userContentEdits` (#2385). The connection is paged backwards from the
 * newest edit, so an issue with more than one page of edits is still read in full. Oldest first.
 * @returns {Promise<{ author: string|null, edits: Array<{ editor: string|null, editedAt: string }> }>}
 */
async function fetchBodyEdits({ owner, repo, issueNumber, token, graphqlFn = graphql, maxPages = 20 }) {
  // A Claude Code session cannot reach GraphQL: throw GraphqlUnavailableError before any request (#3109).
  if (graphqlFn === graphql) assertGraphqlAvailable('fetchBodyEdits');
  const edits = [];
  let author = null;
  let before = null;
  for (let page = 0; page < maxPages; page += 1) {
    const data = await graphqlFn(
      token,
      `query($owner: String!, $repo: String!, $number: Int!, $before: String) {
        repository(owner: $owner, name: $repo) {
          issue(number: $number) {
            author { login }
            userContentEdits(last: 100, before: $before) {
              pageInfo { hasPreviousPage startCursor }
              nodes { editedAt editor { login } }
            }
          }
        }
      }`,
      { owner, repo, number: Number(issueNumber), before },
    );
    const issue = data?.repository?.issue;
    author = author || issue?.author?.login || null;
    const connection = issue?.userContentEdits;
    for (const node of connection?.nodes || []) {
      edits.push({ editor: node.editor?.login || null, editedAt: node.editedAt });
    }
    if (!connection?.pageInfo?.hasPreviousPage) {
      break;
    }
    before = connection.pageInfo.startCursor;
  }
  return { author, edits: edits.sort((a, b) => a.editedAt.localeCompare(b.editedAt)) };
}

/** Who last edited an issue comment (null when it was never edited). */
async function fetchCommentEditor({ nodeId, token, graphqlFn = graphql }) {
  if (!nodeId) {
    return null;
  }
  if (graphqlFn === graphql) assertGraphqlAvailable('fetchCommentEditor');
  const data = await graphqlFn(
    token,
    `query($id: ID!) {
      node(id: $id) {
        ... on IssueComment { lastEditedAt editor { login } }
      }
    }`,
    { id: nodeId },
  );
  const node = data?.node;
  return node?.lastEditedAt ? node.editor?.login || null : null;
}

const BLOCKED_BY_MAX = 1000;

/**
 * Open issues that block `issueNumber` (GitHub issue dependencies), read over REST so Claude Code
 * cloud sessions can reach it. Every page is read; more than BLOCKED_BY_MAX blockers fails closed.
 * Exactly BLOCKED_BY_MAX is valid: the page after a full one is read, and an empty page ends the list.
 */
async function fetchIssueBlockedBy({ owner, repo, issueNumber, token, restFn = rest }) {
  try {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${Number(issueNumber)}`;
    const blockers = [];
    for (let page = 1; ; page += 1) {
      const batch = await restFn('GET', `${base}/dependencies/blocked_by?per_page=100&page=${page}`, token);
      if (!Array.isArray(batch)) throw new Error(`blocked_by did not return an array for issue #${issueNumber}`);
      blockers.push(...batch);
      if (blockers.length > BLOCKED_BY_MAX) {
        throw new Error(`issue #${issueNumber} has more than ${BLOCKED_BY_MAX} blocking issues`);
      }
      if (batch.length < 100) break;
    }
    const open = blockers.filter((b) => String(b.state || '').toLowerCase() === 'open').map((b) => b.number);
    return { open, error: null };
  } catch (error) {
    return { open: null, error: String(error?.message ?? error) };
  }
}

/**
 * Maps a GraphqlUnavailableError to a logged skip (#3109): logs `pipeline_v2_skip` with reason
 * `graphql-unavailable`, records it in `readFailures` when given, and returns true. Any other error returns false.
 */
function logGraphqlSkip(error, issue, readFailures, log = console.log) {
  if (!isGraphqlUnavailableError(error)) return false;
  log(JSON.stringify({ event: 'pipeline_v2_skip', issue, reason: error.reason, operation: error.operation }));
  if (readFailures) readFailures.push({ issue, message: error.message, reason: error.reason });
  return true;
}

/** CLI exit code for "blocked in this session": GraphQL is unavailable, nothing was read or written. */
const GRAPHQL_BLOCKED_EXIT = 3;

/** For a CLI's main().catch: a GraphqlUnavailableError is a logged skip with exit 3, not a crash. */
function exitOnGraphqlSkip(error, proc = process, log = console.log) {
  if (!logGraphqlSkip(error, null, null, log)) return false;
  proc.exitCode = GRAPHQL_BLOCKED_EXIT;
  return true;
}

module.exports = { fetchBodyEdits, fetchCommentEditor, fetchIssueBlockedBy, logGraphqlSkip, exitOnGraphqlSkip, GRAPHQL_BLOCKED_EXIT };

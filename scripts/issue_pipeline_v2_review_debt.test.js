'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  oldestUnresolvedThreadAt,
  copilotRequestSince,
  prReviewDebtSince,
  readReviewDebtSince,
} = require('./issue_pipeline_v2_review_debt');
const { STATES, buildStateCommentBody } = require('./lib/pr_review_request_lib');

const T1 = '2026-11-20T10:00:00Z';
const T2 = '2026-11-21T10:00:00Z';
const T3 = '2026-11-22T10:00:00Z';

function markerComment(state, id = 1) {
  return { id, user: { login: 'github-actions[bot]' }, body: buildStateCommentBody(state) };
}

/** Empty lists for review-status reads; timeline or pull payload for the main path. */
function restWithTimeline(timeline, pull) {
  return async (_m, path) => {
    if (path.includes('/timeline')) return timeline;
    if (path.includes('/comments') || path.includes('/reviews')) return [];
    return pull;
  };
}

const thread = (createdAt, isResolved = false) => ({ isResolved, comments: { nodes: [{ createdAt }] } });
// `graphql()` resolves to the response `data`, so the fixture is the data object itself.
const page = (nodes, hasNextPage = false, endCursor = null) => ({
  repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage, endCursor }, nodes } } },
});

test('oldest unresolved thread: resolved threads are ignored, pages are followed', async () => {
  const pages = [
    page([thread(T1, true), thread(T3)], true, 'c1'),
    page([thread(T2)]),
  ];
  const seen = [];
  const graphqlFn = async (_token, _q, vars) => {
    seen.push(vars.after);
    return pages.shift();
  };
  const at = await oldestUnresolvedThreadAt({ owner: 'o', repo: 'r', prNumber: 7, token: 't', graphqlFn });
  assert.equal(at, Date.parse(T2));
  assert.deepEqual(seen, [null, 'c1']);
});

test('oldest unresolved thread: none when every thread is resolved', async () => {
  const graphqlFn = async () => page([thread(T1, true)]);
  assert.equal(await oldestUnresolvedThreadAt({ owner: 'o', repo: 'r', prNumber: 7, token: 't', graphqlFn }), null);
});

test('oldest unresolved thread: a GraphQL error throws, never reads as no debt', async () => {
  const graphqlFn = async () => {
    throw new Error('GraphQL request failed');
  };
  await assert.rejects(oldestUnresolvedThreadAt({ owner: 'o', repo: 'r', prNumber: 7, token: 't', graphqlFn }));
});

test('copilot request: the time of the latest Copilot review_requested event', async () => {
  const timeline = [
    { event: 'review_requested', requested_reviewer: { login: 'copilot-pull-request-reviewer[bot]' }, created_at: T1 },
    { event: 'review_requested', requested_reviewer: { login: 'alice' }, created_at: T2 },
    { event: 'review_requested', requested_reviewer: { login: 'Copilot' }, created_at: T3 },
  ];
  const restFn = restWithTimeline(timeline, { requested_reviewers: [{ login: 'Copilot' }], updated_at: T1 });
  // the timeline list is paged through fetchAllPages: a short first batch ends the loop
  assert.equal(await copilotRequestSince({ owner: 'o', repo: 'r', prNumber: 7, token: 't', restFn }), Date.parse(T3));
});

test('copilot request: not pending means no debt from Copilot', async () => {
  const restFn = async () => ({ requested_reviewers: [{ login: 'alice' }], updated_at: T1 });
  assert.equal(await copilotRequestSince({ owner: 'o', repo: 'r', prNumber: 7, token: 't', restFn }), null);
});

test('copilot request: falls back to the PR updated_at when the request event is missing', async () => {
  const restFn = restWithTimeline([], { requested_reviewers: [{ login: 'copilot' }], updated_at: T2 });
  assert.equal(await copilotRequestSince({ owner: 'o', repo: 'r', prNumber: 7, token: 't', restFn }), Date.parse(T2));
});

test('copilot request: superseded Cursor fallback is not pending Copilot debt', async () => {
  const timeline = [
    { event: 'review_requested', requested_reviewer: { login: 'Copilot' }, created_at: T1 },
  ];
  let commentsCall = false;
  const restFn = async (_m, path) => {
    if (path.includes('/issues/7/comments') && !path.includes('/timeline')) {
      commentsCall = true;
      return [markerComment({ state: STATES.CURSOR_LAUNCHED, launched_at: T2 })];
    }
    if (path.includes('/timeline')) return timeline;
    if (path.includes('/comments') || path.includes('/reviews')) return [];
    return { requested_reviewers: [{ login: 'Copilot' }], updated_at: T1 };
  };
  assert.equal(await copilotRequestSince({ owner: 'o', repo: 'r', prNumber: 7, token: 't', restFn }), null);
  assert.equal(commentsCall, true);
});

test('PR debt: the earlier of an unresolved thread and a pending Copilot request', async () => {
  const graphqlFn = async () => page([thread(T3)]);
  const restFn = restWithTimeline(
    [{ event: 'review_requested', requested_reviewer: { login: 'Copilot' }, created_at: T1 }],
    { requested_reviewers: [{ login: 'Copilot' }], updated_at: T1 },
  );
  assert.equal(await prReviewDebtSince({ owner: 'o', repo: 'r', prNumber: 7, token: 't', graphqlFn, restFn }), Date.parse(T1));
});

test('readReviewDebtSince: oldest across PRs; a failing PR is logged and skipped', async () => {
  const logs = [];
  const debt = { 7: Date.parse(T2), 8: null, 9: Date.parse(T1) };
  const oldest = await readReviewDebtSince({
    owner: 'o',
    repo: 'r',
    prNumbers: [7, 8, 9, 10],
    token: 't',
    log: (m) => logs.push(m),
    graphqlFn: async (_t, _q, vars) => {
      if (vars.number === 10) throw new Error('boom');
      const at = debt[vars.number];
      return page(at == null ? [] : [{ isResolved: false, comments: { nodes: [{ createdAt: new Date(at).toISOString() }] } }]);
    },
    restFn: async () => ({ requested_reviewers: [], updated_at: T1 }),
  });
  assert.equal(oldest, Date.parse(T1));
  assert.equal(logs.length, 1);
  assert.match(logs[0], /PR #10/);
});

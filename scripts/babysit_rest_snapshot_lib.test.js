'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildReviewThreadsResponse,
  checkRollupFromRest,
  collectPages,
  fetchOpenPullCandidates,
  fetchOpenPullListing,
  fetchOpenPullSnapshots,
  fetchPullSnapshot,
  isCcrGraphqlRefusal,
  mergeableFromRest,
  pullSnapshot,
  RestSnapshotError,
} = require('./lib/babysit_rest_snapshot_lib');

const PULL = {
  number: 9,
  html_url: 'https://github.com/AgathaTrack/AgathaTrack/pull/9',
  base: { ref: 'main' },
  head: { ref: 'feature', sha: 'b'.repeat(40) },
  labels: [{ name: 'merge-lease' }],
  updated_at: '2026-12-01T00:00:00Z',
  title: 'Title',
  body: null,
  mergeable: null,
  state: 'open',
  draft: true,
};

test('isCcrGraphqlRefusal matches only the Claude Code refusal text', () => {
  assert.equal(isCcrGraphqlRefusal('gh: GitHub GraphQL is not available from Claude Code sessions (HTTP 403)'), true);
  assert.equal(isCcrGraphqlRefusal('HTTP 500: upstream failure'), false);
  assert.equal(isCcrGraphqlRefusal(''), false);
  assert.equal(isCcrGraphqlRefusal(undefined), false);
});

test('mergeableFromRest maps true, false and not-yet-computed to the GraphQL enum', () => {
  assert.equal(mergeableFromRest(true), 'MERGEABLE');
  assert.equal(mergeableFromRest(false), 'CONFLICTING');
  assert.equal(mergeableFromRest(null), 'UNKNOWN');
});

test('pullSnapshot returns exactly the requested fields with gh pr view names', () => {
  const snap = pullSnapshot(PULL, ['number', 'url', 'baseRefName', 'headRefName', 'labels', 'isDraft', 'headRefOid', 'body', 'state']);
  assert.deepEqual(snap, {
    number: 9,
    url: 'https://github.com/AgathaTrack/AgathaTrack/pull/9',
    baseRefName: 'main',
    headRefName: 'feature',
    labels: [{ name: 'merge-lease' }],
    isDraft: true,
    headRefOid: 'b'.repeat(40),
    body: '',
    state: 'OPEN',
  });
});

test('pullSnapshot reports a merged PR as MERGED, not CLOSED', () => {
  assert.equal(pullSnapshot({ ...PULL, state: 'closed', merged: true }, ['state']).state, 'MERGED');
  assert.equal(pullSnapshot({ ...PULL, state: 'closed', merged_at: '2026-12-02T00:00:00Z' }, ['state']).state, 'MERGED');
  assert.equal(pullSnapshot({ ...PULL, state: 'closed', merged: false }, ['state']).state, 'CLOSED');
});

test('fetchPullSnapshot reads the pull and its rollup from REST, using the head sha', () => {
  const paths = [];
  const api = (apiPath) => {
    paths.push(apiPath);
    if (apiPath.endsWith('/pulls/9')) return { ...PULL, mergeable: true };
    if (apiPath.includes('/check-runs?')) {
      return { total_count: 1, check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] };
    }
    if (apiPath.includes('/status?')) return { total_count: 1, statuses: [{ context: 'legacy', state: 'pending' }] };
    throw new Error(`unexpected ${apiPath}`);
  };
  const snap = fetchPullSnapshot({ api, repoPath: '{owner}/{repo}', number: 9, fields: ['mergeable', 'statusCheckRollup'] });
  assert.equal(snap.mergeable, 'MERGEABLE');
  assert.deepEqual(snap.statusCheckRollup, [
    { __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS', state: 'SUCCESS' },
    { __typename: 'StatusContext', context: 'legacy', state: 'PENDING' },
  ]);
  assert.ok(paths.every((p) => p.startsWith('repos/{owner}/{repo}/')));
  assert.ok(paths.includes(`repos/{owner}/{repo}/commits/${'b'.repeat(40)}/check-runs?per_page=100&page=1`));
});

test('fetchPullSnapshot skips the rollup reads when the rollup is not requested', () => {
  const paths = [];
  const api = (apiPath) => {
    paths.push(apiPath);
    return { ...PULL, mergeable: false };
  };
  const snap = fetchPullSnapshot({ api, repoPath: 'o/r', number: 9, fields: ['mergeable'] });
  assert.equal(snap.mergeable, 'CONFLICTING');
  assert.deepEqual(paths, ['repos/o/r/pulls/9']);
});

test('fetchOpenPullSnapshots asks for the base with a limit and projects each open PR', () => {
  const paths = [];
  const api = (apiPath) => {
    paths.push(apiPath);
    if (apiPath.startsWith('repos/o/r/pulls?')) return [{ number: 9 }, { number: 10 }, { number: 11 }];
    if (apiPath.endsWith('/pulls/9') || apiPath.endsWith('/pulls/10')) return { ...PULL, number: Number(apiPath.split('/').pop()) };
    throw new Error(`unexpected ${apiPath}`);
  };
  const prs = fetchOpenPullSnapshots({ api, repoPath: 'o/r', base: 'release/x', limit: 2, fields: ['number', 'baseRefName'] });
  assert.deepEqual(prs.map((p) => p.number), [9, 10], 'only the first `limit` PRs are read');
  assert.equal(paths[0], 'repos/o/r/pulls?state=open&base=release%2Fx&per_page=2');
});

test('fetchOpenPullListing makes one list call and never reads a PR or its checks', () => {
  const paths = [];
  const api = (apiPath) => {
    paths.push(apiPath);
    if (apiPath.startsWith('repos/o/r/pulls?')) return [{ ...PULL, number: 9, labels: [{ name: 'merge-lease' }] }, { ...PULL, number: 10 }];
    throw new Error(`unexpected ${apiPath}`);
  };
  const prs = fetchOpenPullListing({ api, repoPath: 'o/r', base: 'main', limit: 100, fields: ['number', 'labels', 'headRefName'] });
  assert.deepEqual(paths, ['repos/o/r/pulls?state=open&base=main&per_page=100']);
  assert.deepEqual(prs.map((p) => p.number), [9, 10]);
  assert.deepEqual(prs[0].labels, [{ name: 'merge-lease' }]);
  assert.equal(prs[0].headRefName, 'feature');
});

test('fetchOpenPullListing refuses fields the list cannot carry', () => {
  const api = () => [{ ...PULL, number: 9 }];
  assert.throws(
    () => fetchOpenPullListing({ api, repoPath: 'o/r', base: 'main', limit: 100, fields: ['number', 'mergeable'] }),
    RestSnapshotError,
  );
});

test('fetchOpenPullCandidates reads check runs only for MERGEABLE PRs', () => {
  const checkReads = [];
  const api = (apiPath) => {
    if (apiPath.startsWith('repos/o/r/pulls?')) return [{ number: 9 }, { number: 10 }];
    if (apiPath === 'repos/o/r/pulls/9') return { ...PULL, number: 9, mergeable: true, head: { ref: 'f', sha: 'c'.repeat(40) } };
    if (apiPath === 'repos/o/r/pulls/10') return { ...PULL, number: 10, mergeable: false };
    if (apiPath.includes('/commits/') && apiPath.includes('/check-runs?')) {
      checkReads.push(apiPath);
      return { check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] };
    }
    if (apiPath.includes('/commits/') && apiPath.includes('/status?')) return { statuses: [] };
    throw new Error(`unexpected ${apiPath}`);
  };
  const prs = fetchOpenPullCandidates({ api, repoPath: 'o/r', base: 'main', limit: 100, fields: ['number', 'mergeable', 'statusCheckRollup'] });
  assert.equal(checkReads.length, 1, 'only the MERGEABLE PR (9) has its checks read');
  assert.ok(checkReads[0].includes('c'.repeat(40)));
  assert.equal(prs[0].mergeable, 'MERGEABLE');
  assert.ok(Array.isArray(prs[0].statusCheckRollup));
  assert.equal(prs[1].mergeable, 'CONFLICTING');
  assert.equal(prs[1].statusCheckRollup, null, 'non-mergeable PRs carry no rollup');
});

test('checkRollupFromRest keeps only the newest run per name, as GraphQL does', () => {
  const rollup = checkRollupFromRest({
    checkRuns: [
      { id: 10, name: 'scope-runner', status: 'completed', conclusion: 'cancelled' },
      { id: 12, name: 'scope-runner', status: 'completed', conclusion: 'success' },
      { id: 11, name: 'ci', status: 'completed', conclusion: 'failure' },
    ],
    statuses: [
      { id: 1, context: 'legacy', state: 'failure' },
      { id: 2, context: 'legacy', state: 'success' },
    ],
  });
  const scope = rollup.filter((item) => item.name === 'scope-runner');
  assert.equal(scope.length, 1, 'one entry per check name');
  assert.equal(scope[0].state, 'SUCCESS', 'the superseded cancelled run does not count');
  assert.equal(rollup.find((item) => item.name === 'ci').state, 'FAILURE', 'a newest failure still counts');
  const legacy = rollup.filter((item) => item.context === 'legacy');
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].state, 'SUCCESS');
});

test('collectPages stops on a short page and returns keyed and bare lists in order', () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: i }));
  const pages = [full, [{ id: 100 }]];
  const seen = [];
  const api = (apiPath) => {
    seen.push(apiPath);
    return { total_count: 101, items: pages[seen.length - 1] };
  };
  const items = collectPages(api, 'repos/o/r/things', 'items');
  assert.equal(items.length, 101);
  assert.equal(items[100].id, 100);
  assert.equal(seen.length, 2);
  assert.equal(collectPages(() => [{ id: 1 }], 'repos/o/r/things', 'unused').length, 1);
});

test('buildReviewThreadsResponse fails on an orphan comment and on a reply without a root', () => {
  const comment = (id, extra = {}) => ({
    id,
    user: { login: 'human' },
    body: 'x',
    path: 'a',
    line: 1,
    html_url: 'u',
    created_at: '2026-12-01T00:00:00Z',
    ...extra,
  });
  assert.throws(
    () => buildReviewThreadsResponse({ threads: [], comments: [comment(1)] }),
    (error) => error instanceof RestSnapshotError && /belong to no CCR thread/.test(error.message),
  );
  assert.throws(
    () => buildReviewThreadsResponse({
      threads: [{ resolved: false, comment_ids: [2] }],
      comments: [comment(2, { in_reply_to_id: 1 })],
    }),
    (error) => error instanceof RestSnapshotError && /no root comment/.test(error.message),
  );
  const ok = buildReviewThreadsResponse({
    threads: [{ resolved: true, comment_ids: [3] }],
    comments: [comment(3, { user: { login: 'copilot[bot]' } })],
  });
  const [node] = ok.data.repository.pullRequest.reviewThreads.nodes;
  assert.equal(node.isResolved, true);
  assert.equal(node.comments.nodes[0].author.login, 'copilot');
});

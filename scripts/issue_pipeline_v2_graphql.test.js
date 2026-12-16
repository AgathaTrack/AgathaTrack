'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchIssueBlockedBy } = require('./issue_pipeline_v2_graphql');

/** REST fake: serves `pages` (arrays) in order for the blocked_by route, and records each path. */
function blockedByRest(pages) {
  const paths = [];
  const restFn = async (method, path) => {
    paths.push(`${method} ${path}`);
    return pages.shift();
  };
  return { restFn, paths };
}

test('blocked-by: open blockers are returned, closed ones are not', async () => {
  const { restFn, paths } = blockedByRest([
    [
      { number: 100, state: 'open' },
      { number: 101, state: 'closed' },
      { number: 102, state: 'OPEN' },
    ],
  ]);
  const result = await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn });
  assert.deepEqual(result, { open: [100, 102], error: null });
  assert.deepEqual(paths, ['GET /repos/o/r/issues/9/dependencies/blocked_by?per_page=100&page=1']);
});

test('blocked-by: no blockers is an empty open list, not an error', async () => {
  const { restFn } = blockedByRest([[]]);
  assert.deepEqual(await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn }), {
    open: [],
    error: null,
  });
});

test('blocked-by: a full page is followed to the next page', async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ number: 1000 + i, state: 'closed' }));
  const { restFn, paths } = blockedByRest([full, [{ number: 7, state: 'open' }]]);
  const result = await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn });
  assert.deepEqual(result, { open: [7], error: null });
  assert.equal(paths.length, 2);
  assert.match(paths[1], /page=2$/);
});

test('blocked-by: exactly 1000 blockers is valid (the empty page after a full one ends the list)', async () => {
  const full = (base) => Array.from({ length: 100 }, (_, i) => ({ number: base + i, state: 'open' }));
  const pages = [...Array.from({ length: 10 }, (_, p) => full(p * 100 + 1)), []];
  const { restFn } = blockedByRest(pages);
  const result = await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn });
  assert.equal(result.error, null);
  assert.equal(result.open.length, 1000);
});

test('blocked-by: more than 1000 blockers fails closed', async () => {
  const full = (base) => Array.from({ length: 100 }, (_, i) => ({ number: base + i, state: 'open' }));
  const pages = [...Array.from({ length: 10 }, (_, p) => full(p * 100 + 1)), [{ number: 1001, state: 'open' }]];
  const { restFn } = blockedByRest(pages);
  const result = await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn });
  assert.equal(result.open, null);
  assert.match(result.error, /more than 1000/);
});

test('blocked-by: a REST error fails closed (open is null, error set)', async () => {
  const restFn = async () => {
    throw new Error('GitHub REST GET failed (403)');
  };
  const result = await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn });
  assert.equal(result.open, null);
  assert.match(result.error, /403/);
});

test('blocked-by: a non-array answer fails closed', async () => {
  const { restFn } = blockedByRest([{ message: 'unexpected' }]);
  const result = await fetchIssueBlockedBy({ owner: 'o', repo: 'r', issueNumber: 9, token: 't', restFn });
  assert.equal(result.open, null);
  assert.match(result.error, /did not return an array/);
});

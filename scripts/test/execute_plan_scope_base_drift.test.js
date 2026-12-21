'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  driftPathsOverlapPrPaths,
  listBaseDriftPaths,
  prLogicalDiffMatches,
  canCarryForwardScopeAck,
} = require('../lib/execute_plan_scope_base_drift');

function mockClient(routes) {
  const cmp = (key) => {
    const entry = routes[key];
    if (!entry) throw new Error(`missing compare ${key}`);
    return {
      merge_base_commit: entry.merge_base_commit ?? null,
      files: entry.files || [],
      commits: entry.commits || [],
      ahead_by: entry.ahead_by ?? (entry.commits || []).length,
      files_truncated: entry.files_truncated ?? false,
      commits_truncated: entry.commits_truncated ?? false,
    };
  };
  return {
    async getCommitSha(ref) {
      if (routes[`sha:${ref}`]) return routes[`sha:${ref}`];
      if (ref === 'main') return routes['sha:main'] || 'main-tip';
      throw new Error(`missing sha:${ref}`);
    },
    compare: async (base, head) => cmp(`${base}...${head}`),
    async getCommit(sha) {
      return { files: routes[`commit:${sha}`] || [] };
    },
    async getFileShasAtRef(paths, ref) {
      const map = routes[`shas:${ref}`];
      if (!map) throw new Error(`missing shas:${ref}`);
      const out = new Map();
      for (const p of paths) out.set(p, map[p] ?? null);
      return out;
    },
  };
}

test('driftPathsOverlapPrPaths detects overlap including rename previous path', () => {
  assert.equal(driftPathsOverlapPrPaths(['docs/a.md'], ['server/x.js']), false);
  assert.equal(driftPathsOverlapPrPaths(['docs/a.md', 'old.js'], ['old.js', 'server/x.js']), true);
});

test('listBaseDriftPaths unions paths from each base commit since merge-base', async () => {
  const client = mockClient({
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [] },
    'mb...main-tip': { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': [{ filename: 'docs/readme.md' }],
  });
  const res = await listBaseDriftPaths(client, { baseSha: 'main-tip', approvedHeadSha: 'h1' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.paths, ['docs/readme.md']);
});

test('listBaseDriftPaths detects overlap when a touched path was reverted on base', async () => {
  const prPath = 'db/migrations/099_x.sql';
  const client = mockClient({
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [] },
    'mb...main-tip': {
      ahead_by: 2,
      commits: [{ sha: 'c1' }, { sha: 'c2' }],
      files: [],
    },
    'commit:c1': [{ filename: prPath }],
    'commit:c2': [{ filename: prPath, previous_filename: prPath, status: 'modified' }],
  });
  const res = await listBaseDriftPaths(client, { baseSha: 'main-tip', approvedHeadSha: 'h1' });
  assert.equal(res.ok, true);
  assert.ok(driftPathsOverlapPrPaths(res.paths, [prPath]));
});

test('canCarryForwardScopeAck allows docs-only drift with identical PR diff', async () => {
  const H1 = 'h1';
  const H2 = 'h2';
  const prPath = 'db/migrations/099_x.sql';
  const client = mockClient({
    'sha:main': 'main-tip',
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'main-tip...h2': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'mb...main-tip': { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': [{ filename: 'docs/readme.md' }],
    'shas:h1': { [prPath]: 'blob-a' },
    'shas:h2': { [prPath]: 'blob-a' },
  });
  const res = await canCarryForwardScopeAck(client, {
    baseRef: 'main',
    approvedHeadSha: H1,
    currentHeadSha: H2,
    prChangedPaths: [prPath],
  });
  assert.deepEqual(res, { ok: true });
});

test('canCarryForwardScopeAck denies when base drift overlaps PR paths', async () => {
  const prPath = 'db/migrations/099_x.sql';
  const client = mockClient({
    'sha:main': 'main-tip',
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'mb...main-tip': { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': [{ filename: prPath }],
    'main-tip...h2': { files: [{ filename: prPath }] },
    'shas:h1': { [prPath]: 'a' },
    'shas:h2': { [prPath]: 'a' },
  });
  const res = await canCarryForwardScopeAck(client, {
    baseRef: 'main',
    approvedHeadSha: 'h1',
    currentHeadSha: 'h2',
    prChangedPaths: [prPath],
  });
  assert.deepEqual(res, { ok: false, reason: 'base_drift_overlap' });
});

test('canCarryForwardScopeAck denies when blob SHA differs at same paths', async () => {
  const prPath = 'server/app.js';
  const client = mockClient({
    'sha:main': 'main-tip',
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'main-tip...h2': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'mb...main-tip': { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': [{ filename: 'docs/x.md' }],
    'shas:h1': { [prPath]: 'v1' },
    'shas:h2': { [prPath]: 'v2' },
  });
  assert.equal(
    await prLogicalDiffMatches(client, {
      baseSha: 'main-tip',
      approvedHeadSha: 'h1',
      currentHeadSha: 'h2',
      prChangedPaths: [prPath],
    }),
    false,
  );
  const res = await canCarryForwardScopeAck(client, {
    baseRef: 'main',
    approvedHeadSha: 'h1',
    currentHeadSha: 'h2',
    prChangedPaths: [prPath],
  });
  assert.deepEqual(res, { ok: false, reason: 'pr_diff_changed' });
});

test('canCarryForwardScopeAck denies when changed-file set differs', async () => {
  const client = mockClient({
    'sha:main': 'main-tip',
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: 'a.js' }] },
    'main-tip...h2': { merge_base_commit: { sha: 'mb' }, files: [{ filename: 'a.js' }, { filename: 'b.js' }] },
    'mb...main-tip': { ahead_by: 0, commits: [], files: [] },
    'shas:h1': { 'a.js': 'x' },
    'shas:h2': { 'a.js': 'x', 'b.js': 'y' },
  });
  const res = await canCarryForwardScopeAck(client, {
    baseRef: 'main',
    approvedHeadSha: 'h1',
    currentHeadSha: 'h2',
    prChangedPaths: ['a.js', 'b.js'],
  });
  assert.deepEqual(res, { ok: false, reason: 'pr_diff_changed' });
});

test('listBaseDriftPaths fails closed when a drift commit reports max file page', async () => {
  const files300 = Array.from({ length: 300 }, (_, i) => ({ filename: `docs/f${i}.md` }));
  const client = mockClient({
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [] },
    'mb...main-tip': { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': files300,
  });
  const res = await listBaseDriftPaths(client, { baseSha: 'main-tip', approvedHeadSha: 'h1' });
  assert.deepEqual(res, { ok: false, reason: 'compare_incomplete', paths: [] });
});

test('canCarryForwardScopeAck fails closed when compare file list is truncated', async () => {
  const prPath = 'server/app.js';
  const client = mockClient({
    'sha:main': 'main-tip',
    'main-tip...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }], files_truncated: true },
    'mb...main-tip': { ahead_by: 0, commits: [], files: [] },
    'main-tip...h2': { files: [{ filename: prPath }] },
    'shas:h1': { [prPath]: 'a' },
    'shas:h2': { [prPath]: 'a' },
  });
  const res = await canCarryForwardScopeAck(client, {
    baseRef: 'main',
    approvedHeadSha: 'h1',
    currentHeadSha: 'h2',
    prChangedPaths: [prPath],
  });
  assert.deepEqual(res, { ok: false, reason: 'compare_incomplete' });
});
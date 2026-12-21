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
  return {
    async compare(base, head) {
      const key = `${base}...${head}`;
      const entry = routes[key];
      if (!entry) throw new Error(`missing compare ${key}`);
      if (entry.throws) throw entry.throws;
      return entry;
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

test('listBaseDriftPaths returns paths on base since merge-base at approved head', async () => {
  const baseRef = 'main';
  const H1 = 'h1';
  const mergeBase = 'mb';
  const client = mockClient({
    'main...h1': { merge_base_commit: { sha: mergeBase }, files: [] },
    'mb...main': { files: [{ filename: 'docs/readme.md' }] },
  });
  const res = await listBaseDriftPaths(client, { baseRef, approvedHeadSha: H1 });
  assert.equal(res.ok, true);
  assert.deepEqual(res.paths, ['docs/readme.md']);
});

test('canCarryForwardScopeAck allows docs-only drift with identical PR diff', async () => {
  const baseRef = 'main';
  const H1 = 'h1';
  const H2 = 'h2';
  const mergeBase = 'mb';
  const prPath = 'db/migrations/099_x.sql';
  const client = mockClient({
    'main...h1': { merge_base_commit: { sha: mergeBase }, files: [{ filename: prPath }] },
    'main...h2': { merge_base_commit: { sha: mergeBase }, files: [{ filename: prPath }] },
    'mb...main': { files: [{ filename: 'docs/readme.md' }] },
    'shas:h1': { [prPath]: 'blob-a' },
    'shas:h2': { [prPath]: 'blob-a' },
  });
  const res = await canCarryForwardScopeAck(client, {
    baseRef,
    approvedHeadSha: H1,
    currentHeadSha: H2,
    prChangedPaths: [prPath],
  });
  assert.deepEqual(res, { ok: true });
});

test('canCarryForwardScopeAck denies when base drift overlaps PR paths', async () => {
  const prPath = 'db/migrations/099_x.sql';
  const client = mockClient({
    'main...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'mb...main': { files: [{ filename: prPath }] },
    'main...h2': { files: [{ filename: prPath }] },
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
    'main...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'main...h2': { merge_base_commit: { sha: 'mb' }, files: [{ filename: prPath }] },
    'mb...main': { files: [{ filename: 'docs/x.md' }] },
    'shas:h1': { [prPath]: 'v1' },
    'shas:h2': { [prPath]: 'v2' },
  });
  assert.equal(
    await prLogicalDiffMatches(client, { baseRef: 'main', approvedHeadSha: 'h1', currentHeadSha: 'h2' }),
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
    'main...h1': { merge_base_commit: { sha: 'mb' }, files: [{ filename: 'a.js' }] },
    'main...h2': { merge_base_commit: { sha: 'mb' }, files: [{ filename: 'a.js' }, { filename: 'b.js' }] },
    'mb...main': { files: [] },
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
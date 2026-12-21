'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  qualifiesOwnerScopeAck,
  findOwnerScopeAckReview,
  resolveOwnerScopeAckReview,
} = require('../lib/execute_plan_scope_ack');

const HEAD = 'a'.repeat(40);
const owners = ['KanopeeKa'];
const bot = 'pawpet-bot';

test('qualifiesOwnerScopeAck requires APPROVED review on head by configured owner', () => {
  const ok = { state: 'APPROVED', commit_id: HEAD, user: { login: 'KanopeeKa' }, id: 2 };
  assert.equal(qualifiesOwnerScopeAck(ok, { headSha: HEAD, owners, botLogin: bot }), true);
  assert.equal(qualifiesOwnerScopeAck({ ...ok, commit_id: 'b'.repeat(40) }, { headSha: HEAD, owners, botLogin: bot }), false);
  assert.equal(qualifiesOwnerScopeAck({ ...ok, state: 'CHANGES_REQUESTED' }, { headSha: HEAD, owners, botLogin: bot }), false);
  assert.equal(qualifiesOwnerScopeAck({ ...ok, user: { login: 'stranger' } }, { headSha: HEAD, owners, botLogin: bot }), false);
  assert.equal(qualifiesOwnerScopeAck({ ...ok, user: { login: bot } }, { headSha: HEAD, owners, botLogin: bot }), false);
});

test('findOwnerScopeAckReview picks the newest qualifying review', () => {
  const reviews = [
    { id: 1, state: 'APPROVED', commit_id: HEAD, user: { login: 'KanopeeKa' } },
    { id: 3, state: 'APPROVED', commit_id: HEAD, user: { login: 'KanopeeKa' } },
    { id: 2, state: 'APPROVED', commit_id: 'b'.repeat(40), user: { login: 'KanopeeKa' } },
  ];
  assert.equal(findOwnerScopeAckReview(reviews, { headSha: HEAD, owners, botLogin: bot }).id, 3);
});

test('findOwnerScopeAckReview ignores stale approval after CHANGES_REQUESTED', () => {
  const reviews = [
    { id: 1, state: 'APPROVED', commit_id: HEAD, user: { login: 'KanopeeKa' } },
    { id: 2, state: 'CHANGES_REQUESTED', commit_id: HEAD, user: { login: 'KanopeeKa' } },
  ];
  assert.equal(findOwnerScopeAckReview(reviews, { headSha: HEAD, owners, botLogin: bot }), null);
});

const H1 = '1'.repeat(40);
const H2 = '2'.repeat(40);
const MERGE = '0'.repeat(40);
const FORBIDDEN = 'db/migrations/099_x.sql';

const MAIN_TIP = 'f'.repeat(40);

function carryClient(overrides = {}) {
  const routes = {
    'sha:main': MAIN_TIP,
    [`${MAIN_TIP}...${H1}`]: { merge_base_commit: { sha: MERGE }, files: [{ filename: FORBIDDEN }] },
    [`${MAIN_TIP}...${H2}`]: { merge_base_commit: { sha: MERGE }, files: [{ filename: FORBIDDEN }] },
    [`${MERGE}...${MAIN_TIP}`]: { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': [{ filename: 'docs/readme.md' }],
    [`shas:${H1}`]: { [FORBIDDEN]: 'blob-same' },
    [`shas:${H2}`]: { [FORBIDDEN]: 'blob-same' },
    ...overrides,
  };
  const cmp = (key) => {
    const entry = routes[key];
    if (!entry) throw new Error(`compare ${key}`);
    return {
      merge_base_commit: entry.merge_base_commit ?? null,
      files: entry.files || [],
      commits: entry.commits || [],
      ahead_by: entry.ahead_by ?? 0,
      files_truncated: entry.files_truncated ?? false,
      commits_truncated: entry.commits_truncated ?? false,
    };
  };
  return {
    getCommitSha: async (ref) => routes[`sha:${ref}`] || (ref === 'main' ? MAIN_TIP : ref),
    compare: async (base, head) => cmp(`${base}...${head}`),
    getCommit: async (sha) => ({ files: routes[`commit:${sha}`] || [] }),
    getFileShasAtRef: async (paths, ref) => {
      const map = routes[`shas:${ref}`];
      const out = new Map();
      for (const p of paths) out.set(p, map[p] ?? null);
      return out;
    },
  };
}

const carryOpts = {
  headSha: H2,
  owners,
  botLogin: bot,
  baseRef: 'main',
  prChangedPaths: [FORBIDDEN],
};

test('resolveOwnerScopeAckReview carry-forwards APPROVED review from pre-rebase head', async () => {
  const reviews = [{ id: 99, state: 'APPROVED', commit_id: H1, user: { login: 'KanopeeKa' } }];
  const r = await resolveOwnerScopeAckReview(carryClient(), reviews, carryOpts);
  assert.equal(r.id, 99);
});

test('resolveOwnerScopeAckReview denies carry-forward when CHANGES_REQUESTED on current head', async () => {
  const reviews = [
    { id: 99, state: 'APPROVED', commit_id: H1, user: { login: 'KanopeeKa' } },
    { id: 100, state: 'CHANGES_REQUESTED', commit_id: H2, user: { login: 'KanopeeKa' } },
  ];
  assert.equal(await resolveOwnerScopeAckReview(carryClient(), reviews, carryOpts), null);
});

test('resolveOwnerScopeAckReview denies carry-forward when main drift overlaps PR paths', async () => {
  const reviews = [{ id: 99, state: 'APPROVED', commit_id: H1, user: { login: 'KanopeeKa' } }];
  const client = carryClient({
    [`${MERGE}...${MAIN_TIP}`]: { ahead_by: 1, commits: [{ sha: 'c1' }], files: [] },
    'commit:c1': [{ filename: FORBIDDEN }],
  });
  assert.equal(await resolveOwnerScopeAckReview(client, reviews, carryOpts), null);
});

test('resolveOwnerScopeAckReview ignores superseded APPROVED on pre-rebase head', async () => {
  const reviews = [
    { id: 98, state: 'APPROVED', commit_id: H1, user: { login: 'KanopeeKa' } },
    { id: 99, state: 'CHANGES_REQUESTED', commit_id: H1, user: { login: 'KanopeeKa' } },
  ];
  assert.equal(await resolveOwnerScopeAckReview(carryClient(), reviews, carryOpts), null);
});

test('resolveOwnerScopeAckReview denies carry-forward when current head review is DISMISSED', async () => {
  const reviews = [
    { id: 99, state: 'APPROVED', commit_id: H1, user: { login: 'KanopeeKa' } },
    { id: 100, state: 'DISMISSED', commit_id: H2, user: { login: 'KanopeeKa' } },
  ];
  assert.equal(await resolveOwnerScopeAckReview(carryClient(), reviews, carryOpts), null);
});

test('resolveOwnerScopeAckReview denies carry-forward after CHANGES_REQUESTED on intermediate head', async () => {
  const H0 = '3'.repeat(40);
  const reviews = [
    { id: 1, state: 'APPROVED', commit_id: H0, user: { login: 'KanopeeKa' }, submitted_at: '2026-01-01T10:00:00Z' },
    { id: 2, state: 'CHANGES_REQUESTED', commit_id: H1, user: { login: 'KanopeeKa' }, submitted_at: '2026-01-01T11:00:00Z' },
  ];
  const client = carryClient({
    [`${MAIN_TIP}...${H0}`]: { merge_base_commit: { sha: MERGE }, files: [{ filename: FORBIDDEN }] },
    [`shas:${H0}`]: { [FORBIDDEN]: 'blob-same' },
  });
  assert.equal(await resolveOwnerScopeAckReview(client, reviews, carryOpts), null);
});

test('resolveOwnerScopeAckReview uses submitted_at not review id for substantive ordering', async () => {
  const H0 = '3'.repeat(40);
  const reviews = [
    {
      id: 2,
      state: 'APPROVED',
      commit_id: H0,
      user: { login: 'KanopeeKa' },
      submitted_at: '2026-01-01T10:00:00Z',
    },
    {
      id: 1,
      state: 'CHANGES_REQUESTED',
      commit_id: H1,
      user: { login: 'KanopeeKa' },
      submitted_at: '2026-01-01T11:00:00Z',
    },
  ];
  const client = carryClient({
    [`${MAIN_TIP}...${H0}`]: { merge_base_commit: { sha: MERGE }, files: [{ filename: FORBIDDEN }] },
    [`shas:${H0}`]: { [FORBIDDEN]: 'blob-same' },
  });
  assert.equal(await resolveOwnerScopeAckReview(client, reviews, carryOpts), null);
});

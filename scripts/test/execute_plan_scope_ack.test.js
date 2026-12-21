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

function carryClient(overrides = {}) {
  const routes = {
    [`main...${H1}`]: { merge_base_commit: { sha: MERGE }, files: [{ filename: FORBIDDEN }] },
    [`main...${H2}`]: { merge_base_commit: { sha: MERGE }, files: [{ filename: FORBIDDEN }] },
    [`${MERGE}...main`]: { files: [{ filename: 'docs/readme.md' }] },
    [`shas:${H1}`]: { [FORBIDDEN]: 'blob-same' },
    [`shas:${H2}`]: { [FORBIDDEN]: 'blob-same' },
    ...overrides,
  };
  return {
    compare: async (base, head) => {
      const entry = routes[`${base}...${head}`];
      if (!entry) throw new Error(`compare ${base}...${head}`);
      return entry;
    },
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
  const client = carryClient({ [`${MERGE}...main`]: { files: [{ filename: FORBIDDEN }] } });
  assert.equal(await resolveOwnerScopeAckReview(client, reviews, carryOpts), null);
});

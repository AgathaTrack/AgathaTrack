'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGitHubClient } = require('../lib/execute_plan_github');
const { runScopeCheck } = require('../lib/execute_plan_scope_run');
const { createFakeFetch } = require('./helpers/execute_plan_fake_fetch');
const { workflowRunRoute } = require('./helpers/execute_plan_wp12');

const REPO = 'acme/app';
const R = `/repos/${REPO}`;
const CONFIG = { owners: ['KanopeeKa'], bot_login: 'pawpet-bot' };
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const file = (text) => ({ body: { type: 'file', encoding: 'base64', content: b64(text), sha: 'x' } });

function setup(extra = {}) {
  const routes = {
    ...workflowRunRoute(REPO),
    [`GET ${R}/contents/.github/execute-plan.config.json?ref=main`]: file(JSON.stringify(CONFIG)),
    [`GET ${R}/pulls/5/files?per_page=100`]: { body: [] },
    ...extra,
  };
  const fake = createFakeFetch(routes);
  const client = createGitHubClient({ repo: REPO, token: 't', fetchImpl: fake, sleep: async () => {} });
  return { client };
}

const phasePr = {
  prNumber: 5,
  headSha: 'a'.repeat(40),
  headRef: 'feature/x',
  baseRef: 'main',
  headRepo: REPO,
  repo: REPO,
  now: '2026-10-16T10:00:00Z',
};

test('runScopeCheck carry-forwards owner ack after docs-only main drift (#3107 shape)', async () => {
  const H1 = '1'.repeat(40);
  const H2 = '2'.repeat(40);
  const mergeBase = '0'.repeat(40);
  const mainTip = 'f'.repeat(40);
  const docCommit = 'd'.repeat(40);
  const forbidden = 'db/migrations/099_x.sql';
  const blobId = 'same-blob';
  const prev = process.env.FORBIDDEN_GATE_MODE;
  process.env.FORBIDDEN_GATE_MODE = 'enforce';
  try {
    const { client } = setup({
      [`GET ${R}/pulls/5/files?per_page=100`]: { body: [{ filename: forbidden }] },
      [`GET ${R}/pulls/5`]: { body: { user: { login: 'pawpet-bot' }, body: '', head: { sha: H2, ref: 'feature/x' } } },
      [`GET ${R}/pulls/5/reviews?per_page=100`]: {
        body: [{ id: 3107, state: 'APPROVED', commit_id: H1, user: { login: 'KanopeeKa' } }],
      },
      [`GET ${R}/commits/main`]: { body: { sha: mainTip } },
      [`GET ${R}/compare/${mainTip}...${H1}`]: {
        body: {
          merge_base_commit: { sha: mergeBase },
          files: [{ filename: forbidden }],
          commits: [],
        },
      },
      [`GET ${R}/compare/${mainTip}...${H2}`]: {
        body: {
          merge_base_commit: { sha: mergeBase },
          files: [{ filename: forbidden }],
          commits: [],
        },
      },
      [`GET ${R}/compare/${mergeBase}...${mainTip}`]: {
        body: {
          ahead_by: 1,
          files: [],
          commits: [{ sha: docCommit }],
        },
      },
      [`GET ${R}/commits/${docCommit}`]: {
        body: { files: [{ filename: 'docs/pipelines/ci-cd-gates.md' }] },
      },
      [`GET ${R}/commits/${H1}`]: { body: { sha: H1 } },
      [`GET ${R}/commits/${H2}`]: { body: { sha: H2 } },
      [`GET ${R}/git/trees/${encodeURIComponent(H1)}?recursive=1`]: {
        body: { truncated: false, tree: [{ path: forbidden, type: 'blob', sha: blobId }] },
      },
      [`GET ${R}/git/trees/${encodeURIComponent(H2)}?recursive=1`]: {
        body: { truncated: false, tree: [{ path: forbidden, type: 'blob', sha: blobId }] },
      },
    });
    const res = await runScopeCheck(client, { ...phasePr, headSha: H2 });
    assert.deepEqual([res.conclusion, res.title], ['success', 'ok']);
    assert.match(res.summary, /Forbidden — owner-approved \(review #3107\)/);
    assert.match(res.summary, /db\/migrations\/099_x\.sql/);
  } finally {
    if (prev === undefined) delete process.env.FORBIDDEN_GATE_MODE;
    else process.env.FORBIDDEN_GATE_MODE = prev;
  }
});
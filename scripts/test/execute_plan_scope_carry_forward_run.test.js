'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGitHubClient } = require('../lib/execute_plan_github');
const { buildSnapshotFromPlan } = require('../lib/execute_plan_snapshot_v2');
const { runScopeCheck } = require('../lib/execute_plan_scope_run');
const { createFakeFetch } = require('./helpers/execute_plan_fake_fetch');
const { workflowRunRoute } = require('./helpers/execute_plan_wp12');

const REPO = 'acme/app';
const R = `/repos/${REPO}`;
const PLAN = 'scope-run-demo-7f3a';
const CONFIG = { owners: ['KanopeeKa'], bot_login: 'pawpet-bot' };
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const file = (text) => ({ body: { type: 'file', encoding: 'base64', content: b64(text), sha: 'x' } });

const PLAN_MD = `# Demo\n\n## Goal\nDemo.\n\n## Phases\n\n### Phase 1 — Server\n\`\`\`json\n{ "allowed_paths": ["server/bin/**"], "forbidden_paths": [], "allowed_exceptions": ["tests"], "companions": [], "exit_checklist": ["ok"] }\n\`\`\`\n`;
const SNAPSHOT = buildSnapshotFromPlan({
  planId: PLAN,
  planMarkdown: PLAN_MD,
  controlIssue: 77,
  now: '2026-10-16T09:00:00Z',
  integrationSuffix: '7f3a',
});
const ISSUES_KEY = `GET ${R}/issues?labels=execute-plan,plan:${PLAN}&per_page=100&state=open`;

function setup(extra = {}) {
  const routes = {
    ...workflowRunRoute(REPO),
    [`GET ${R}/contents/.github/execute-plan.config.json?ref=main`]: file(JSON.stringify(CONFIG)),
    [ISSUES_KEY]: { body: [] },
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
      [`GET ${R}/compare/main...${H1}`]: {
        body: { merge_base_commit: { sha: mergeBase }, files: [{ filename: forbidden }] },
      },
      [`GET ${R}/compare/main...${H2}`]: {
        body: { merge_base_commit: { sha: mergeBase }, files: [{ filename: forbidden }] },
      },
      [`GET ${R}/compare/${mergeBase}...main`]: {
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
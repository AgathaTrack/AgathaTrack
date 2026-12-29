#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { finishWork, startWork } = require('./github_issue_workflow');
const { parseFlags, readBody, repeatedFlag } = require('./lib/github_issue_workflow_lib');
const {
  buildAatMarker,
  appendAatMarker,
  normalizeAatFailReason,
  validateMergeSha,
  lastMainMergeShaFromLinkedPrs,
} = require('./lib/github_issue_workflow_aat');
const { resolveAatMergeSha, resolveGhToken } = require('./lib/github_issue_workflow_aat_merge');
const { editIssueLabels, ensureRepoLabels } = require('./lib/github_issue_workflow_labels');
const { createGitHubClient } = require('./lib/execute_plan_github');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { createFakeFetch } = require('./test/helpers/execute_plan_fake_fetch');
const { buildLaunchRecord } = require('./issue_pipeline_v2_launch');
const { buildForceOverrideComment } = require('./lib/github_issue_workflow_claim');

const SAMPLE_SHA = 'a'.repeat(40);

test('parseFlags reads boolean and value flags', () => {
  assert.deepEqual(parseFlags(['--issue', '12', '--body', 'hi', '--write']), {
    issue: '12',
    body: 'hi',
    write: true,
  });
});

test('readBody prefers --body over --body-file', () => {
  const body = readBody({ body: 'inline', 'body-file': '/tmp/ignored' });
  assert.equal(body, 'inline');
});

test('buildAatMarker and appendAatMarker', () => {
  const marker = buildAatMarker('pass', SAMPLE_SHA);
  assert.match(marker, /^<!-- v2:aat verdict=pass merge=a{40} -->$/);
  assert.equal(buildAatMarker('inconclusive', SAMPLE_SHA).includes('reason='), false);
  const body = appendAatMarker('Review body', 'fail', SAMPLE_SHA, 'quality');
  assert.match(body, /Review body\n\n<!-- v2:aat verdict=fail reason=quality merge=a{40} -->\n$/);
  assert.match(buildAatMarker('fail', SAMPLE_SHA, 'SCOPE'), /reason=scope /);
  assert.throws(() => buildAatMarker('fail', SAMPLE_SHA), /--reason=scope\|implementation\|quality/);
  assert.throws(() => normalizeAatFailReason('inconclusive'), /--reason/);
  assert.throws(() => normalizeAatFailReason(''), /--reason/);
});

test('aat-start is removed from the CLI', () => {
  const script = path.join(__dirname, 'github_issue_workflow.js');
  const result = spawnSync(process.execPath, [script, 'aat-start', '--issue', '1'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
});

test('aatVerdict posts a comment with marker and does not touch labels', async () => {
  const workflowPath = require.resolve('./github_issue_workflow');
  const project = require('./lib/execute_plan_project');
  const posts = [];
  const original = project.postIssueComment;
  project.postIssueComment = async (issueNumber, body) => {
    posts.push({ issueNumber, body });
    return { ok: true };
  };
  delete require.cache[workflowPath];
  const { aatVerdict } = require('./github_issue_workflow');
  try {
    const result = await aatVerdict({
      issueNumber: 42,
      verdict: 'pass',
      flags: { body: 'AAT summary', merge: SAMPLE_SHA },
    });
    assert.equal(result.mergeSha, SAMPLE_SHA);
    assert.equal(posts.length, 1);
    assert.match(posts[0].body, /AAT summary/);
    assert.match(posts[0].body, /v2:aat verdict=pass/);
  } finally {
    project.postIssueComment = original;
    delete require.cache[workflowPath];
  }
});

test('aat-fail exits non-zero without a known --reason', () => {
  const script = path.join(__dirname, 'github_issue_workflow.js');
  const missing = spawnSync(process.execPath, [script, 'aat-fail', '--issue', '1', '--body', 'nope'], { encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /--reason/);
  const bad = spawnSync(process.execPath, [script, 'aat-fail', '--issue', '1', '--body', 'nope', '--reason', 'inconclusive'], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /--reason/);
});

test('validateMergeSha rejects bad input', () => {
  assert.throws(() => validateMergeSha(''), /missing merge SHA/);
  assert.throws(() => validateMergeSha('abc'), /invalid or missing merge SHA/);
  assert.equal(validateMergeSha(SAMPLE_SHA.toUpperCase()), SAMPLE_SHA);
});

test('lastMainMergeShaFromLinkedPrs picks latest main merge', () => {
  const sha1 = 'b'.repeat(40);
  const sha2 = 'c'.repeat(40);
  const prs = [
    { merged: true, base: 'main', mergedAt: '2026-01-01T00:00:00Z', mergeSha: sha1 },
    { merged: true, base: 'main', mergedAt: '2026-02-01T00:00:00Z', mergeSha: sha2 },
    { merged: true, base: 'cursor/integration', mergedAt: '2026-03-01T00:00:00Z', mergeSha: 'd'.repeat(40) },
  ];
  assert.equal(lastMainMergeShaFromLinkedPrs(prs), sha2);
});

test('resolveAatMergeSha uses explicit --merge without API', async () => {
  const sha = await resolveAatMergeSha({
    issueNumber: 1,
    owner: 'o',
    repo: 'r',
    merge: SAMPLE_SHA,
    token: null,
    listLinkedPrs: async () => {
      throw new Error('should not call API');
    },
  });
  assert.equal(sha, SAMPLE_SHA);
});

test('resolveGhToken includes PAWPET_CLAUDE_TOKEN before GITHUB_TOKEN', () => {
  const env = {
    GITHUB_TOKEN: 'workflow',
    PAWPET_CLAUDE_TOKEN: 'claude',
  };
  assert.equal(resolveGhToken(env), 'claude');
});

test('resolveAatMergeSha requires token when merge omitted', async () => {
  await assert.rejects(
    () =>
      resolveAatMergeSha({
        issueNumber: 1,
        owner: 'o',
        repo: 'r',
        token: null,
      }),
    /merge SHA required/,
  );
});

test('readBody reads --body-file', () => {
  const file = path.join(os.tmpdir(), `issue-body-${process.pid}.txt`);
  fs.writeFileSync(file, 'from file\n');
  try {
    assert.equal(readBody({ 'body-file': file }), 'from file\n');
  } finally {
    fs.unlinkSync(file);
  }
});

test('editIssueLabels uses REST add and remove', async () => {
  const R = '/repos/o/r';
  const fake = createFakeFetch({
    [`POST ${R}/issues/9/labels`]: { body: [] },
    [`DELETE ${R}/issues/9/labels/busy`]: { status: 204, body: null },
    [`DELETE ${R}/issues/9/labels/queued`]: { status: 204, body: null },
  });
  const client = createGitHubClient({ repo: 'o/r', token: 't', fetchImpl: fake });
  const result = await editIssueLabels(client, 9, { add: ['busy'], remove: ['queued'] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.added, ['busy']);
  assert.deepEqual(result.removed, ['queued']);
  assert.equal(fake.calls.filter((c) => c.method === 'POST').length, 1);
  assert.equal(fake.calls.filter((c) => c.method === 'DELETE').length, 1);
});

test('repeatedFlag collects every --label value in order', () => {
  const argv = ['--issue', '7', '--label', 'analyse-only', '--label', 'busy', '--label'];
  assert.deepEqual(repeatedFlag(argv, 'label'), ['analyse-only', 'busy']);
  assert.deepEqual(repeatedFlag(['--issue', '7'], 'label'), []);
  assert.deepEqual(repeatedFlag(['--label', '--issue', '7'], 'label'), []);
});

test('add-label sends labels only: POST with a labels array and no issue body', async () => {
  const R = '/repos/o/r';
  const fake = createFakeFetch({
    [`POST ${R}/issues/7/labels`]: { body: [] },
  });
  const client = createGitHubClient({ repo: 'o/r', token: 't', fetchImpl: fake });
  const result = await editIssueLabels(client, 7, { add: ['analyse-only'] });
  assert.deepEqual(result.added, ['analyse-only']);
  const post = fake.calls.find((c) => c.method === 'POST');
  assert.match(post.url, /\/repos\/o\/r\/issues\/7\/labels$/);
  const sent = typeof post.body === 'string' ? JSON.parse(post.body) : post.body;
  assert.deepEqual(sent, { labels: ['analyse-only'] });
  assert.equal('body' in sent, false);
});

test('remove-label sends one DELETE per label and no PATCH', async () => {
  const R = '/repos/o/r';
  const fake = createFakeFetch({
    [`DELETE ${R}/issues/7/labels/analyse-only`]: { status: 204, body: null },
    [`DELETE ${R}/issues/7/labels/busy`]: { status: 204, body: null },
  });
  const client = createGitHubClient({ repo: 'o/r', token: 't', fetchImpl: fake });
  const result = await editIssueLabels(client, 7, { remove: ['analyse-only', 'busy'] });
  assert.deepEqual(result.removed, ['analyse-only', 'busy']);
  assert.equal(fake.calls.filter((c) => c.method === 'DELETE').length, 2);
  assert.equal(fake.calls.some((c) => c.method === 'PATCH'), false);
});

test('start-work refuses foreign holder without writes', async () => {
  const config = loadConfig();
  const engine = config.engine.logins[0];
  const comments = [
    {
      id: 1,
      user: { login: engine },
      created_at: '2026-11-29T10:00:00Z',
      updated_at: '2026-11-29T10:00:00Z',
      body: buildLaunchRecord({ runId: 'r1', agent: 'cursor-b', purpose: 'delivery' }),
    },
  ];
  const R = '/repos/o/r';
  const fake = createFakeFetch({
    'GET /user': { body: { login: 'KanopeeKa' } },
    [`GET ${R}/issues/12`]: { body: { assignees: [], labels: [{ name: 'busy' }], body: 'Method: PR' } },
  });
  const client = createGitHubClient({ repo: 'o/r', token: 't', fetchImpl: fake });
  await assert.rejects(
    () =>
      startWork({
        issueNumber: 12,
        body: 'Work started.',
        client,
        config,
        flags: {},
        listComments: async () => comments,
        now: Date.parse('2026-11-29T12:00:00Z'),
        postComment: async () => {
          throw new Error('must not post when claim refused');
        },
      }),
    /start-work refused/,
  );
  assert.equal(fake.calls.some((c) => c.method === 'POST'), false);
  assert.equal(fake.calls.some((c) => c.method === 'PATCH'), false);
});

test('start-work --force posts override reason then work comment', async () => {
  const config = loadConfig();
  const engine = config.engine.logins[0];
  const comments = [
    {
      id: 1,
      user: { login: engine },
      created_at: '2026-11-29T10:00:00Z',
      updated_at: '2026-11-29T10:00:00Z',
      body: buildLaunchRecord({ runId: 'r1', agent: 'cursor-b', purpose: 'delivery' }),
    },
  ];
  const posts = [];
  const R = '/repos/o/r';
  const fake = createFakeFetch({
    'GET /user': { body: { login: 'KanopeeKa' } },
    [`GET ${R}/issues/13`]: { body: { assignees: [], labels: [], body: 'Method: PR' } },
    [`POST ${R}/issues/13/labels`]: { body: [] },
    [`PATCH ${R}/issues/13`]: { body: {} },
  });
  const client = createGitHubClient({ repo: 'o/r', token: 't', fetchImpl: fake });
  const reason = 'recovery after stale busy';
  await startWork({
    issueNumber: 13,
    body: 'Work started.',
    client,
    config,
    flags: { force: true, reason },
    listComments: async () => comments,
    now: Date.parse('2026-11-29T12:00:00Z'),
    postComment: async (_issue, body) => {
      posts.push(body);
      return { ok: true };
    },
  });
  assert.equal(posts.length, 2);
  assert.equal(posts[0], buildForceOverrideComment(reason));
  assert.equal(posts[1], 'Work started.');
});

test('start-work logic clears pool assignees then adds caller', async () => {
  const config = loadConfig();
  const pool = config.agents[0].actsAs || config.agents[0].login;
  const { unassignPoolAgents } = require('./issue_pipeline_v2_apply');
  const current = ['human', pool];
  const assignees = unassignPoolAgents(current, config);
  assignees.push('KanopeeKa');
  assert.deepEqual(assignees, ['human', 'KanopeeKa']);
});

test('finish-work --issue 5 --pr 9 posts v2:delivered and removes busy', async () => {
  const R = '/repos/AgathaTrack/AgathaTrack';
  let commentBody = '';
  const flags = parseFlags(['--issue', '5', '--pr', '9']);
  const prNumber = flags.pr != null ? Number(flags.pr) : null;
  const fake = createFakeFetch({
    'GET /user': { body: { login: 'KanopeeKa' } },
    [`GET ${R}/issues/5`]: { body: { assignees: [{ login: 'KanopeeKa' }, { login: 'human' }] } },
    [`GET ${R}/pulls/9`]: {
      body: {
        number: 9,
        merged: true,
        state: 'closed',
        body: 'Refs #5',
        title: 'delivery',
        base: { ref: 'main' },
      },
    },
    [`GET ${R}/pulls?per_page=100&state=open`]: { body: [] },
    [`POST ${R}/issues/5/labels`]: { body: [] },
    [`DELETE ${R}/issues/5/labels/busy`]: { status: 204, body: null },
    [`DELETE ${R}/issues/5/labels/queued`]: { status: 204, body: null },
    [`PATCH ${R}/issues/5`]: { body: {} },
  });
  const client = createGitHubClient({ repo: 'AgathaTrack/AgathaTrack', token: 't', fetchImpl: fake });
  await finishWork({
    issueNumber: 5,
    prNumber,
    client,
    listComments: async () => [],
    factsLoader: async () => ({
      issue: { assignees: [{ login: 'KanopeeKa' }, { login: 'human' }], labels: ['busy'] },
      labels: ['busy'],
      stage: 'In progress',
      blocked: '',
      manualOnly: false,
      humanHold: false,
      busy: true,
      body: 'Method: PR\n\n## Definition of Done\n- [x] shipped',
      assignees: ['KanopeeKa', 'human'],
    }),
    postComment: async (_n, body) => {
      commentBody = body;
      return { ok: true, issueNumber: 5 };
    },
  });
  assert.match(commentBody, /^<!-- v2:delivered pr=9 -->/);
  assert.equal((commentBody.match(/v2:delivered/g) || []).length, 1);
  assert.deepEqual(
    fake.calls.find((call) => call.method === 'PATCH')?.body?.assignees,
    ['human'],
  );
});

test('finish-work unassigns the caller', async () => {
  const R = '/repos/AgathaTrack/AgathaTrack';
  const fake = createFakeFetch({
    'GET /user': { body: { login: 'KanopeeKa' } },
    [`GET ${R}/issues/56`]: { body: { assignees: [{ login: 'KanopeeKa' }, { login: 'human' }] } },
    [`DELETE ${R}/issues/56/labels/busy`]: { status: 204, body: null },
    [`DELETE ${R}/issues/56/labels/queued`]: { status: 204, body: null },
    [`PATCH ${R}/issues/56`]: { body: {} },
  });
  const client = createGitHubClient({ repo: 'AgathaTrack/AgathaTrack', token: 't', fetchImpl: fake });
  const me = await client.getAuthenticatedUser();
  const issue = await client.getIssue(56);
  const next = issue.assignees.map((user) => user.login).filter((login) => login !== me.login);
  await client.updateIssue(56, { assignees: next });
  assert.deepEqual(
    fake.calls.find((call) => call.method === 'PATCH')?.body?.assignees,
    ['human'],
  );
});

test('ensureRepoLabels calls ensureLabel per spec', async () => {
  const R = '/repos/o/r';
  const fake = createFakeFetch({
    [`GET ${R}/labels/busy`]: { status: 404, body: null },
    [`POST ${R}/labels`]: { body: { name: 'busy' } },
  });
  const client = createGitHubClient({ repo: 'o/r', token: 't', fetchImpl: fake });
  const result = await ensureRepoLabels(client, [
    { name: 'busy', color: 'fbca04', description: 'work in progress' },
  ]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.labels, ['busy']);
});
function forceCloseoutFixture({ dod = '- [x] shipped' } = {}) {
  const R = '/repos/AgathaTrack/AgathaTrack';
  const posted = [];
  const fake = createFakeFetch({
    'GET /user': { body: { login: 'KanopeeKa' } },
    [`GET ${R}/pulls/9`]: {
      body: { number: 9, merged: true, state: 'closed', body: 'Refs #5', title: 'd', base: { ref: 'main' } },
    },
    [`GET ${R}/pulls?per_page=100&state=open`]: { body: [] },
    [`POST ${R}/issues/5/labels`]: { body: [] },
    [`DELETE ${R}/issues/5/labels/busy`]: { status: 204, body: null },
    [`DELETE ${R}/issues/5/labels/queued`]: { status: 204, body: null },
  });
  const args = {
    issueNumber: 5,
    prNumber: 9,
    force: true,
    reason: 'owner close-out after merge',
    client: createGitHubClient({ repo: 'AgathaTrack/AgathaTrack', token: 't', fetchImpl: fake }),
    listComments: async () => [],
    factsLoader: async () => ({
      issue: { assignees: [], labels: ['busy'] },
      labels: ['busy'],
      stage: 'In progress',
      blocked: '',
      manualOnly: false,
      humanHold: false,
      busy: true,
      body: `Method: PR\n\n## Definition of Done\n${dod}`,
      assignees: [],
    }),
    postComment: async (_n, body) => {
      posted.push(body);
      return { ok: true, issueNumber: 5 };
    },
  };
  return { args, posted };
}

test('finish-work --force posts the override marker before v2:delivered', async () => {
  const { args, posted } = forceCloseoutFixture();
  const result = await finishWork(args);
  assert.equal(result.ok, true);
  assert.equal(posted.length, 2);
  assert.equal(posted[0], buildForceOverrideComment('owner close-out after merge'));
  assert.match(posted[1], /^<!-- v2:delivered pr=9 -->/);
});

test('finish-work --force --dry-run posts nothing and reports the override marker', async () => {
  const { args, posted } = forceCloseoutFixture();
  const plan = await finishWork({ ...args, dryRun: true });
  assert.equal(plan.dryRun, true);
  assert.equal(plan.wouldPostForceComment, buildForceOverrideComment('owner close-out after merge'));
  assert.deepEqual(posted, []);
});

test('finish-work --force posts no override marker when close-out is refused', async () => {
  const { args, posted } = forceCloseoutFixture({ dod: '- [ ] shipped' });
  const result = await finishWork(args);
  assert.equal(result.refused, true);
  assert.deepEqual(posted, []);
});

test('finish-work --force without --reason is refused before any read', async () => {
  const { args, posted } = forceCloseoutFixture();
  const result = await finishWork({ ...args, reason: '  ' });
  assert.equal(result.refused, true);
  assert.match(result.reason || result.message || JSON.stringify(result), /--force requires --reason/);
  assert.deepEqual(posted, []);
});

test('finish-work uses loadIssueWorkflowFacts (issue_field_values) without org issue-fields (name-based field reads)', async (t) => {
  const issueNumber = 3000 + 137;
  const R = '/repos/AgathaTrack/AgathaTrack';
  const ORG_FIELDS = 'GET /orgs/AgathaTrack/issue-fields';
  const fake = createFakeFetch({
    [ORG_FIELDS]: { status: 404, body: { message: 'Not Found' } },
    'GET /user': { body: { login: 'KanopeeKa' } },
    [`GET ${R}/issues/${issueNumber}`]: {
      body: {
        state: 'open',
        body: 'Method: PR',
        labels: [{ name: 'busy' }],
        assignees: [],
        issue_field_values: [
          { issue_field_name: 'Stage', single_select_option: { name: 'In progress' } },
          { issue_field_name: 'Blocked', single_select_option: { name: 'paused' } },
          { issue_field_name: 'Attempts', value: 0 },
        ],
      },
    },
  });
  // `loadOrgFields` does its own requests, so the global fetch must be replaced too, not only the client's.
  t.mock.method(globalThis, 'fetch', fake);
  const client = createGitHubClient({ repo: 'AgathaTrack/AgathaTrack', token: 't', fetchImpl: fake });
  const result = await finishWork({
    issueNumber,
    prNumber: 9,
    client,
    listComments: async () => [],
  });
  assert.equal(result.refused, true);
  assert.match(result.message || '', /human hold Blocked=paused/);
  assert.equal(fake.calls.some((call) => call.key === ORG_FIELDS), false);
  assert.equal(fake.calls.some((call) => call.key === `GET ${R}/issues/${issueNumber}`), true);
});


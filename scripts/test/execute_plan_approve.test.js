'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSnapshotFromPlan } = require('../lib/execute_plan_snapshot_v2');
const { formatStatusComment } = require('../lib/execute_plan_status');
const { handleControlComment } = require('../lib/execute_plan_approve');
const { formatAck, formatIgnoredNote, formatStoppedNote } = require('../lib/execute_plan_ack');

const PLAN_ID = 'proof-build-label-7f3a';
const PLAN_MD = `# Proof

## Goal
x

## Phases

### Phase 1 — First
\`\`\`json
{ "allowed_paths": ["a/**"], "exit_checklist": ["ok"] }
\`\`\`

## Proof on UAT
y
`;
const SNAP = buildSnapshotFromPlan({ planId: PLAN_ID, planMarkdown: PLAN_MD, controlIssue: 9, now: '2026-10-16T09:00:30Z' });
const CONFIG = { owners: ['KanopeeKa'], bot_login: 'pawpet-bot', uat: {} };
const SHA = 'a'.repeat(40);
const NOW = '2026-10-16T10:00:00Z';
const PLAN_FILES = [SNAP.plan_file, `.agents/plans/${PLAN_ID}.snapshot.json`];
const APPROVE = `approve-autonomous ${PLAN_ID} ${SNAP.approval_hash} until ${SNAP.approved_until}`;
const RESUME = `resume-autonomous ${PLAN_ID} ${SNAP.approval_hash} until 2026-10-20T10:00:00Z`;
const REVOKE = `revoke-autonomous ${PLAN_ID}`;

const issueBody = `Plan: x\n\nInit branch: cursor/${PLAN_ID}-init @ ${SHA}\n`;
const mkIssue = (labels = ['execute-plan'], body = issueBody) => ({ number: 9, body, labels: labels.map((name) => ({ name })) });
const mkComment = (body, over = {}) => ({
  id: 4242, body, user: { login: 'KanopeeKa' }, author_association: 'OWNER',
  created_at: '2026-10-16T09:59:00Z', updated_at: '2026-10-16T09:59:00Z', ...over,
});
const event = (comment, over = {}) => ({ action: 'created', issue: mkIssue(), comment, ...over });

function setup({ files = PLAN_FILES, compareFiles = null, integration = null, issueComments = [], snapshotAtSha = SNAP } = {}) {
  const writes = [];
  const dispatches = [];
  const rec = (kind) => async (...args) => { writes.push([kind, ...args]); return {}; };
  const comparePayload = compareFiles || files.map((filename) => ({ filename }));
  const read = {
    getFileAtRef: async (path, ref) => {
      if (path.endsWith('execute-plan.config.json')) return { content: JSON.stringify(CONFIG), sha: 's' };
      if (ref !== SHA) return null;
      return { content: path.endsWith('.json') ? JSON.stringify(snapshotAtSha) : PLAN_MD, sha: 's' };
    },
    compare: async () => ({ files: comparePayload }),
    getBranch: async () => integration,
    getWorkflow: async () => ({ state: 'active' }),
    dispatchWorkflow: async (file, ref, inputs) => { dispatches.push([file, ref, inputs]); },
    createComment: rec('readComment'),
    listIssueComments: async () => issueComments,
  };
  const bot = {
    createRef: rec('createRef'),
    createComment: rec('createComment'),
    addLabels: rec('addLabels'),
    removeLabel: rec('removeLabel'),
    updateIssue: rec('updateIssue'),
    listIssueComments: async () => issueComments,
  };
  const passes = [];
  const deps = {
    loadPlanContext: async (_c, args) => {
      passes.push(['load', args.planId]);
      return {
        planId: PLAN_ID,
        issueNumber: 9,
        snapshot: SNAP,
        config: CONFIG,
        status: { lease: null, stop: null, init_sha: SHA },
        statusComment: { id: 1 },
        comments: [],
        acceptedAuthorizations: new Set(),
      };
    },
  };
  return { clients: { bot, read, deps }, writes, passes, dispatches };
}
const run = (s, ev, killSwitch = 'on', runId = 900) =>
  handleControlComment(s.clients, ev, { now: NOW, killSwitch, runId: killSwitch === 'dry-run' ? null : runId });
const kinds = (s) => s.writes.map((w) => w[0]);
const DISPATCH = [['execute-plan-driver.yml', 'main', { plan_id: PLAN_ID }]];

test('valid approve → branch, status comment, labels, approval line, then the driver is dispatched', async () => {
  const s = setup();
  const res = await run(s, event(mkComment(APPROVE)));
  assert.deepEqual(res, { handled: true, detail: 'driver pass dispatched' });
  assert.deepEqual(s.writes.find((w) => w[0] === 'createRef'), ['createRef', `refs/heads/${SNAP.integration_branch}`, SHA]);
  const [, , statusBody] = s.writes.find((w) => w[0] === 'createComment');
  assert.match(statusBody, new RegExp(`^<!-- execute-plan-status:${PLAN_ID} -->`));
  assert.match(statusBody, new RegExp(`"init_sha": "${SHA}"`));
  assert.match(statusBody, /"state": "phase:pending"/);
  assert.deepEqual(s.writes.find((w) => w[0] === 'addLabels'), ['addLabels', 9, ['autonomous-approved', `plan:${PLAN_ID}`]]);
  const [, , patch] = s.writes.find((w) => w[0] === 'updateIssue');
  assert.match(patch.body, /Approval: valid \(comment 4242\)$/);
  assert.deepEqual(s.passes, [], 'no inline driver pass');
  assert.deepEqual(s.dispatches, DISPATCH);
  assert.ok(kinds(s).indexOf('createRef') < kinds(s).indexOf('addLabels'));
});

test('approve is idempotent: branch already at the init sha, status comment present, line present', async () => {
  const status = formatStatusComment({ plan_id: PLAN_ID, init_sha: SHA }, '');
  const s = setup({ integration: { commit: { sha: SHA } }, issueComments: [{ body: status, user: { login: 'pawpet-bot' } }] });
  const ev = event(mkComment(APPROVE), { issue: mkIssue(['execute-plan'], `${issueBody}\nApproval: valid (comment 4242)`) });
  const res = await run(s, ev);
  assert.equal(res.handled, true);
  assert.deepEqual(kinds(s), ['readComment', 'addLabels']);
});

test('a status-looking comment from someone else does not count as the status comment', async () => {
  const status = formatStatusComment({ plan_id: PLAN_ID, init_sha: SHA }, '');
  const s = setup({ issueComments: [{ body: status, user: { login: 'mallory' } }] });
  await run(s, event(mkComment(APPROVE)));
  assert.ok(kinds(s).includes('createComment'));
});

test('approve: integration branch at another sha → rejected', async () => {
  const s = setup({ integration: { commit: { sha: 'b'.repeat(40) } } });
  const res = await run(s, event(mkComment(APPROVE)));
  assert.equal(res.handled, true);
  assert.deepEqual(kinds(s), ['createComment']);
  assert.match(s.writes[0][2], /^approve-autonomous rejected: integration branch .* already exists/);
});

test('not owner → ignored, no comment', async () => {
  for (const over of [{ user: { login: 'mallory' } }, { author_association: 'CONTRIBUTOR' }]) {
    const s = setup();
    const res = await run(s, event(mkComment(APPROVE, over)));
    assert.equal(res.handled, false);
    assert.deepEqual(s.writes, []);
  }
});

test('pawpet-bot without source_issue → ignored', async () => {
  const s = setup();
  const res = await run(s, event(mkComment(APPROVE, { user: { login: 'pawpet-bot' } })));
  assert.equal(res.handled, false);
  assert.deepEqual(s.writes, []);
});

test('pawpet-bot pipeline approve rejected until launch record and bot path restored', async () => {
  const pipelineSnap = buildSnapshotFromPlan({
    planId: PLAN_ID,
    planMarkdown: PLAN_MD,
    controlIssue: 9,
    now: '2026-10-16T09:00:30Z',
    sourceIssue: 100,
  });
  const productBody = 'product issue';
  const { bodySha } = require('../issue_pipeline_v2_hash');
  const shaProduct = bodySha(productBody);
  const stateComment = {
    user: { login: 'pawpet-bot' },
    body: `<!-- pipeline-state -->\n<!-- agent-state: ${JSON.stringify({
      body_sha: shaProduct,
      verdicts: { 'pawpet-claude': 'green', 'pawpet-bot': 'green' },
      converged_at: '2026-11-15T00:00:00.000Z',
      execute_plan_launch: { plan_id: PLAN_ID },
    })} -->`,
    created_at: '2026-11-15T01:00:00Z',
  };
  const readExtras = {
    blobShaMapForRef: async () => new Map([['a/file', 'sha']]),
    getCommit: async () => ({ author: { login: 'pawpet-bot' } }),
    getIssue: async () => ({ body: productBody }),
    listIssues: async () => [],
  };
  const pipelineApprove = `approve-autonomous ${PLAN_ID} ${pipelineSnap.approval_hash} until ${pipelineSnap.approved_until}`;
  const s = setup({ snapshotAtSha: pipelineSnap, issueComments: [stateComment] });
  Object.assign(s.clients.read, readExtras);
  const res = await run(s, event(mkComment(pipelineApprove, { user: { login: 'pawpet-bot' }, author_association: 'NONE' })));
  assert.equal(res.handled, true);
  assert.match(res.detail, /rejected: pipeline bot-provenance-suspended/);
});

test('pawpet-bot pipeline approve policy fail → needs-owner on product + autonomous-revoked', async () => {
  const pipelineSnap = buildSnapshotFromPlan({
    planId: PLAN_ID,
    planMarkdown: PLAN_MD,
    controlIssue: 9,
    now: '2026-10-16T09:00:30Z',
    sourceIssue: 100,
  });
  const s = setup({ snapshotAtSha: pipelineSnap });
  Object.assign(s.clients.read, {
    blobShaMapForRef: async () => new Map([['a/file', 'sha']]),
    getCommit: async () => ({ author: { login: 'pawpet-bot' } }),
    getIssue: async () => ({ body: 'product' }),
    listIssueComments: async () => [],
  });
  const pipelineApprove = `approve-autonomous ${PLAN_ID} ${pipelineSnap.approval_hash} until ${pipelineSnap.approved_until}`;
  const res = await run(s, event(mkComment(pipelineApprove, { user: { login: 'pawpet-bot' }, author_association: 'NONE' })));
  assert.equal(res.handled, true);
  assert.match(res.detail, /rejected: pipeline/);
  assert.deepEqual(s.writes.find((w) => w[0] === 'addLabels' && w[1] === 100), ['addLabels', 100, ['needs-owner']]);
  assert.ok(s.writes.some((w) => w[0] === 'addLabels' && w[2]?.includes('autonomous-revoked')));
});

test('invalid hash → exactly one rejected comment with expected hash', async () => {
  const s = setup();
  const bad = APPROVE.replace(/sha256:[0-9a-f]{4}/, 'sha256:0000');
  const res = await run(s, event(mkComment(bad)));
  assert.equal(res.handled, true);
  assert.equal(s.writes.length, 1);
  assert.match(s.writes[0][2], /^approve-autonomous rejected: hash mismatch: expected sha256:/);
  assert.match(s.writes[0][2], new RegExp(`status init_sha ${SHA}`));
  assert.deepEqual(s.dispatches, []);
});

test('resume with wrong hash → rejected comment on control issue', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  const bad = RESUME.replace(/sha256:[0-9a-f]{4}/, 'sha256:0000');
  const res = await run(s, event(mkComment(bad), { issue: approved }));
  assert.equal(res.handled, true);
  assert.match(s.writes[0][2], /^resume-autonomous rejected: hash mismatch: expected/);
  assert.deepEqual(s.dispatches, []);
});

test('approve with a wrong until is rejected', async () => {
  const wrongUntil = APPROVE.replace(/until .*$/, 'until 2030-01-01T00:00:00Z');
  const s = setup();
  await run(s, event(mkComment(wrongUntil)));
  assert.equal(s.writes[0][2], 'approve-autonomous rejected: until');
});

test('init branch with extra files → rejected', async () => {
  const s = setup({ files: [...PLAN_FILES, 'server/evil.js'] });
  await run(s, event(mkComment(APPROVE)));
  assert.deepEqual(kinds(s), ['createComment']);
  assert.match(s.writes[0][2], /exactly the two plan files \(found: .*server\/evil\.js\)/);
  assert.match(s.writes[0][2], /separate PR against `main`/);
  assert.match(s.writes[0][2], /server\/evil\.js/);
});

test('init branch rename source counts as extra → rejected', async () => {
  const s = setup({
    compareFiles: [{ filename: PLAN_FILES[0], previous_filename: 'server/evil.js' }, { filename: PLAN_FILES[1] }],
  });
  await run(s, event(mkComment(APPROVE)));
  assert.match(s.writes[0][2], /server\/evil\.js/);
  assert.match(s.writes[0][2], /separate PR against `main`/);
});

test('init branch with only one plan file → rejected', async () => {
  const s = setup({ files: [PLAN_FILES[0]] });
  await run(s, event(mkComment(APPROVE)));
  assert.match(s.writes[0][2], /exactly the two plan files/);
  assert.match(s.writes[0][2], /missing file/);
});

test('missing Init branch line or a snapshot that is not at the sha → rejected', async () => {
  const s = setup();
  await run(s, event(mkComment(APPROVE), { issue: mkIssue(['execute-plan'], 'no line') }));
  assert.match(s.writes[0][2], /no "Init branch/);
  const other = setup();
  const body = `Init branch: cursor/${PLAN_ID}-init @ ${'c'.repeat(40)}`;
  await run(other, event(mkComment(APPROVE), { issue: mkIssue(['execute-plan'], body) }));
  assert.match(other.writes[0][2], /not found at/);
});

test('comments on PRs and on issues without the execute-plan label are ignored', async () => {
  const s = setup();
  assert.equal((await run(s, event(mkComment(APPROVE), { issue: { ...mkIssue(), pull_request: {} } }))).handled, false);
  assert.equal((await run(s, event(mkComment(APPROVE), { issue: mkIssue(['bug']) }))).handled, false);
  assert.equal((await run(s, event(mkComment('hello')))).handled, false);
  assert.deepEqual(s.writes, []);
});

test('resume (valid) → clears needs-owner and dispatches driver', async () => {
  const s = setup();
  const res = await run(s, event(mkComment(RESUME), {
    issue: mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`, 'needs-owner']),
  }));
  assert.equal(res.handled, true);
  assert.ok(s.writes.some((w) => w[0] === 'readComment'));
  assert.deepEqual(s.writes.filter((w) => w[0] === 'removeLabel'), [['removeLabel', 9, 'needs-owner']]);
  assert.deepEqual(s.passes, [['load', PLAN_ID]]);
  assert.deepEqual(s.dispatches, DISPATCH);
});

test('resume (valid) → clears needs-owner and autonomous-revoked', async () => {
  const s = setup();
  const res = await run(s, event(mkComment(RESUME), {
    issue: mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`, 'needs-owner', 'autonomous-revoked']),
  }));
  assert.equal(res.handled, true);
  assert.deepEqual(s.writes.filter((w) => w[0] === 'removeLabel'), [
    ['removeLabel', 9, 'needs-owner'],
    ['removeLabel', 9, 'autonomous-revoked'],
  ]);
});

test('resume: invalid or on an unapproved issue → no pass', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  const tooLong = RESUME.replace(/until .*$/, 'until 2027-01-01T00:00:00Z');
  const res = await run(s, event(mkComment(tooLong), { issue: approved }));
  assert.match(res.detail, /rejected: window/);
  const s2 = setup();
  const unapproved = await run(s2, event(mkComment(RESUME)));
  assert.equal(unapproved.detail, 'issue not approved');
  assert.deepEqual(s2.writes, []);
  assert.deepEqual(s2.passes, []);
  assert.deepEqual(s2.dispatches, []);
});

test('revoke (valid) → label autonomous-revoked then the driver is dispatched; not owner → nothing', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  const res = await run(s, event(mkComment(REVOKE), { issue: approved }));
  assert.equal(res.handled, true);
  assert.deepEqual(s.writes, [['addLabels', 9, ['autonomous-revoked']]]);
  assert.deepEqual(s.dispatches, DISPATCH);
  const other = setup();
  await run(other, event(mkComment(REVOKE, { user: { login: 'mallory' } }), { issue: approved }));
  assert.deepEqual([other.writes, other.dispatches], [[], []]);
});

test('edited / deleted approve or resume → driver dispatched; revoke edits and unapproved issues → none', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  for (const action of ['edited', 'deleted']) {
    for (const body of [APPROVE, RESUME]) {
      const s = setup();
      const res = await run(s, event(mkComment(body), { action, issue: approved }));
      assert.equal(res.handled, true);
      assert.deepEqual(s.dispatches, DISPATCH);
      assert.deepEqual(s.writes, []);
    }
  }
  const revoke = setup();
  assert.equal((await run(revoke, event(mkComment(REVOKE), { action: 'edited', issue: approved }))).handled, false);
  const unapproved = setup();
  assert.equal((await run(unapproved, event(mkComment(APPROVE), { action: 'edited' }))).handled, false);
  assert.deepEqual(unapproved.dispatches.concat(revoke.dispatches), []);
});

test('kill switch off → no-op; dry-run → validates, no writes', async () => {
  const off = setup();
  const res = await run(off, event(mkComment(APPROVE)), 'off');
  assert.deepEqual([res.handled, off.writes, off.dispatches], [false, [], []]);
  const unset = setup();
  assert.equal((await handleControlComment(unset.clients, event(mkComment(APPROVE)), { now: NOW })).handled, false);
  assert.deepEqual(unset.writes, []);

  const dry = setup();
  const dryRes = await run(dry, event(mkComment(APPROVE)), 'dry-run');
  assert.equal(dryRes.handled, false);
  assert.deepEqual(dry.writes, []);
  assert.deepEqual(dry.dispatches, [], 'approve in dry-run stops after validation');

  const dryBad = setup();
  await run(dryBad, event(mkComment(APPROVE.replace(/sha256:[0-9a-f]{4}/, 'sha256:0000'))), 'dry-run');
  assert.deepEqual(dryBad.writes, [], 'dry-run does not even post the rejection');

  const dryRevoke = setup();
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const dryRevokeRes = await run(dryRevoke, event(mkComment(REVOKE), { issue: approved }), 'dry-run');
  assert.deepEqual([dryRevoke.writes, dryRevoke.dispatches], [[], []]);
  assert.match(dryRevokeRes.detail, /^dry-run: would dispatch execute-plan-driver\.yml/);
});

test('WP12: resume with runId posts acknowledgement when no worker lease', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 501 });
  assert.equal(res.handled, true);
  const ack = s.writes.find((w) => w[0] === 'readComment');
  assert.equal(ack[2], formatAck(4242, 501));
  assert.deepEqual(s.dispatches, DISPATCH);
});

test('WP12: running worker on stopped plan → ignore note, no needs-owner', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`, 'needs-owner']);
  const s = setup();
  s.clients.cursorApiKey = 'key';
  s.clients.deps.getAgentRunStatus = async () => 'RUNNING';
  s.clients.deps.loadPlanContext = async () => ({
    planId: PLAN_ID,
    snapshot: SNAP,
    config: CONFIG,
    status: {
      lease: { agent_id: 'bc-9', run_id: 'run-9' },
      stop: { at: '2026-10-16T09:00:00Z', reason: 'ci-budget' },
    },
    comments: [
      mkComment(APPROVE, { id: 100, created_at: '2026-10-16T09:00:00Z', updated_at: '2026-10-16T09:00:00Z' }),
    ],
    acceptedAuthorizations: new Set([100]),
  });
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 502 });
  assert.match(res.detail, /ignored \(worker running, plan stopped\)/);
  assert.equal(s.writes.find((w) => w[0] === 'addLabels'), undefined);
  assert.equal(s.writes.find((w) => w[0] === 'readComment')[2], formatIgnoredNote('resume', 4242, 'bc-9', NOW));
});

test('WP12: running worker on active plan → needs-owner and stopped note', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  s.clients.cursorApiKey = 'key';
  s.clients.deps.getAgentRunStatus = async () => 'UNKNOWN';
  s.clients.deps.loadPlanContext = async () => ({
    planId: PLAN_ID,
    snapshot: SNAP,
    config: CONFIG,
    status: {
      lease: { agent_id: 'bc-2', run_id: 'run-2', last_tick_at: NOW, launched_at: NOW },
      stop: null,
    },
    comments: [
      mkComment(APPROVE, { id: 100, created_at: '2026-10-16T09:00:00Z', updated_at: '2026-10-16T09:00:00Z' }),
    ],
    acceptedAuthorizations: new Set([100]),
  });
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 503 });
  assert.match(res.detail, /rejected \(worker running\)/);
  assert.deepEqual(s.writes.find((w) => w[0] === 'addLabels'), ['addLabels', 9, ['needs-owner']]);
  assert.equal(s.writes.find((w) => w[0] === 'readComment')[2], formatStoppedNote('resume', 4242, 'bc-2'));
  assert.deepEqual(s.dispatches, DISPATCH);
});

test('WP12: resume clears needs-owner and autonomous-revoked on accept', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`, 'needs-owner', 'autonomous-revoked']);
  const s = setup();
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 504 });
  assert.equal(res.handled, true);
  assert.deepEqual(
    s.writes.filter((w) => w[0] === 'removeLabel'),
    [['removeLabel', 9, 'needs-owner'], ['removeLabel', 9, 'autonomous-revoked']],
  );
});

test('WP12: RUNNING worker blocks even with stale last_tick_at', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  s.clients.cursorApiKey = 'key';
  s.clients.deps.getAgentRunStatus = async () => 'RUNNING';
  s.clients.deps.loadPlanContext = async () => ({
    planId: PLAN_ID,
    snapshot: SNAP,
    config: CONFIG,
    status: {
      lease: { agent_id: 'bc-2', run_id: 'run-2', last_tick_at: '2026-10-16T08:00:00Z', launched_at: '2026-10-16T08:00:00Z' },
      stop: null,
    },
    comments: [mkComment(APPROVE, { id: 100, created_at: '2026-10-16T09:00:00Z', updated_at: '2026-10-16T09:00:00Z' })],
    acceptedAuthorizations: new Set([100]),
  });
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 505 });
  assert.match(res.detail, /rejected \(worker running\)/);
});

test('WP12: UNKNOWN after lease TTL allows ack', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  s.clients.cursorApiKey = 'key';
  s.clients.deps.getAgentRunStatus = async () => 'UNKNOWN';
  s.clients.deps.loadPlanContext = async () => ({
    planId: PLAN_ID,
    snapshot: SNAP,
    config: CONFIG,
    status: {
      lease: { agent_id: 'bc-2', run_id: 'run-2', last_tick_at: '2026-10-16T08:00:00Z', launched_at: '2026-10-16T08:00:00Z' },
      stop: null,
    },
    comments: [mkComment(APPROVE, { id: 100, created_at: '2026-10-16T09:00:00Z', updated_at: '2026-10-16T09:00:00Z' })],
    acceptedAuthorizations: new Set([100]),
  });
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 506 });
  assert.equal(res.handled, true);
  assert.equal(s.writes.find((w) => w[0] === 'readComment')[2], formatAck(4242, 506));
});

test('WP12: missing CURSOR_API_KEY with lease posts key-unavailable note, no needs-owner', async () => {
  const approved = mkIssue(['execute-plan', 'autonomous-approved', `plan:${PLAN_ID}`]);
  const s = setup();
  delete s.clients.cursorApiKey;
  s.clients.deps.loadPlanContext = async () => ({
    planId: PLAN_ID,
    snapshot: SNAP,
    config: CONFIG,
    status: { lease: { agent_id: 'bc-2', run_id: 'run-2' }, stop: null },
    comments: [mkComment(APPROVE, { id: 100, created_at: '2026-10-16T09:00:00Z', updated_at: '2026-10-16T09:00:00Z' })],
    acceptedAuthorizations: new Set([100]),
  });
  const { formatKeyUnavailableNote } = require('../lib/execute_plan_ack');
  const res = await handleControlComment(s.clients, event(mkComment(RESUME), { issue: approved }), { now: NOW, killSwitch: 'on', runId: 507 });
  assert.match(res.detail, /no CURSOR_API_KEY/);
  assert.equal(s.writes.find((w) => w[0] === 'addLabels'), undefined);
  assert.equal(s.writes.find((w) => w[0] === 'readComment')[2], formatKeyUnavailableNote('resume', 4242));
});

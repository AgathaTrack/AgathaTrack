'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readOwnershipView, resolveIssueOwnership } = require('./lib/cursor_archive_ownership');
const { buildLaunchRecord, buildLaunchPending } = require('./issue_pipeline_v2_launch');
const { buildResume } = require('./issue_pipeline_v2_release');
const { buildShipLeaseMarker } = require('./issue_pipeline_v2_ship_lease');

const NOW = Date.parse('2026-12-09T12:00:00Z');
const DAY = 24 * 3600 * 1000;
const ENGINE = ['pawpet-bot'];
const at = (h) => new Date(NOW - h * 3600 * 1000).toISOString();
const c = (id, body, hoursAgo = 1, login = 'pawpet-bot') => ({ id, body, user: { login }, created_at: at(hoursAgo), updated_at: at(hoursAgo) });
const resolve = (comments, labels = [], extra = {}) =>
  resolveIssueOwnership({ issue: { number: 1, labels }, comments, now: NOW, idleMs: DAY, engineLogins: ENGINE, ...extra });

test('active ownership without busy: engine launch with cursor_agent is protected', () => {
  const r = resolve([c(1, buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', cursorAgentId: 'bc-1' }))]);
  assert.deepEqual([...r.protectedIds], ['bc-1']);
  assert.deepEqual(r.unresolved, []);
});

test('busy keeps the current owner protected even when the marker is older than the idle threshold', () => {
  const body = buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', cursorAgentId: 'bc-1' });
  assert.deepEqual([...resolve([c(1, body, 72)], ['busy']).protectedIds], ['bc-1']);
  assert.deepEqual([...resolve([c(1, body, 72)]).protectedIds], []);
});

test('resume records carry cursor_agent and protect it', () => {
  const r = resolve([c(1, buildResume({ agent: 'cursor-a', ok: true, runId: 'run-2', cursorAgentId: 'bc-2' }))]);
  assert.deepEqual([...r.protectedIds], ['bc-2']);
});

test('old engine record without cursor_agent is unresolved unless a matching legacy marker links it', () => {
  const old = c(1, buildLaunchRecord({ runId: 'run-9', agent: 'cursor-a' }));
  assert.deepEqual(resolve([old], ['busy']).unresolved, ['engine-record-without-cursor-agent']);
  const legacy = c(2, '<!-- cursor-agent-run: {"agentId":"bc-legacy","runId":"run-9","status":"running"} -->', 2);
  const r = resolve([old, legacy], ['busy']);
  assert.deepEqual([...r.protectedIds], ['bc-legacy']);
  assert.deepEqual(r.unresolved, []);
});

test('standalone current legacy marker protects its own agent; without agent id it is unresolved', () => {
  const m = (j) => c(1, `<!-- cursor-agent-run: ${j} -->`);
  assert.deepEqual([...resolve([m('{"agentId":"bc-l","runId":"r","status":"running"}')]).protectedIds], ['bc-l']);
  assert.deepEqual(resolve([m('{"runId":"r","status":"running"}')]).unresolved, ['legacy-run-without-agent-id']);
  assert.deepEqual([...resolve([m('{"agentId":"bc-l","runId":"r","status":"completed"}')]).protectedIds], []);
});

test('known non-Cursor and stub records resolve; pending Cursor launch is unresolved; non-Cursor cannot clear a Cursor claim', () => {
  const claude = c(1, buildLaunchRecord({ runId: 'claude:123', agent: 'claude-a' }));
  const r = resolve([claude], ['busy']);
  assert.deepEqual(r.unresolved, []);
  assert.equal(r.nonCursor.length, 1);
  assert.deepEqual(resolve([c(1, buildLaunchPending({ agent: 'claude-a' }))], ['busy'], { claudeAgentLogins: new Set(['claude-a']) }).unresolved, []);
  assert.deepEqual(resolve([c(1, buildLaunchPending({ agent: 'cursor-a' }))], ['busy']).unresolved, ['pending-launch']);
  const stub = c(2, '<!-- cursor-agent-run: {"agentId":"pipeline-stub","runId":"pipeline-stub","stub":true,"status":"running"} -->');
  assert.deepEqual(resolve([c(1, buildLaunchRecord({ runId: 'pipeline-stub', agent: 'cursor-a' })), stub], ['busy']).unresolved, []);
  // A live Cursor legacy claim stays protected beside a Claude engine record.
  const both = resolve([claude, c(3, '<!-- cursor-agent-run: {"agentId":"bc-live","runId":"other","status":"running"} -->')], ['busy']);
  assert.deepEqual([...both.protectedIds], ['bc-live']);
});

test('ship lease: explicit cursor_agent protects, runner=claude is non-Cursor, untyped is unresolved, released carries nothing', () => {
  const lease = (fields) => c(1, buildShipLeaseMarker({ lease: 'L1', at: at(1), ...fields }));
  assert.deepEqual([...resolve([lease({ cursor_agent: 'bc-ship' })]).protectedIds], ['bc-ship']);
  assert.equal(resolve([lease({ runner: 'claude' })]).nonCursor.length, 1);
  assert.deepEqual(resolve([lease({})]).unresolved, ['ship-lease-without-provider-id']);
  const released = resolve([lease({ cursor_agent: 'bc-ship', next: 'released' })]);
  assert.deepEqual([...released.protectedIds], []);
  assert.deepEqual(released.unresolved, []);
});

test('busy without any resolvable owner is unresolved', () => {
  assert.deepEqual(resolve([], ['busy']).unresolved, ['busy-without-owner']);
});

function ghFixture({ issues, comments, failOn }) {
  const calls = [];
  const getJson = async (path) => {
    calls.push(path);
    if (failOn && failOn.test(path)) throw new Error('GitHub GET failed (502)');
    const u = new URL(`https://x${path}`);
    const page = Number(u.searchParams.get('page'));
    const per = Number(u.searchParams.get('per_page'));
    const cm = u.pathname.match(/issues\/(\d+)\/comments$/);
    const rows = cm ? comments[cm[1]] || [] : issues;
    return rows.slice((page - 1) * per, page * per);
  };
  return { getJson, calls };
}

test('readOwnershipView follows a second issue page and a second comment page, drops PR rows', async () => {
  const issues = Array.from({ length: 101 }, (_, i) => ({ number: i + 1, labels: [] }));
  issues.push({ number: 999, labels: [], pull_request: {} });
  const filler = Array.from({ length: 100 }, (_, i) => c(i + 1, 'noise', 50));
  const owner = c(500, buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', cursorAgentId: 'bc-page2' }));
  const { getJson, calls } = ghFixture({ issues, comments: { 101: [...filler, owner] } });
  const view = await readOwnershipView({ getJson, owner: 'o', repo: 'r', now: NOW, idleMs: DAY, engineLogins: ENGINE });
  assert.equal(view.complete, true);
  assert.equal(view.issuesScanned, 101);
  assert.deepEqual(view.protectedIds.get('bc-page2'), [101]);
  assert.ok(calls.some((p) => p.includes('/issues?state=open') && p.includes('page=2')));
  assert.ok(calls.some((p) => p.includes('/issues/101/comments') && p.includes('page=2')));
  assert.ok(!calls.some((p) => p.includes('/issues/999/')));
});

test('a failed, malformed or truncated read is incomplete', async () => {
  const issues = [{ number: 1, labels: [] }];
  const failing = ghFixture({ issues, comments: {}, failOn: /comments/ });
  const v1 = await readOwnershipView({ getJson: failing.getJson, owner: 'o', repo: 'r', now: NOW, idleMs: DAY });
  assert.equal(v1.complete, false);
  assert.match(v1.error, /502/);
  const v2 = await readOwnershipView({ getJson: async () => ({ message: 'rate limited' }), owner: 'o', repo: 'r', now: NOW, idleMs: DAY });
  assert.equal(v2.complete, false);
  const v3 = await readOwnershipView({ getJson: async () => Array.from({ length: 100 }, () => ({ number: 1, labels: [] })), owner: 'o', repo: 'r', now: NOW, idleMs: DAY });
  assert.equal(v3.complete, false);
  assert.match(v3.error, /truncated/);
});

test('every current engine owner is protected, not only the newest', () => {
  const r = resolve([
    c(1, buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', cursorAgentId: 'bc-old' }), 3),
    c(2, buildResume({ agent: 'cursor-a', ok: true, runId: 'run-2', cursorAgentId: 'bc-new' }), 1),
  ]);
  assert.deepEqual([...r.protectedIds].sort(), ['bc-new', 'bc-old']);
});

test('conflicting engine and legacy owners, or a legacy run without agent id beside an engine claim, are unresolved', () => {
  const engine = c(1, buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', cursorAgentId: 'bc-1' }));
  const other = c(2, '<!-- cursor-agent-run: {"agentId":"bc-2","runId":"other","status":"running"} -->');
  const r = resolve([engine, other], ['busy']);
  assert.deepEqual([...r.protectedIds].sort(), ['bc-1', 'bc-2']);
  assert.deepEqual(r.unresolved, ['conflicting-engine-and-legacy-owners']);
  const noId = c(3, '<!-- cursor-agent-run: {"runId":"other","status":"running"} -->');
  const r2 = resolve([engine, noId], ['busy']);
  assert.ok(r2.unresolved.includes('legacy-run-without-agent-id'));
  assert.deepEqual([...r2.protectedIds], ['bc-1']);
});

test('a record completed in place is as recent as its edit', () => {
  const body = buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', cursorAgentId: 'bc-edit' });
  const edited = { ...c(1, body, 72), updated_at: at(1) };
  assert.deepEqual([...resolve([edited]).protectedIds], ['bc-edit']);
});

test('malformed issue or comment rows make the view incomplete', async () => {
  const get = (rows, commentRows) => async (path) => (path.includes('/comments') ? commentRows : rows);
  const bad1 = await readOwnershipView({ getJson: get([null], []), owner: 'o', repo: 'r', now: NOW, idleMs: DAY });
  assert.equal(bad1.complete, false);
  const bad2 = await readOwnershipView({ getJson: get([{ number: 1, labels: [] }], ['junk']), owner: 'o', repo: 'r', now: NOW, idleMs: DAY });
  assert.equal(bad2.complete, false);
  assert.match(bad2.error, /malformed comment/);
});

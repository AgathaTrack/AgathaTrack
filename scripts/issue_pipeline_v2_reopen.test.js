'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decide } = require('./issue_pipeline_v2_decide');
const { applyAction } = require('./issue_pipeline_v2_apply');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { buildReopened, reopenedByEngine } = require('./issue_pipeline_v2_release');
const { tick } = require('./issue_pipeline_v2');

const config = loadConfig();
const base = { mode: 'on', onBoard: true, now: 1e12, closed: true, closeReason: 'completed' };

const fields = {
  stage: { id: 1, name: 'Stage', options: [] },
  blocked: { id: 2, name: 'Blocked', options: [] },
  attempts: { id: 3, name: 'Attempts', options: [] },
};
const ref = (number, state, extra = {}) => ({ number, state, repository: { name: 'AgathaTrack', owner: { login: 'AgathaTrack' } }, ...extra });
const stage = (name) => [{ field_id: 1, single_select_option: { name } }];

test('a closed issue still in delivery is reopened, once', () => {
  for (const stage of ['In progress', 'In Main', 'In UAT']) {
    const action = decide({ ...base, stage }, config);
    assert.deepEqual([action.type, action.stage, action.row], ['reopen', stage, 'closed.reopen']);
  }
  assert.equal(decide({ ...base, stage: 'In Main', reopenedBefore: true }, config).reason, 'closed', 'a second close is deliberate');
});

test('closing is left alone when it can be deliberate or is final', () => {
  assert.equal(decide({ ...base, stage: 'In Main', closeReason: 'not_planned' }, config).reason, 'closed');
  assert.equal(decide({ ...base, stage: 'Done' }, config).reason, 'closed');
  for (const stage of ['Backlog', 'To do', 'In analysis', 'Ready']) {
    assert.equal(decide({ ...base, stage }, config).reason, 'closed', stage);
  }
  assert.equal(decide({ ...base, stage: 'In Main', labels: ['manual-only'] }, config).reason, 'manual-only');
});

/** Apply a reopen against `current` and `card`, the issue and board card as GitHub has them at write time. */
async function applyReopen(current, card = { status: 'Backlog' }) {
  const sent = [];
  const result = await applyAction({
    action: { type: 'reopen', stage: 'In Main' },
    ctx: {
      owner: 'o', repo: 'r', issueNumber: 2335, token: 'p', config, fields, parsed: {}, assignees: [], counters: {}, facts: {}, dryRun: false,
      readCard: async () => card,
      restFn: async (method, path, token, body) => { sent.push({ method, path, body }); return method === 'GET' ? current : {}; },
    },
  });
  return { result, writes: sent.filter((call) => call.method !== 'GET') };
}
const closedIn = (name, extra = {}) => ({ state: 'closed', state_reason: 'completed', labels: [], issue_field_values: stage(name), ...extra });

test('reopen: PATCH state open, then the marker comment (so it happens once)', async () => {
  const { result, writes } = await applyReopen(closedIn('In Main'));
  assert.deepEqual(writes[0], { method: 'PATCH', path: '/repos/o/r/issues/2335', body: { state: 'open' } });
  assert.match(writes[1].body.body, /v2:reopened/);
  assert.match(writes[1].body.body, /In Main/);
  assert.deepEqual(result.applied, ['reopen', 'comment:reopened']);
});

test('reopen: nothing is written when the issue changed after the board read', async () => {
  for (const current of [closedIn('Done'), closedIn('In Main', { state: 'open' }), closedIn('In Main', { state_reason: 'not_planned' }), closedIn('In Main', { labels: [{ name: 'manual-only' }] })]) {
    const { result, writes } = await applyReopen(current);
    assert.deepEqual([result.applied, writes], [[], []]);
  }
});

test('reopen: nothing is written when the card moved to Done, or left the board, after the board read', async () => {
  for (const card of [{ status: 'Done' }, null]) {
    const { result, writes } = await applyReopen(closedIn('In Main'), card);
    assert.deepEqual([result.applied, writes], [[], []]);
  }
});

test('the reopened marker counts only from an engine login', () => {
  const body = buildReopened({ stage: 'In UAT' });
  assert.equal(reopenedByEngine([{ user: { login: 'pawpet-engine' }, body }], ['pawpet-engine']), true);
  assert.equal(reopenedByEngine([{ user: { login: 'someone' }, body }], ['pawpet-engine']), false);
  assert.equal(reopenedByEngine([], ['pawpet-engine']), false);
});

async function run(io, env = 'dry-run') {
  const prior = process.env.ISSUE_PIPELINE_V2;
  process.env.ISSUE_PIPELINE_V2 = env;
  const orig = console.error;
  console.error = () => {};
  try {
    return await tick({
      owner: 'AgathaTrack', repo: 'AgathaTrack', token: 't', projectsPat: 'p', projectId: 'P', statusFieldId: 'S',
      io: { config: { ...config, engine: { logins: ['pawpet-engine'] } }, fields, scopeLabel: '', ...io },
    });
  } finally {
    console.error = orig;
    if (prior === undefined) delete process.env.ISSUE_PIPELINE_V2;
    else process.env.ISSUE_PIPELINE_V2 = prior;
  }
}

test('runner: only closed issues on a delivery column, closed as completed, in a delivery stage, are reopened', async () => {
  const issues = {
    1: { number: 1, state: 'closed', state_reason: 'completed', body: '', labels: [], issue_field_values: stage('In Main') },
    2: { number: 2, state: 'closed', state_reason: 'not_planned', body: '', labels: [], issue_field_values: stage('In Main') },
    3: { number: 3, state: 'closed', state_reason: 'completed', body: '', labels: [{ name: 'manual-only' }], issue_field_values: stage('In Main') },
    4: { number: 4, state: 'closed', state_reason: 'completed', body: '', labels: [], issue_field_values: stage('Backlog') },
    5: { number: 5, state: 'closed', state_reason: 'completed', body: '', labels: [], issue_field_values: stage('In UAT') },
    6: { number: 6, state: 'closed', state_reason: 'completed', body: '', labels: [], issue_field_values: stage('Done') },
  };
  const fetched = [];
  const applied = [];
  let listArgs = null;
  const result = await run({
    restFn: async () => ({ total_count: 0, items: [] }),
    listProjectIssues: async (args) => {
      listArgs = args;
      return [
      { status: 'In Main', issue: ref(1, 'CLOSED') },
      { status: 'In Main', issue: ref(2, 'CLOSED') },
      { status: 'In Main', issue: ref(3, 'CLOSED') },
      { status: 'In Progress', issue: ref(4, 'CLOSED') },
      { status: 'In UAT', issue: ref(5, 'CLOSED') },
      { status: 'Done', issue: ref(6, 'CLOSED') },
      { status: 'Done', issue: ref(7, 'CLOSED') },
      ];
    },
    getIssue: async (n) => { fetched.push(n); return issues[n]; },
    listIssueComments: async (args) => (args.issueNumber === 5 ? [{ user: { login: 'pawpet-engine' }, body: buildReopened({ stage: 'In UAT' }), created_at: '2026-11-17T00:00:00Z' }] : []),
    applyAction: async ({ action, ctx }) => { applied.push([ctx.issueNumber, action.type]); return { applied: [], calls: [] }; },
  });
  assert.equal(listArgs.includeClosed, true, 'the board reader must be asked for closed issues, it drops them by default');
  assert.deepEqual(fetched.sort(), [1, 2, 3, 4, 5], 'Done rows are never fetched');
  const byIssue = Object.fromEntries(result.actions.map((entry) => [entry.issue, entry.action.type]));
  // 2 (not planned), 3 (manual-only) and 4 (Backlog) are dropped before decide(); 5 was already reopened once
  assert.deepEqual(byIssue, { 1: 'reopen', 5: 'none' });
  assert.equal(result.wip, 0, 'closed issues take no WIP slot');
});

test('runner: `on` without a valid engine identity ends red instead of stalling quietly', async () => {
  const result = await run(
    {
      checkEngineIdentity: async () => ({ ok: false, reason: 'token-not-engine-identity' }),
      listProjectIssues: async () => [],
      getIssue: async () => undefined,
    },
    'on',
  );
  assert.deepEqual(result.errors, [{ issue: null, message: 'engine identity: token-not-engine-identity' }]);
  const okResult = await run(
    { checkEngineIdentity: async () => ({ ok: true }), listProjectIssues: async () => [], getIssue: async () => undefined },
    'on',
  );
  assert.deepEqual(okResult.errors, []);
});

/** Closed rows as `{ number: Status }`, their issues, and what the Stage search answers. */
async function runClosed({ rows, issues, search }) {
  const searches = [];
  const cards = [];
  const result = await run({
    listProjectIssues: async () => Object.entries(rows).map(([n, status]) => ({ projectItemId: `item-${n}`, status, issue: ref(Number(n), 'CLOSED') })),
    getIssue: async (n) => ({ number: n, body: '', ...issues[n] }),
    listIssueComments: async () => [],
    fetchProjectV2Item: async (args) => { cards.push(args); return null; },
    applyAction: async ({ ctx }) => { await ctx.readCard(); return { applied: [], calls: [] }; },
    restFn: async (method, path) => { searches.push(new URL(path, 'https://api.github.com').searchParams); return search(searches.length); },
  });
  return { result, searches, cards, byIssue: Object.fromEntries(result.actions.map((entry) => [entry.issue, entry.action.type])) };
}
const found = (...numbers) => () => ({ total_count: numbers.length, items: numbers.map((number) => ({ number })) });

test('runner: an issue closed in a delivery Stage is reopened whatever its board Status', async () => {
  const { searches, cards, byIssue } = await runClosed({
    rows: { 1: 'Backlog', 2: null, 3: 'Backlog', 4: 'Done' },
    issues: { 1: closedIn('In progress'), 2: closedIn('In UAT'), 3: closedIn('Done'), 4: closedIn('In progress') },
    search: found(1, 2, 3, 4, 99),
  });
  // 3: stale search index, its Stage is Done by now. 4: the card is on Done. 99: not on the board.
  assert.deepEqual(byIssue, { 1: 'reopen', 2: 'reopen' });
  assert.deepEqual(cards.map((card) => [card.itemId, card.statusFieldId]), [['item-1', 'S'], ['item-2', 'S']], 'the write guard reads the right card');
  assert.equal(searches.length, 1);
  assert.equal(searches[0].get('q'), 'repo:AgathaTrack/AgathaTrack is:issue is:closed reason:completed field.stage:"In progress","In Main","In UAT"');
  assert.equal(searches[0].get('advanced_search'), 'true', 'without it the Stage qualifier matches nothing');
});

test('runner: a failed Stage search is reported and the Status columns still work', async () => {
  for (const search of [() => { throw new Error('search down'); }, () => ({})]) {
    const { result, byIssue } = await runClosed({
      rows: { 1: 'Backlog', 2: 'In Main' },
      issues: { 1: closedIn('In progress'), 2: closedIn('In Main') },
      search,
    });
    assert.deepEqual(byIssue, { 2: 'reopen' });
    assert.equal(result.readFailures.length, 1);
    assert.match(result.readFailures[0].message, /closed-issue Stage search/);
  }
});

test('runner: the Stage search reads every page, and a partial answer is used and reported', async () => {
  const others = Array.from({ length: 100 }, (_, i) => ({ number: 1000 + i }));
  const issues = { 1: closedIn('In progress') };
  const paged = await runClosed({ rows: { 1: 'Backlog' }, issues, search: (page) => ({ items: page === 1 ? others : [{ number: 1 }] }) });
  assert.deepEqual(paged.searches.map((params) => params.get('page')), ['1', '2']);
  assert.deepEqual([paged.byIssue, paged.result.readFailures], [{ 1: 'reopen' }, []]);

  const incomplete = await runClosed({ rows: { 1: 'Backlog' }, issues, search: () => ({ incomplete_results: true, items: [{ number: 1 }] }) });
  assert.deepEqual(incomplete.byIssue, { 1: 'reopen' });
  assert.match(incomplete.result.readFailures[0].message, /incomplete/);

  const capped = await runClosed({ rows: { 1: 'Backlog' }, issues, search: () => ({ items: others }) });
  assert.equal(capped.searches.length, 10);
  assert.match(capped.result.readFailures[0].message, /more than 999 matches/);
});

test('runner: no search when every closed card is on Done or a delivery column', async () => {
  const { searches } = await runClosed({ rows: { 1: 'Done', 2: 'In Main' }, issues: { 2: closedIn('In Main') }, search: found() });
  assert.equal(searches.length, 0);
});

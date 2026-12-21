'use strict';

// #3109: GraphQL-only pipeline reads fail with GraphqlUnavailableError in a Claude Code session,
// and each caller maps it to a logged skip (engine tick) or exit 3 (CLIs, legacy handlers).

const test = require('node:test');
const assert = require('node:assert/strict');
const { GraphqlUnavailableError } = require('../.github/scripts/github-project-lib');
const {
  fetchBodyEdits,
  fetchCommentEditor,
  logGraphqlSkip,
  exitOnGraphqlSkip,
  GRAPHQL_BLOCKED_EXIT,
} = require('./issue_pipeline_v2_graphql');
const { exitOnGraphqlUnavailable } = require('../.github/scripts/issue-agent-handlers-shared');
const { validateConfig, loadConfig } = require('./issue_pipeline_v2_config');
const { tick } = require('./issue_pipeline_v2');

async function inSession(fn) {
  const prior = { remote: process.env.CLAUDE_CODE_REMOTE, fetch: global.fetch };
  const calls = [];
  process.env.CLAUDE_CODE_REMOTE = 'true';
  global.fetch = async (url) => {
    calls.push(url);
    throw new Error('no network in tests');
  };
  try {
    await fn(calls);
  } finally {
    global.fetch = prior.fetch;
    if (prior.remote === undefined) delete process.env.CLAUDE_CODE_REMOTE;
    else process.env.CLAUDE_CODE_REMOTE = prior.remote;
  }
}

test('session guard: fetchBodyEdits and fetchCommentEditor send no request', async () => {
  await inSession(async (calls) => {
    await assert.rejects(fetchBodyEdits({ owner: 'o', repo: 'r', issueNumber: 1, token: 't' }), GraphqlUnavailableError);
    await assert.rejects(fetchCommentEditor({ nodeId: 'N1', token: 't' }), (error) => error.operation === 'fetchCommentEditor');
    assert.equal(await fetchCommentEditor({ nodeId: '', token: 't' }), null, 'no node id needs no request');
    assert.equal(calls.length, 0);
  });
});

test('session guard: an injected graphqlFn still runs (tests and custom transports)', async () => {
  await inSession(async () => {
    const graphqlFn = async () => ({ node: { lastEditedAt: 'x', editor: { login: 'engine' } } });
    assert.equal(await fetchCommentEditor({ nodeId: 'N1', token: 't', graphqlFn }), 'engine');
  });
});

test('logGraphqlSkip: logs pipeline_v2_skip with reason graphql-unavailable and records the read failure', () => {
  const lines = [];
  const readFailures = [];
  assert.equal(logGraphqlSkip(new GraphqlUnavailableError('fetchBodyEdits'), 7, readFailures, (l) => lines.push(l)), true);
  assert.deepEqual(JSON.parse(lines[0]), {
    event: 'pipeline_v2_skip', issue: 7, reason: 'graphql-unavailable', operation: 'fetchBodyEdits',
  });
  assert.equal(readFailures[0].reason, 'graphql-unavailable');
  assert.equal(logGraphqlSkip(new Error('boom'), 7, readFailures, (l) => lines.push(l)), false);
  assert.equal(lines.length, 1);
});

test('CLI and handler mapping: GraphqlUnavailableError exits 3; other errors are left to the caller', () => {
  for (const handle of [exitOnGraphqlSkip, exitOnGraphqlUnavailable]) {
    const proc = {};
    const lines = [];
    assert.equal(handle(new GraphqlUnavailableError('listProjectIssues'), proc, (l) => lines.push(l)), true);
    assert.equal(proc.exitCode, GRAPHQL_BLOCKED_EXIT);
    assert.equal(JSON.parse(lines[0]).reason, 'graphql-unavailable');
    const other = {};
    assert.equal(handle(new Error('boom'), other, () => {}), false);
    assert.equal(other.exitCode, undefined);
  }
});

const config = validateConfig({
  agents: [
    { login: 'pawpet-bot', runner: 'cursor', methods: ['PR'] },
    { login: 'pawpet-claude', runner: 'claude', methods: ['PR'] },
  ],
  engine: { logins: ['engine'] },
  launchRunners: ['cursor'],
  limits: loadConfig().limits,
  aat: { enabled: false, timeoutMin: 120, maxInconclusive: 2 },
});
const fields = {
  stage: { id: 1, name: 'Stage', options: [] },
  blocked: { id: 2, name: 'Blocked', options: [] },
  attempts: { id: 3, name: 'Attempts', options: [] },
};
const unavailable = (operation) => async () => {
  throw new GraphqlUnavailableError(operation);
};

async function dryTick(io) {
  const prior = process.env.ISSUE_PIPELINE_V2;
  process.env.ISSUE_PIPELINE_V2 = 'dry-run';
  try {
    return await tick({
      owner: 'AgathaTrack', repo: 'AgathaTrack', token: 't', projectsPat: 'p', projectId: 'P', statusFieldId: 'S',
      io: { config, fields, ...io },
    });
  } finally {
    if (prior === undefined) delete process.env.ISSUE_PIPELINE_V2;
    else process.env.ISSUE_PIPELINE_V2 = prior;
  }
}

test('tick: an unavailable board list is a logged skip, not a failed tick', async () => {
  const result = await dryTick({ listProjectIssues: unavailable('listProjectIssues') });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'graphql-unavailable');
  assert.equal(result.boardListFailed, undefined);
  assert.equal(result.boardReadPartial, true);
  assert.deepEqual(result.errors, []);
});

test('tick: an unavailable body-edit read skips that issue with no decision and no error', async () => {
  const result = await dryTick({
    listProjectIssues: async () => [{ issue: { number: 7, state: 'OPEN' } }],
    getIssue: async () => ({
      number: 7, body: 'b', labels: [],
      issue_field_values: [{ field_id: 1, single_select_option: { name: 'In analysis' } }],
    }),
    listIssueComments: async () => [],
    fetchBodyEdits: unavailable('fetchBodyEdits'),
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.actions, []);
  assert.deepEqual(result.readFailures.map((f) => [f.issue, f.reason]), [[7, 'graphql-unavailable']]);
  assert.equal(result.boardReadPartial, true);
});

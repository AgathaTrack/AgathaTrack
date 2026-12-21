'use strict';

// #3109: in a Claude Code session (CLAUDE_CODE_REMOTE=true) the GraphQL-only helpers throw
// GraphqlUnavailableError and send no request; outside a session they call GraphQL as before.

const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('./github-project-lib');

const {
  GraphqlUnavailableError,
  isClaudeCodeSession,
  isGraphqlUnavailableError,
  assertGraphqlAvailable,
} = lib;

/** Runs `fn` with CLAUDE_CODE_REMOTE set to `value` (undefined = unset) and global fetch recorded. */
async function withEnv(value, fn, respond = () => ({ data: {} })) {
  const priorEnv = process.env.CLAUDE_CODE_REMOTE;
  const priorFetch = global.fetch;
  const calls = [];
  if (value === undefined) delete process.env.CLAUDE_CODE_REMOTE;
  else process.env.CLAUDE_CODE_REMOTE = value;
  global.fetch = async (url, init) => {
    calls.push({ url, body: init?.body });
    return { ok: true, status: 200, json: async () => respond(url, init) };
  };
  try {
    await fn(calls);
  } finally {
    global.fetch = priorFetch;
    if (priorEnv === undefined) delete process.env.CLAUDE_CODE_REMOTE;
    else process.env.CLAUDE_CODE_REMOTE = priorEnv;
  }
}

const issue = { id: 'I_1', projectItems: { nodes: [] } };
const HELPERS = {
  fetchIssue: () => lib.fetchIssue('o', 'r', 1, 't'),
  getStatusOptionId: () => lib.getStatusOptionId('t', 'F', 'Todo'),
  ensureProjectItem: () => lib.ensureProjectItem(issue, 'P', 't'),
  updateProjectStatus: () =>
    lib.updateProjectStatus({ issue, projectId: 'P', statusFieldId: 'F', statusName: 'Todo', projectsPat: 't' }),
  fetchProjectV2Item: () => lib.fetchProjectV2Item({ itemId: 'IT', statusFieldId: 'F', projectsPat: 't' }),
  fetchProjectV2ItemNodes: () => lib.fetchProjectV2ItemNodes({ projectId: 'P', projectsPat: 't' }),
  listProjectIssues: () => lib.listProjectIssues({ projectId: 'P', statusFieldId: 'F', projectsPat: 't' }),
};

for (const [name, call] of Object.entries(HELPERS)) {
  test(`session guard: ${name} throws GraphqlUnavailableError and sends no request`, async () => {
    await withEnv('true', async (calls) => {
      await assert.rejects(call(), (error) => {
        assert.ok(error instanceof GraphqlUnavailableError);
        assert.equal(error.code, 'GRAPHQL_UNAVAILABLE');
        assert.equal(error.reason, 'graphql-unavailable');
        assert.equal(error.operation, name);
        assert.ok(isGraphqlUnavailableError(error));
        return true;
      });
      assert.equal(calls.length, 0, 'no fetch is issued in a session');
    });
  });
}

test('outside a session: fetchIssue posts to the GraphQL endpoint as before', async () => {
  const respond = () => ({ data: { repository: { issue: { id: 'I_1', number: 1 } } } });
  for (const value of [undefined, 'false', '1']) {
    await withEnv(
      value,
      async (calls) => {
        const result = await lib.fetchIssue('o', 'r', 1, 't');
        assert.equal(result.number, 1);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, 'https://api.github.com/graphql');
      },
      respond,
    );
  }
});

test('outside a session: updateProjectStatus still adds the item and sets the option', async () => {
  const respond = (_url, init) => {
    const { query } = JSON.parse(init.body);
    if (query.includes('addProjectV2ItemById')) return { data: { addProjectV2ItemById: { item: { id: 'IT' } } } };
    if (query.includes('options')) return { data: { node: { options: [{ id: 'O1', name: 'Todo' }] } } };
    return { data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'IT' } } } };
  };
  await withEnv(
    undefined,
    async (calls) => {
      await HELPERS.updateProjectStatus();
      assert.equal(calls.length, 3);
    },
    respond,
  );
});

test('session guard: an injected graphqlFn is not the endpoint and still runs', async () => {
  await withEnv('true', async (calls) => {
    const graphqlFn = async () => ({ node: { items: { pageInfo: { hasNextPage: false }, nodes: [] } } });
    assert.deepEqual(await lib.listProjectIssues({ projectId: 'P', statusFieldId: 'F', projectsPat: 't', graphqlFn }), []);
    assert.equal(calls.length, 0);
  });
});

test('isClaudeCodeSession and assertGraphqlAvailable read only CLAUDE_CODE_REMOTE=true', () => {
  assert.equal(isClaudeCodeSession({ CLAUDE_CODE_REMOTE: 'true' }), true);
  assert.equal(isClaudeCodeSession({ CLAUDE_CODE_REMOTE: 'TRUE' }), false);
  assert.equal(isClaudeCodeSession({}), false);
  assert.throws(() => assertGraphqlAvailable('op', { CLAUDE_CODE_REMOTE: 'true' }), GraphqlUnavailableError);
  assert.doesNotThrow(() => assertGraphqlAvailable('op', {}));
  assert.equal(isGraphqlUnavailableError(new Error('GraphQL request failed: 403')), false);
  assert.equal(isGraphqlUnavailableError(null), false);
});

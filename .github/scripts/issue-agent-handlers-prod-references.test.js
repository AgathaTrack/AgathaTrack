'use strict';

/**
 * GH-03c: production close path (no project config) with linked references. Split from
 * issue-agent-handlers-references.test.js to stay under the 500-line file-size gate.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleProdDeployResult } = require('./issue-agent-handlers');
const { ReferenceResolutionError } = require('./issue-agent-handlers-shared');

const OWNER = 'KanopeeKa';
const REPO = 'AgathaTrack';

function ticket(number) {
  return { id: `I_${number}`, number, title: `Ticket ${number}`, body: 'DoD ✓', labels: { nodes: [] }, projectItems: { nodes: [] } };
}

/** Minimal io for the prod close path: resolution by kind, pulls for the commit, and recorded writes. */
function prodIo({ kinds = {}, pulls }) {
  const calls = [];
  const io = {
    resolveReference: async ({ number }) => {
      calls.push(`resolve:${number}`);
      if (kinds[number] === 'pull_request') return { kind: 'pull_request', number };
      return { kind: 'issue', number };
    },
    fetchIssue: async (_o, _r, number) => {
      calls.push(`fetch:${number}`);
      if (kinds[number] === 'pull_request') {
        throw new Error(`GraphQL request failed: Could not resolve to an Issue with the number of ${number}.`);
      }
      return ticket(number);
    },
    fetchPullsForCommit: async () => pulls,
    setLabels: async (_o, _r, number) => calls.push(`labels:${number}`),
    closeIssue: async (_o, _r, number) => calls.push(`close:${number}`),
    upsertMarkerComment: async ({ issueNumber }) => calls.push(`comment:${issueNumber}`),
  };
  return { io, calls };
}

const PROD_ARGS = {
  owner: OWNER,
  repo: REPO,
  commitSha: 'b'.repeat(40),
  prodTag: 'v1.2.3',
  workflowUrl: 'https://example.invalid/prod/1',
  token: 'test-token',
  projectsPat: null,
  projectId: null,
  statusFieldId: null,
};

test('prod close, PR-only Fixes reference: the pull request is skipped and nothing closes', async () => {
  const { io, calls } = prodIo({ kinds: { 2913: 'pull_request' }, pulls: [{ number: 2100, body: 'Fixes #2913' }] });
  const result = await handleProdDeployResult({ ...PROD_ARGS, io });
  assert.deepEqual(calls, ['resolve:2913']);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'no linked product issues');
});

test('prod close, mixed Fixes/Closes set: the PR is skipped and the valid issue still closes', async () => {
  const { io, calls } = prodIo({
    kinds: { 2913: 'pull_request' },
    pulls: [{ number: 2100, body: 'Fixes #2913\nCloses #2800' }],
  });
  const result = await handleProdDeployResult({ ...PROD_ARGS, io });
  assert.equal(calls.includes('fetch:2913'), false, 'a PR is never read as an issue');
  assert.ok(calls.includes('close:2800'), 'the valid issue closes');
  assert.deepEqual(result.results.map((r) => [r.issueNumber, r.status]), [[2800, 'closed']]);
});

test('prod close, resolution failure: the error is raised before any close', async () => {
  const { io, calls } = prodIo({ pulls: [{ number: 2100, body: 'Closes #2800' }] });
  io.resolveReference = async ({ number }) => {
    throw new ReferenceResolutionError('denied', { classification: 'permission', status: 403, number });
  };
  await assert.rejects(handleProdDeployResult({ ...PROD_ARGS, io }), (error) => error.classification === 'permission');
  assert.deepEqual(calls, []);
});

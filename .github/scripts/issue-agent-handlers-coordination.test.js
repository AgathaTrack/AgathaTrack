'use strict';

/**
 * PR-only UAT result comments on the coordination issue (#3099 / Copilot #3102).
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const githubLib = require('./github-project-lib');
const originalUpsert = githubLib.upsertMarkerComment;
const saved = [];

githubLib.upsertMarkerComment = async (args) => {
  saved.push(args);
  return { id: 1 };
};

const { postCoordinationIssueUatResult, handleUatWorkflowResult } = require('./issue-agent-handlers-uat');

test.after(() => {
  githubLib.upsertMarkerComment = originalUpsert;
});

test('postCoordinationIssueUatResult upserts success marker on coordination issue', async () => {
  saved.length = 0;

  const result = await postCoordinationIssueUatResult({
    owner: 'KanopeeKa',
    repo: 'AgathaTrack',
    coordinationIssueNumber: 313,
    deployRef: 'uat-261215-42',
    prNumber: 42,
    conclusion: 'success',
    workflowUrl: 'https://example.invalid/run/1',
    gateFailureClass: 'none',
    token: 't',
  });

  assert.deepEqual(result, { posted: true, outcome: 'success' });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].issueNumber, 313);
  assert.equal(saved[0].marker, '<!-- agent-uat-result:uat-261215-42 -->');
  assert.match(saved[0].body, /UAT deployment succeeded \(PR-only merge\)/);
});

test('postCoordinationIssueUatResult upserts failure marker with infra note', async () => {
  saved.length = 0;

  const result = await postCoordinationIssueUatResult({
    owner: 'KanopeeKa',
    repo: 'AgathaTrack',
    coordinationIssueNumber: 313,
    deployRef: 'uat-261215-42',
    prNumber: 42,
    conclusion: 'failure',
    workflowUrl: 'https://example.invalid/run/2',
    gateFailureClass: 'infra_only',
    token: 't',
  });

  assert.deepEqual(result, { posted: true, outcome: 'failure' });
  assert.match(saved[0].body, /UAT deployment failed \(PR-only merge\)/);
  assert.match(saved[0].body, /Infra-only failure/);
});

test('handleUatWorkflowResult posts to coordination issue when PR has no product issue', async (t) => {
  const prior = process.env.UAT_COORDINATION_ISSUE;
  process.env.UAT_COORDINATION_ISSUE = '313';
  t.after(() => {
    if (prior === undefined) delete process.env.UAT_COORDINATION_ISSUE;
    else process.env.UAT_COORDINATION_ISSUE = prior;
  });
  saved.length = 0;

  const result = await handleUatWorkflowResult({
    owner: 'KanopeeKa',
    repo: 'AgathaTrack',
    deployRef: 'uat-261111-2916',
    conclusion: 'success',
    workflowUrl: 'https://example.invalid/run/3',
    token: 't',
    projectsPat: null,
    projectId: null,
    statusFieldId: null,
    gateFailureClass: 'none',
    mergeSha: 'a'.repeat(40),
    io: {
      fetchPullRequest: async () => ({
        merge_commit_sha: 'b'.repeat(40),
        body: 'Integration merge — no Refs line',
      }),
      fetchCommitMessage: async () => 'Integration merge — no Refs line',
      resolveReference: async ({ number }) => ({ kind: 'issue', number }),
    },
  });

  assert.equal(result.skipped, true);
  assert.deepEqual(result.coordinationNote, { posted: true, outcome: 'success' });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].marker, '<!-- agent-uat-result:uat-261111-2916 -->');
});
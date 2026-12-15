'use strict';

/**
 * Delivery binding for the merged-PR handler (#3084 class): a PR that names several issues delivers
 * only the issue its title names. Split from issue-agent-handlers-references.test.js (500-line gate).
 * Uses the production entry point handleMergedPr with injected IO; no network.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleMergedPr, handleUatWorkflowResult } = require('./issue-agent-handlers');

const OWNER = 'KanopeeKa';
const REPO = 'AgathaTrack';

function ticket(number) {
  return { id: `I_${number}`, number, title: `Ticket ${number}`, body: 'DoD ✓', labels: { nodes: [] }, assignees: { nodes: [] }, projectItems: { nodes: [] } };
}

function makeIo() {
  const calls = [];
  const io = {
    resolveReference: async ({ number }) => ({ kind: 'issue', number }),
    fetchIssue: async (_o, _r, number) => ticket(number),
    setLabels: async (_o, _r, number) => calls.push(`labels:${number}`),
    reopenIssue: async (_o, _r, number) => calls.push(`reopen:${number}`),
    setIssueStage: async ({ issueNumber }) => calls.push(`stage:${issueNumber}`),
    upsertMarkerComment: async ({ issueNumber }) => calls.push(`comment:${issueNumber}`),
    mayEnterInMain: async () => true,
    umbrellaClear: async () => true,
    readIssueOrgStage: async () => ({ stage: 'In Main', fields: {} }),
    fetchCommitSubject: async () => io.commitSubject || '',
  };
  return { io, calls };
}

// Project configuration is set, so the production Stage write path is reachable (Copilot #3088).
function mergeArgs(prBody, io, prNumber) {
  return { owner: OWNER, repo: REPO, prNumber, prBody, mergeSha: 'a'.repeat(40), token: 't', botToken: 'bot', projectsPat: 'pat', projectId: 'proj', statusFieldId: 'field', io };
}

/** Captures the UAT queue enqueue input without touching the coordination issue. */
function captureQueue(t) {
  const mod = require('../../scripts/lib/uat_queue_apply');
  const original = mod.syncEnqueueAfterMerge;
  const saved = [];
  mod.syncEnqueueAfterMerge = async (input) => {
    saved.push(input);
    return { skipped: false, entry: { seq: 1 }, issueNumber: 313 };
  };
  t.after(() => {
    mod.syncEnqueueAfterMerge = original;
  });
  return saved;
}

const MUTATIONS = /^(labels|reopen|stage|comment):/;
const mutationsOf = (calls) => calls.filter((c) => MUTATIONS.test(c));

test('#3084 class: several references, title names #2981: #3083 gets no Stage, reopen, busy or comment write', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = 'Roll out compact Care-first (#2981) (#3084)';
  const body = 'Refs #2973\nRefs #2981\nRefs #2982\nRefs #3083';
  const result = await handleMergedPr(mergeArgs(body, io, 3084));

  assert.deepEqual(mutationsOf(calls), ['labels:2981', 'reopen:2981', 'stage:2981', 'comment:2981']);
  assert.ok(!calls.includes('stage:3083'), 'the contextual issue gets no Stage write');
  assert.equal(result.references.find((r) => r.number === 3083).outcome, 'reference_contextual');
  assert.equal(saved[0].enqueuedBy, 'issue-2973,2981,2982,3083', 'UAT enqueue still attributes every reference');
});

test('several references and a title naming none: fail closed, no lifecycle write, UAT enqueue kept', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo();
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
  assert.equal(result.references.find((r) => r.number === 2800).outcome, 'reference_ambiguous');
  assert.equal(saved.length, 1, 'UAT enqueue ran before the binding check');
});

test('title that ends in the PR number is not an issue binding', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = 'docs: something (#3084)';
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

test('title names an issue the body does not reference: no binding, fail closed', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = 'Work (#2999)';
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

test('title missing (empty) with several references: fail closed, no lifecycle write', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = undefined;
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

function stubSyncDeployResult(t) {
  const mod = require('../../scripts/lib/uat_queue_apply');
  const original = mod.syncDeployResult;
  mod.syncDeployResult = async () => ({ skipped: true, reason: 'test' });
  t.after(() => {
    mod.syncDeployResult = original;
  });
}

function uatArgs(io, conclusion = 'success') {
  return {
    owner: OWNER,
    repo: REPO,
    deployRef: 'uat-261215-3084',
    mergeSha: 'a'.repeat(40),
    conclusion,
    workflowUrl: 'https://example.invalid/run/1',
    token: 't',
    projectsPat: null,
    projectId: null,
    statusFieldId: null,
    io,
  };
}

test('UAT containment (#3088 review): a success result touches only the primary issue, not the contextual #3083', async (t) => {
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
  const { io, calls } = makeIo();
  io.commitSubject = 'Roll out compact Care-first (#2981) (#3084)';
  io.fetchPullRequest = async () => ({
    title: 'Roll out compact Care-first (#2981) (#3084)',
    body: 'Refs #2973\nRefs #2981\nRefs #2982\nRefs #3083',
  });
  const result = await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.ok(calls.includes('reopen:2981'));
  assert.equal(calls.filter((c) => c.endsWith(':3083') || c.endsWith(':2982') || c.endsWith(':2973')).length, 0);
  assert.equal(result.results.find((r) => r.issueNumber === 3083).status, 'skipped-contextual');
});

test('UAT containment (#3088 review): a failure result with no title binding writes to no issue', async (t) => {
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
  const { io, calls } = makeIo();
  io.fetchPullRequest = async () => ({ title: 'Unbound title', body: 'Refs #2981\nRefs #3083' });
  const result = await handleUatWorkflowResult(uatArgs(io, 'failure'));

  assert.deepEqual(mutationsOf(calls), []);
  assert.equal(result.results.every((r) => r.status.startsWith('skipped')), true);
});

test('historical title shapes (#3088 review): `(02B, #2978)` is not a binding, so several references fail closed', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = 'Care-first pilot (02B, #2978)';
  const result = await handleMergedPr(mergeArgs('Refs #2978\nRefs #2979', io, 2995));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

test('title edit between merge and UAT (#3088 review): the binding is the merge-time subject, so #3083 stays untouched', async (t) => {
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
  const { io, calls } = makeIo();
  io.commitSubject = 'Roll out compact Care-first (#2981) (#3084)';
  io.fetchPullRequest = async () => ({ title: 'Edited later (#3083)', body: 'Refs #2981\nRefs #3083' });
  await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.ok(calls.includes('reopen:2981'));
  assert.equal(calls.some((c) => c.endsWith(':3083')), false, 'edited title does not move the binding');
});

test('replay after a title edit (#3088 review): the merge handler still binds #2981, never #3083', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = 'Roll out compact Care-first (#2981) (#3084)';
  io.prTitle = 'Edited after merge (#3083)';
  const result = await handleMergedPr(mergeArgs('Refs #2973\nRefs #2981\nRefs #2982\nRefs #3083', io, 3084));

  assert.deepEqual(mutationsOf(calls), ['labels:2981', 'reopen:2981', 'stage:2981', 'comment:2981']);
  assert.equal(result.references.find((r) => r.number === 3083).outcome, 'reference_contextual');
});

test('merge commit unreadable with several references: fail closed on the merge handler and the UAT handler', async (t) => {
  captureQueue(t);
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
  const merge = makeIo();
  merge.io.fetchCommitSubject = async () => {
    throw new Error('HTTP 502');
  };
  const mergeResult = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', merge.io, 3084));
  assert.equal(mergeResult.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(merge.calls), []);

  const uat = makeIo();
  uat.io.fetchCommitSubject = async () => {
    throw new Error('HTTP 502');
  };
  uat.io.fetchPullRequest = async () => ({ title: 'x (#2800)', body: 'Refs #2800\nRefs #2801' });
  await handleUatWorkflowResult(uatArgs(uat.io, 'success'));
  assert.deepEqual(mutationsOf(uat.calls), []);
});

test('UAT regression with project configuration (#3088 review): primary gets its Stage write, contextual gets nothing', async (t) => {
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
  const { io, calls } = makeIo();
  io.commitSubject = 'Roll out compact Care-first (#2981) (#3084)';
  io.fetchPullRequest = async () => ({ title: 'x', body: 'Refs #2981\nRefs #3083' });
  const args = { ...uatArgs(io, 'success'), projectsPat: 'pat', projectId: 'proj', statusFieldId: 'field' };
  await handleUatWorkflowResult(args);

  assert.ok(calls.includes('stage:2981'), 'primary receives its Stage transition');
  const contextual = calls.filter((c) => c.endsWith(':3083'));
  assert.deepEqual(contextual, [], 'contextual issue gets no Stage, reopen, label or comment');
});

'use strict';

/**
 * Delivery binding for the merged-PR and UAT handlers (#3084 class, #3088 review). A binding comes from the
 * immutable merge commit message on main (the squash title and body at merge), never from the PR body or
 * title as they stand later. The UAT handler binds to the PR's own merge commit and checks that the deployed
 * tag contains it; the workflow head SHA is never delivery identity. Split from
 * issue-agent-handlers-references.test.js (500-line gate). Uses the production entry points with injected IO.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleMergedPr, handleUatWorkflowResult } = require('./issue-agent-handlers');

const OWNER = 'KanopeeKa';
const REPO = 'AgathaTrack';
// The PR's own merge commit on main (immutable). The UAT workflow head SHA is a different commit on purpose.
const MERGE_SHA = 'b'.repeat(40);
const WORKFLOW_SHA = 'a'.repeat(40);

/** The squash commit message on main: the PR title, a blank line, then the PR body as it was at merge. */
function squash(subject, refs) {
  return [subject, '', ...refs.map((n) => `Refs #${n}`)].join('\n');
}

function ticket(number) {
  return { id: `I_${number}`, number, title: `Ticket ${number}`, body: 'DoD ✓', labels: { nodes: [] }, assignees: { nodes: [] }, projectItems: { nodes: [] } };
}

/**
 * IO with recorded writes. `commitMessage` is the immutable merge commit; `prBody` and `prTitle` are the
 * mutable PR as it stands now (they may have been edited after merge).
 */
function makeIo({ commitMessage, prBody = '', prTitle = '', deployCommit = MERGE_SHA, compare = 'ahead' } = {}) {
  const calls = [];
  const commitShas = [];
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
    fetchCommitMessage: async (_o, _r, sha) => {
      commitShas.push(sha);
      if (commitMessage === undefined) throw new Error('HTTP 502');
      return commitMessage;
    },
    fetchPullRequest: async () => ({ merge_commit_sha: MERGE_SHA, title: prTitle, body: prBody }),
    resolveDeployCommit: async () => deployCommit,
    compareCommits: async () => ({ status: compare }),
  };
  return { io, calls, commitShas };
}

// Project configuration is set, so the production Stage write path is reachable (Copilot #3088).
function mergeArgs(prBody, io, prNumber) {
  return { owner: OWNER, repo: REPO, prNumber, prBody, mergeSha: MERGE_SHA, token: 't', botToken: 'bot', projectsPat: 'pat', projectId: 'proj', statusFieldId: 'field', io };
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

function stubSyncDeployResult(t) {
  const mod = require('../../scripts/lib/uat_queue_apply');
  const original = mod.syncDeployResult;
  mod.syncDeployResult = async () => ({ skipped: true, reason: 'test' });
  t.after(() => {
    mod.syncDeployResult = original;
  });
}

function silenceCoordination(t) {
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
}

function uatArgs(io, conclusion = 'success') {
  return {
    owner: OWNER,
    repo: REPO,
    deployRef: 'uat-261215-3084',
    // The workflow head SHA: never used as delivery identity (#3088 review).
    mergeSha: WORKFLOW_SHA,
    conclusion,
    workflowUrl: 'https://example.invalid/run/1',
    token: 't',
    projectsPat: null,
    projectId: null,
    statusFieldId: null,
    io,
  };
}

const MUTATIONS = /^(labels|reopen|stage|comment):/;
const mutationsOf = (calls) => calls.filter((c) => MUTATIONS.test(c));

test('#3084 class: several references, title names #2981: #3083 gets no Stage, reopen, busy or comment write', async (t) => {
  const saved = captureQueue(t);
  const body = 'Refs #2973\nRefs #2981\nRefs #2982\nRefs #3083';
  const { io, calls } = makeIo({ commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', [2973, 2981, 2982, 3083]), prBody: body });
  const result = await handleMergedPr(mergeArgs(body, io, 3084));

  assert.deepEqual(mutationsOf(calls), ['labels:2981', 'reopen:2981', 'stage:2981', 'comment:2981']);
  assert.ok(!calls.includes('stage:3083'), 'the contextual issue gets no Stage write');
  assert.equal(result.references.find((r) => r.number === 3083).outcome, 'reference_contextual');
  assert.equal(saved[0].enqueuedBy, 'issue-2981', 'UAT enqueue attributes the delivering issue (#3092 candidates), not contextual references');
});

test('several references and a title naming none: fail closed, no lifecycle write, UAT enqueue kept', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo({ commitMessage: squash('Two things (#3084)', [2800, 2801]), prBody: 'Refs #2800\nRefs #2801' });
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
  assert.equal(result.references.find((r) => r.number === 2800).outcome, 'reference_ambiguous');
  assert.equal(saved.length, 1, 'UAT enqueue ran before the binding check');
});

test('title that ends in the PR number is not an issue binding', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo({ commitMessage: squash('docs: something (#3084)', [2800, 2801]) });
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

test('subject names an issue the commit does not reference: no binding, fail closed', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo({ commitMessage: squash('Work (#2999)', [2800, 2801]) });
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

test('historical title shape `(02B, #2978)` is not a binding, so several references fail closed', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo({ commitMessage: squash('Care-first pilot (02B, #2978)', [2978, 2979]) });
  const result = await handleMergedPr(mergeArgs('Refs #2978\nRefs #2979', io, 2995));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(calls), []);
});

test('body edited after merge (#3088 review): immutable refs 2981 + 3083, body now names only 3083: only #2981 is written', async (t) => {
  captureQueue(t);
  const { io, calls, commitShas } = makeIo({
    commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', [2981, 3083]),
    prBody: 'Refs #3083',
  });
  const result = await handleMergedPr(mergeArgs('Refs #3083', io, 3084));

  assert.deepEqual(mutationsOf(calls), ['labels:2981', 'reopen:2981', 'stage:2981', 'comment:2981']);
  assert.equal(result.references.find((r) => r.number === 3083).outcome, 'reference_contextual');
  assert.deepEqual([...new Set(commitShas)], [MERGE_SHA], 'the binding reads only the merge commit');
});

test('body edited after merge, UAT replay (#3088 review): the same binding, so #3083 is never moved to In UAT or reopened', async (t) => {
  silenceCoordination(t);
  const { io, calls } = makeIo({
    commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', [2981, 3083]),
    prBody: 'Refs #3083',
    prTitle: 'Edited after merge (#3083)',
  });
  await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.ok(calls.includes('reopen:2981'));
  assert.equal(calls.some((c) => c.endsWith(':3083')), false, 'the edited body and title do not move #3083');
});

test('body edited so the body names only #3083 (#3088 review): the merge-time title still delivers #2981, which the PR no longer names, so nothing is written', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo({ commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', []), prBody: 'Refs #3083' });
  const result = await handleMergedPr(mergeArgs('Refs #3083', io, 3084));

  assert.equal(result.outcome, 'ambiguous_delivery_binding');
  assert.match(result.reason, /names #2981, which the PR does not reference/);
  assert.deepEqual(mutationsOf(calls), [], 'the edited body cannot move delivery to #3083');
});

test('UAT with a different workflow SHA that references #3083 (#3088 review): the PR merge SHA binds, #3083 is untouched', async (t) => {
  silenceCoordination(t);
  const { io, calls, commitShas } = makeIo({
    commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', [2981, 3083]),
    prBody: 'Refs #2981\nRefs #3083',
    deployCommit: 'c'.repeat(40),
    compare: 'ahead',
  });
  const result = await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.ok(calls.includes('reopen:2981'));
  assert.equal(calls.some((c) => c.endsWith(':3083')), false);
  assert.equal(result.results.find((r) => r.issueNumber === 3083).status, 'skipped-contextual');
  assert.ok(!commitShas.includes(WORKFLOW_SHA), 'the workflow head SHA is never read as the binding');
});

test('UAT deploy that does not contain the PR merge (#3088 review): the workflow SHA cannot prove delivery, so nothing is written', async (t) => {
  silenceCoordination(t);
  const { io, calls } = makeIo({
    commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', [2981, 3083]),
    prBody: 'Refs #2981\nRefs #3083',
    deployCommit: 'c'.repeat(40),
    compare: 'diverged',
  });
  const result = await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.deepEqual(mutationsOf(calls), []);
  assert.match(result.reason, /does not contain the PR merge commit/);
});

test('UAT with no resolvable deploy commit: fail closed, no lifecycle write', async (t) => {
  silenceCoordination(t);
  const { io, calls } = makeIo({ commitMessage: squash('Roll out (#2981) (#3084)', [2981, 3083]), prBody: 'Refs #2981\nRefs #3083' });
  io.resolveDeployCommit = async () => null;
  await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.deepEqual(mutationsOf(calls), []);
});

test('UAT with no PR merge commit: no binding, fail closed', async (t) => {
  silenceCoordination(t);
  const { io, calls } = makeIo({ commitMessage: squash('Roll out (#2981)', [2981]), prBody: 'Refs #2981' });
  io.fetchPullRequest = async () => ({ merge_commit_sha: null, title: '', body: 'Refs #2981' });
  await handleUatWorkflowResult(uatArgs(io, 'success'));

  assert.deepEqual(mutationsOf(calls), []);
});

test('merge commit unreadable with several references: fail closed on the merge handler and the UAT handler', async (t) => {
  captureQueue(t);
  silenceCoordination(t);
  const merge = makeIo({ commitMessage: undefined, prBody: 'Refs #2800\nRefs #2801' });
  const mergeResult = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2801', merge.io, 3084));
  assert.equal(mergeResult.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(merge.calls), []);

  const uat = makeIo({ commitMessage: undefined, prBody: 'Refs #2800\nRefs #2801' });
  await handleUatWorkflowResult(uatArgs(uat.io, 'success'));
  assert.deepEqual(mutationsOf(uat.calls), []);
});

test('UAT regression with project configuration (#3088 review): primary gets its Stage write, contextual gets nothing', async (t) => {
  silenceCoordination(t);
  const { io, calls } = makeIo({
    commitMessage: squash('Roll out compact Care-first (#2981) (#3084)', [2981, 3083]),
    prBody: 'Refs #2981\nRefs #3083',
  });
  const args = { ...uatArgs(io, 'success'), projectsPat: 'pat', projectId: 'proj', statusFieldId: 'field' };
  await handleUatWorkflowResult(args);

  assert.ok(calls.includes('stage:2981'), 'primary receives its Stage transition');
  assert.deepEqual(calls.filter((c) => c.endsWith(':3083')), [], 'contextual issue gets no Stage, reopen, label or comment');
});

test('one reference and no title issue (#3088, owner choice: fail closed): nothing is written on either handler', async (t) => {
  const saved = captureQueue(t);
  silenceCoordination(t);
  const merge = makeIo({ commitMessage: squash('Roll out compact Care-first', [2981]), prBody: 'Refs #2981' });
  const mergeResult = await handleMergedPr(mergeArgs('Refs #2981', merge.io, 3084));
  assert.equal(mergeResult.outcome, 'ambiguous_delivery_binding');
  assert.deepEqual(mutationsOf(merge.calls), []);
  assert.equal(saved.length, 1, 'UAT enqueue still runs');

  const uat = makeIo({ commitMessage: squash('Roll out compact Care-first', [2981]), prBody: 'Refs #2981' });
  await handleUatWorkflowResult(uatArgs(uat.io, 'success'));
  assert.deepEqual(mutationsOf(uat.calls), []);
});

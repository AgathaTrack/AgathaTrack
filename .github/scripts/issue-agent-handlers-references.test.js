'use strict';

/**
 * GH-03c regression suite: typed reference resolution for merged-PR handlers (#2916 incident).
 *
 * Kept separate from issue-agent-handlers.test.js, which is allowlisted at its current line count.
 * Uses the production entry points (handleMergedPr, handleUatWorkflowResult, resolveReference) and
 * representative GitHub REST responses. No network: fetch is injected, lifecycle writes are recorded.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  handleMergedPr,
  handleUatWorkflowResult,
} = require('./issue-agent-handlers');
const {
  resolveReference,
  ReferenceResolutionError,
} = require('./issue-agent-handlers-shared');
const { shouldWakeFromEvent } = require('../../scripts/issue_pipeline_v2_event_wake');

const OWNER = 'KanopeeKa';
const REPO = 'AgathaTrack';
// The PR's own merge commit on main; the UAT deploy in these tests is that commit.
const MERGE_SHA = 'b'.repeat(40);
const REPO_FULL_NAME = `${OWNER}/${REPO}`;

// ---------- fixtures -------------------------------------------------------

function jsonResponse(status, body) {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function issueObject(number, { pull = false } = {}) {
  const base = { number, title: `Item ${number}`, state: 'open', body: 'DoD ✓' };
  return pull ? { ...base, pull_request: { url: `https://api.github.com/repos/x/y/pulls/${number}` } } : base;
}

/** Ticket fixture as read by fetchIssue (GraphQL shape used by the handler). */
function ticket(number, extra = {}) {
  return {
    id: `I_${number}`,
    number,
    title: `Ticket ${number}`,
    body: 'DoD ✓',
    labels: { nodes: [] },
    assignees: { nodes: [] },
    projectItems: { nodes: [] },
    ...extra,
  };
}

/**
 * Injected handler io. `kinds` maps a number to a typed kind (default 'issue'); `failResolve` maps a
 * number to an error thrown by resolveReference; `calls` records every lifecycle write and read by
 * issue, so tests can assert "no mutation started".
 */
function makeIo({ kinds = {}, failResolve = {}, mayMain = true, failMutation = null, owned = [] } = {}) {
  const calls = [];
  const io = {
    resolveReference: async ({ number }) => {
      calls.push(`resolve:${number}`);
      if (failResolve[number]) throw failResolve[number];
      return { kind: kinds[number] || 'issue', number };
    },
    fetchIssue: async (_o, _r, number) => {
      calls.push(`fetch:${number}`);
      // Production GraphQL behaviour for `repository.issue(number:)` on a pull request (#2916).
      if (kinds[number] === 'pull_request') {
        throw new Error(`GraphQL request failed: Could not resolve to an Issue with the number of ${number}.`);
      }
      return ticket(number, owned.includes(number) ? { labels: { nodes: [{ name: 'pipeline-beta' }] } } : {});
    },
    setLabels: async (_o, _r, number) => {
      calls.push(`labels:${number}`);
      if (failMutation) throw failMutation;
    },
    reopenIssue: async (_o, _r, number) => {
      calls.push(`reopen:${number}`);
    },
    setIssueStage: async ({ issueNumber }) => {
      calls.push(`stage:${issueNumber}`);
    },
    upsertMarkerComment: async ({ issueNumber }) => {
      calls.push(`comment:${issueNumber}`);
    },
    mayEnterInMain: async () => mayMain,
    umbrellaClear: async () => true,
    readIssueOrgStage: async () => ({ stage: 'In Main', fields: {} }),
    // Immutable merge commit (#3088 review): the squash message is the subject plus the PR body given to
    // mergeArgs (both as they were at merge). Tests may set io.commitMessage to model a later edit.
    fetchCommitMessage: async () => io.commitMessage ?? `${io.commitSubject || ''}\n\n${io.prBody || ''}`,
    kinds,
    fetchPullRequest: async () => ({ merge_commit_sha: MERGE_SHA, body: io.prBody || '' }),
    resolveDeployCommit: async () => MERGE_SHA,
    compareCommits: async () => ({ status: 'ahead' }),
  };
  return { io, calls };
}

/** Captures the UAT queue enqueue input (attribution) without touching the coordination issue. */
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

function mergeArgs(prBody, io, prNumber = 2916) {
  io.prBody = prBody;
  const first = [...prBody.matchAll(/refs\s+#(\d+)/gi)].map((m) => Number(m[1])).find((n) => (io.kinds?.[n] || 'issue') === 'issue'); io.commitSubject ??= first ? `Change (#${first})` : 'Change';
  return {
    owner: OWNER,
    repo: REPO,
    prNumber,
    prBody,
    mergeSha: MERGE_SHA,
    token: 'test-token',
    botToken: null,
    projectsPat: null,
    projectId: null,
    statusFieldId: null,
    io,
  };
}

const MUTATIONS = /^(labels|reopen|stage|comment):/;
const mutationsOf = (calls) => calls.filter((c) => MUTATIONS.test(c));

// ---------- 1. resolveReference: typed kinds from REST responses -----------

test('resolveReference: an issue number resolves to kind issue', async () => {
  const fetchFn = async () => jsonResponse(200, issueObject(2800));
  assert.deepEqual(await resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 't', fetchFn }), {
    kind: 'issue',
    number: 2800,
  });
});

test('resolveReference: the #2916 incident shape (Refs #2913, a pull request) resolves to kind pull_request', async () => {
  const fetchFn = async () => jsonResponse(200, issueObject(2913, { pull: true }));
  const ref = await resolveReference({ owner: OWNER, repo: REPO, number: 2913, token: 't', fetchFn });
  assert.equal(ref.kind, 'pull_request');
});

test('resolveReference: 404 with a readable repository is a conclusive not_found', async () => {
  const fetchFn = async (url) =>
    url.endsWith('/issues/9999') ? jsonResponse(404, { message: 'Not Found' }) : jsonResponse(200, { full_name: 'x' });
  const ref = await resolveReference({ owner: OWNER, repo: REPO, number: 9999, token: 't', fetchFn });
  assert.equal(ref.kind, 'not_found');
});

test('resolveReference: 404 with an unreadable repository is NOT treated as not_found (visibility gap)', async () => {
  const fetchFn = async (url) =>
    url.endsWith('/issues/9999') ? jsonResponse(404, {}) : jsonResponse(403, { message: 'forbidden' });
  await assert.rejects(
    resolveReference({ owner: OWNER, repo: REPO, number: 9999, token: 't', fetchFn }),
    (error) => error instanceof ReferenceResolutionError && error.classification === 'permission',
  );
});

test('resolveReference: a 404 on the repository itself is a permission failure, not not_found', async () => {
  const fetchFn = async (url) =>
    url.endsWith('/issues/9999') ? jsonResponse(404, {}) : jsonResponse(404, { message: 'Not Found' });
  await assert.rejects(
    resolveReference({ owner: OWNER, repo: REPO, number: 9999, token: 't', fetchFn }),
    (error) => error.classification === 'permission' && error.status === 404,
  );
});

test('resolveReference: 401 is an authentication failure, not an invalid reference', async () => {
  const fetchFn = async () => jsonResponse(401, { message: 'Bad credentials' });
  await assert.rejects(
    resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 'bad', fetchFn }),
    (error) => error.classification === 'authentication' && error.status === 401,
  );
});

test('resolveReference: 403 without an exhausted rate limit is a permission failure', async () => {
  const fetchFn = async () => jsonResponse(403, { message: 'Resource not accessible' });
  await assert.rejects(
    resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 't', fetchFn }),
    (error) => error.classification === 'permission',
  );
});

test('resolveReference: 403 with an exhausted rate limit and 429/5xx are transient', async () => {
  const limited = async () =>
    new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
  await assert.rejects(
    resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 't', fetchFn: limited }),
    (error) => error.classification === 'transient',
  );
  for (const status of [429, 502, 503]) {
    const fetchFn = async () => jsonResponse(status, {});
    await assert.rejects(
      resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 't', fetchFn }),
      (error) => error.classification === 'transient' && error.status === status,
      `HTTP ${status}`,
    );
  }
});

test('resolveReference: a network error is transient and explicit', async () => {
  const fetchFn = async () => {
    throw new TypeError('fetch failed');
  };
  await assert.rejects(
    resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 't', fetchFn }),
    (error) => error.classification === 'transient' && /fetch failed/.test(error.message),
  );
});

test('resolveReference: a malformed or mismatched 200 body is an explicit malformed failure', async () => {
  const notJson = async () => new Response('<html>oops</html>', { status: 200 });
  const mismatched = async () => jsonResponse(200, issueObject(7777));
  for (const fetchFn of [notJson, mismatched]) {
    await assert.rejects(
      resolveReference({ owner: OWNER, repo: REPO, number: 2800, token: 't', fetchFn }),
      (error) => error.classification === 'malformed',
    );
  }
});

// ---------- 2. handler: valid, PR, mixed, duplicate and empty reference sets ----

test('valid linked issue: existing lifecycle runs unchanged and attribution is the issue', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo();
  const result = await handleMergedPr(mergeArgs('Refs #2800', io));

  assert.deepEqual(mutationsOf(calls), ['labels:2800', 'reopen:2800', 'comment:2800']);
  assert.equal(result.outcome, 'issue_processed');
  assert.equal(result.results[0].status, 'In Main');
  assert.equal(saved[0].enqueuedBy, 'issue-2800');
});

test('the #2916 incident shape: Refs #2913 (a PR) is a controlled skip, the run does not fail', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo({ kinds: { 2913: 'pull_request' } });
  const result = await handleMergedPr(mergeArgs('Refs #2913', io));

  assert.equal(result.skipped, true);
  assert.equal(result.outcome, 'no_eligible_issue');
  assert.deepEqual(mutationsOf(calls), []);
  assert.equal(calls.includes('fetch:2913'), false, 'a PR is never read as an issue');
  assert.deepEqual(result.references, [{ number: 2913, kind: 'pull_request', outcome: 'reference_is_pull_request' }]);
  assert.equal(saved[0].enqueuedBy, 'pr-2916');
});

test('PR reference before a valid issue: the valid issue is still processed', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo({ kinds: { 2913: 'pull_request' } });
  const result = await handleMergedPr(mergeArgs('Refs #2913\nRefs #2800', io));

  assert.equal(result.outcome, 'issue_processed');
  assert.deepEqual(mutationsOf(calls), ['labels:2800', 'reopen:2800', 'comment:2800']);
  assert.equal(saved[0].enqueuedBy, 'issue-2800');
});

test('PR reference after a valid issue: the same outcome as the reverse order', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo({ kinds: { 2913: 'pull_request' } });
  const result = await handleMergedPr(mergeArgs('Refs #2800\nRefs #2913', io));

  assert.equal(result.outcome, 'issue_processed');
  assert.deepEqual(mutationsOf(calls), ['labels:2800', 'reopen:2800', 'comment:2800']);
  assert.equal(saved[0].enqueuedBy, 'issue-2800');
});

test('PR-only reference set: controlled no-op, no lifecycle write, attribution pr-N', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo({ kinds: { 2913: 'pull_request', 2914: 'pull_request' } });
  const result = await handleMergedPr(mergeArgs('Refs #2913\nFixes #2914', io));

  assert.equal(result.skipped, true);
  assert.equal(result.outcome, 'no_eligible_issue');
  assert.deepEqual(mutationsOf(calls), []);
  assert.equal(saved[0].enqueuedBy, 'pr-2916');
});

test('no reference: controlled no-op with outcome no_issue_reference; UAT enqueue still runs', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo();
  const result = await handleMergedPr(mergeArgs('Docs only, no linked issue', io));

  assert.equal(result.skipped, true);
  assert.equal(result.outcome, 'no_issue_reference');
  assert.deepEqual(calls, []);
  assert.equal(saved.length, 1, 'release validation is not suppressed without an issue');
  assert.equal(saved[0].enqueuedBy, 'pr-2916');
});

test('conclusively nonexistent reference: controlled skip with reference_not_found, valid issue still processed', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo({ kinds: { 9999: 'not_found' } });
  const result = await handleMergedPr(mergeArgs('Refs #9999\nRefs #2800', io));

  assert.equal(result.outcome, 'issue_processed');
  assert.deepEqual(mutationsOf(calls), ['labels:2800', 'reopen:2800', 'comment:2800']);
  assert.deepEqual(result.references.find((r) => r.number === 9999).outcome, 'reference_not_found');
});

test('multiple valid issues, title names one: only the titled issue is processed, once; the rest are contextual', async (t) => {
  const saved = captureQueue(t);
  const { io, calls } = makeIo();
  io.commitSubject = 'Roll out compact Care-first (#2800)';
  const result = await handleMergedPr(mergeArgs('Refs #2800, Fixes #2801, closes #2800', io));

  assert.equal(result.outcome, 'issue_processed');
  assert.deepEqual(mutationsOf(calls), ['labels:2800', 'reopen:2800', 'comment:2800']);
  assert.equal(result.references.find((r) => r.number === 2801).outcome, 'reference_contextual');
  assert.equal(saved[0].enqueuedBy, 'issue-2800', 'attribution lists the delivering issue only (#3092 candidates)');
});

test('a v2-owned valid issue is ineligible: no lifecycle write, no premature Stage', async (t) => {
  captureQueue(t);
  const prior = { ISSUE_PIPELINE_V2: process.env.ISSUE_PIPELINE_V2, ISSUE_PIPELINE_V2_LABEL: process.env.ISSUE_PIPELINE_V2_LABEL };
  process.env.ISSUE_PIPELINE_V2 = 'on';
  process.env.ISSUE_PIPELINE_V2_LABEL = 'pipeline-beta';
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const { io, calls } = makeIo({ owned: [2335] });
  const result = await handleMergedPr(mergeArgs('Refs #2335', io));

  assert.deepEqual(mutationsOf(calls), []);
  assert.equal(result.outcome, 'no_eligible_issue');
  assert.equal(result.results[0].status, 'skipped-v2-owned');
});

test('a valid issue whose DoD or open-PR gate is not met: no In Main Stage write', async (t) => {
  captureQueue(t);
  const { io, calls } = makeIo({ mayMain: false });
  io.setIssueStage = async ({ issueNumber }) => calls.push(`stage:${issueNumber}`);
  const result = await handleMergedPr({ ...mergeArgs('Refs #2800', io), projectsPat: 'pat', projectId: 'p', statusFieldId: 's' });

  assert.equal(result.results[0].status, 'In progress');
  assert.equal(calls.some((c) => c.startsWith('stage:')), false);
});

// ---------- 3. failures: visible, and before any lifecycle write -----------

test('unexpected resolution failure after an earlier valid reference: no lifecycle mutation has started', async (t) => {
  const saved = captureQueue(t);
  const failure = new ReferenceResolutionError('resolving #2999 failed with HTTP 403', {
    classification: 'permission',
    status: 403,
    number: 2999,
  });
  const { io, calls } = makeIo({ failResolve: { 2999: failure } });

  await assert.rejects(handleMergedPr(mergeArgs('Refs #2800\nRefs #2999', io)), (error) => error === failure);
  assert.deepEqual(mutationsOf(calls), [], 'validation is complete before the first write');
  assert.equal(saved[0].enqueuedBy, 'pr-2916', 'UAT enqueue is kept, attributed to the PR');
});

test('permission and authentication failures are raised, never converted into a skip', async (t) => {
  captureQueue(t);
  for (const classification of ['permission', 'authentication']) {
    const { io } = makeIo({
      failResolve: { 2800: new ReferenceResolutionError('denied', { classification, status: 403, number: 2800 }) },
    });
    await assert.rejects(handleMergedPr(mergeArgs('Refs #2800', io)), (error) => error.classification === classification);
  }
});

test('unexpected mutation failure is not concealed: the handler rejects and the run stays red', async (t) => {
  captureQueue(t);
  const { io } = makeIo({ failMutation: new Error('labels API 500') });
  await assert.rejects(handleMergedPr(mergeArgs('Refs #2800', io)), /labels API 500/);
});

// ---------- 4. repeated execution -----------------------------------------

test('repeated handler execution with the same body issues the same writes (idempotent inputs)', async (t) => {
  captureQueue(t);
  const first = makeIo();
  const second = makeIo();
  await handleMergedPr(mergeArgs('Refs #2800\nRefs #2800', first.io));
  await handleMergedPr(mergeArgs('Refs #2800\nRefs #2800', second.io));
  assert.deepEqual(mutationsOf(first.calls), mutationsOf(second.calls));
  assert.equal(mutationsOf(first.calls).filter((c) => c === 'reopen:2800').length, 1, 'duplicate refs do not double-reopen');
});

// ---------- 5. UAT attribution and the no-issue UAT path -------------------

test('UAT workflow result for a PR-only body: the no-issue path still runs (no lifecycle write)', async (t) => {
  stubSyncDeployResult(t);
  const prior = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  t.after(() => {
    if (prior !== undefined) process.env.UAT_COORDINATION_ISSUE = prior;
  });
  const { io, calls } = makeIo({ kinds: { 2913: 'pull_request' } });
  io.prBody = 'Refs #2913';

  const result = await handleUatWorkflowResult({
    owner: OWNER,
    repo: REPO,
    deployRef: 'uat-261111-2916',
    conclusion: 'success',
    workflowUrl: 'https://example.invalid/run/1',
    token: 'test-token',
    projectsPat: null,
    projectId: null,
    statusFieldId: null,
    io,
  });

  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'no eligible linked issues');
  assert.deepEqual(mutationsOf(calls), []);
});

test('UAT workflow result for a mixed body: only the resolved valid issue is notified', async (t) => {
  stubSyncDeployResult(t);
  const { io, calls } = makeIo({ kinds: { 2913: 'pull_request' } });
  io.prBody = 'Refs #2913\nRefs #2800';

  const result = await handleUatWorkflowResult({
    owner: OWNER,
    repo: REPO,
    deployRef: 'uat-261111-2916',
    conclusion: 'success',
    workflowUrl: 'https://example.invalid/run/1',
    token: 'test-token',
    projectsPat: null,
    projectId: null,
    statusFieldId: null,
    io,
  });

  assert.equal(result.results[0].issueNumber, 2800);
  assert.equal(calls.some((c) => c.includes('2913') && MUTATIONS.test(c)), false);
});

function stubSyncDeployResult(t) {
  const mod = require('../../scripts/lib/uat_queue_apply');
  const original = mod.syncDeployResult;
  mod.syncDeployResult = async () => ({ skipped: true, reason: 'test' });
  t.after(() => {
    mod.syncDeployResult = original;
  });
}

// ---------- 6. GH-03b wake compatibility -----------------------------------

test('GH-03b compatibility: a controlled no-op resolves (green run); the merged-PR wake is the merge handler completion', async (t) => {
  captureQueue(t);
  const { io } = makeIo({ kinds: { 2913: 'pull_request' } });
  const result = await handleMergedPr(mergeArgs('Refs #2913', io));
  assert.equal(result.skipped, true, 'no-op returns normally; it does not fail the merge-handler step');

  // PIPE-V2-D-WAKE-001: the pipeline wakes on the handler's completion, not on pull_request.
  const handlerRun = shouldWakeFromEvent({
    eventName: 'workflow_run',
    payload: {
      action: 'completed',
      repository: { full_name: REPO_FULL_NAME },
      workflow_run: {
        name: 'Agent PR merge handler',
        path: '.github/workflows/issue-agent-pr-merge.yml',
        event: 'workflow_dispatch',
        head_branch: 'main',
        conclusion: 'success',
        repository: { full_name: REPO_FULL_NAME },
        head_repository: { full_name: REPO_FULL_NAME },
      },
    },
    engineLogins: [],
    agentActsAs: [],
    repository: REPO_FULL_NAME,
  });
  assert.equal(handlerRun.proceed, true, 'a successful merge-handler run reconciles the board');
  assert.equal(handlerRun.reason, 'merge-handler-success');

  const directPr = shouldWakeFromEvent({
    eventName: 'pull_request',
    payload: { pull_request: { merged: true } },
    engineLogins: [],
    agentActsAs: [],
  });
  assert.equal(directPr.proceed, false, 'a direct pull_request wake is retired');
  assert.equal(directPr.reason, 'pr-event-retired');
});

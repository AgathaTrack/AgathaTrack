'use strict';

/**
 * GH-04a regression tests for the Auto Babysit launch decision (.github/scripts/auto_babysit_run.js).
 * Entry point: runAutoBabysit with GitHub-shaped `pull_request` and `workflow_dispatch` events and an in-memory API.
 * Run: node --test .github/scripts/auto_babysit_run.test.js
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  runAutoBabysit,
  findExistingOwner,
  dryRunArgs,
  parseBabysitOutcome,
  RUN_MARKER_FRESH_MS,
} = require('./auto_babysit_run');
const { loadConfig } = require('../../scripts/issue_pipeline_v2_config');
const { AUTO_BABYSIT_LABEL, VISIBILITY_MARKER } = require('../../scripts/lib/auto_babysit_scope');

const REPO = 'AgathaTrack/AgathaTrack';
const PR = 2900;
const ISSUE = 2800;
const NOW = Date.parse('2026-12-02T12:00:00Z');
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

/** Shape of GET /repos/{o}/{r}/pulls/{n} (fields the decision reads). */
function pullFixture(over = {}) {
  return {
    number: PR,
    state: 'open',
    merged: false,
    merged_at: null,
    draft: false,
    labels: [{ name: AUTO_BABYSIT_LABEL }],
    title: 'feat: example change',
    body: `Summary\n\nRefs #${ISSUE}`,
    user: { login: 'pawpet-claude' },
    head: { ref: 'cursor/example-change', sha: SHA_A, repo: { full_name: REPO } },
    base: { ref: 'main', repo: { full_name: REPO } },
    ...over,
  };
}

/** Real `pull_request` webhook payload shape (workflow runs are relayed from this). */
function pullRequestEvent(pull = pullFixture()) {
  return { action: 'synchronize', number: pull.number, pull_request: pull };
}

/** Real `workflow_dispatch` payload shape: every input arrives as a string. */
function dispatchEvent({ headSha = SHA_A, diagnostic = 'false' } = {}) {
  return { inputs: { pr_number: String(PR), head_sha: headSha, diagnostic_dry_run: diagnostic } };
}

function env(over = {}) {
  return { GITHUB_REPOSITORY: REPO, AUTO_BABYSIT_LIVE: 'on', PR_NUMBER: String(PR), ...over };
}

function leaseComment({ at, login = 'pawpet-bot' }) {
  return {
    id: 1,
    user: { login },
    body: `<!-- v2:ship lease=run-1 at=${new Date(at).toISOString()} -->`,
    created_at: new Date(at).toISOString(),
    updated_at: new Date(at).toISOString(),
  };
}

function runMarkerComment({ updatedAt, status = 'running' }) {
  const marker = JSON.stringify({ runId: 'bc-run-9', status, agentId: 'claude' });
  return {
    id: 2,
    user: { login: 'pawpet-bot' },
    body: `<!-- cursor-agent-run: ${marker} -->`,
    created_at: new Date(updatedAt).toISOString(),
    updated_at: new Date(updatedAt).toISOString(),
  };
}

/**
 * In-memory GitHub adapter with the same method names as createGitHubApi(). `pulls` is served in order (the last
 * entry repeats), so a test can make the head move between the evaluation and the pre-launch re-check.
 */
function makeApi(over = {}) {
  const state = {
    pulls: [pullFixture()],
    issue: { number: ISSUE, labels: [] },
    issueComments: [],
    prComments: [],
    mergeLeaseHolders: [],
    linkedPrs: [],
    ...over,
  };
  const calls = [];
  let pullReads = 0;
  const api = {
    calls,
    created: [],
    labelCalls: [],
    async getPull(number) {
      calls.push(['getPull', number]);
      const idx = Math.min(pullReads, state.pulls.length - 1);
      pullReads += 1;
      const next = state.pulls[idx];
      if (next instanceof Error) throw next;
      return next;
    },
    async getIssue(number) {
      calls.push(['getIssue', number]);
      return state.issue;
    },
    async listComments(number) {
      calls.push(['listComments', number]);
      return number === PR ? state.prComments : state.issueComments;
    },
    async createComment(number, body) {
      calls.push(['createComment', number]);
      api.created.push({ number, body });
      if (number === PR) state.prComments.push({ id: 900 + state.prComments.length, body, user: { login: 'pawpet-bot' } });
      return {};
    },
    async setLabels(number, add, remove) {
      calls.push(['setLabels', number]);
      api.labelCalls.push({ number, add, remove });
    },
    async listMergeLeaseHolders() {
      calls.push(['listMergeLeaseHolders']);
      return state.mergeLeaseHolders;
    },
    async listLinkedPrs(number) {
      calls.push(['listLinkedPrs', number]);
      return { prs: state.linkedPrs };
    },
  };
  return api;
}

/** Harness: fake launch and dry-run so a test can count what the decision would have started. */
function harness() {
  const launched = [];
  const dryRuns = [];
  const logs = [];
  return {
    launched,
    dryRuns,
    logs,
    launchAgent: async (args) => {
      launched.push(args);
      return { runId: `run-${launched.length}`, agentUrl: null };
    },
    runDryRun: (repoRoot, prNumber) => {
      dryRuns.push({ repoRoot, prNumber });
      return { lines: ['dry-run output'], outcome: { outcome: 'dry_run', pr: prNumber } };
    },
    log: (record) => logs.push(record),
  };
}

function run({ api, h, event = pullRequestEvent(), env: envOver = env(), now = NOW, ...rest }) {
  return runAutoBabysit({
    env: envOver,
    event,
    api,
    token: 'test-token',
    repoRoot: '/nonexistent-repo-root',
    runDryRun: h.runDryRun,
    launchAgent: h.launchAgent,
    loadConfigFn: () => loadConfig(),
    now,
    log: h.log,
    ...rest,
  });
}

test('1. Labeled PR without an eligible linked issue: reason is logged without a comment', async () => {
  const api = makeApi({ pulls: [pullFixture({ body: 'No issue reference here.' })] });
  const h = harness();
  const record = await run({ api, h });
  assert.equal(record.outcome, 'ineligible');
  assert.equal(h.dryRuns.length, 0, 'universal babysit must not run automatically');
  assert.equal(h.launched.length, 0);
  assert.equal(api.created.length, 0);
  assert.match(record.reasons.join(' '), /No single `Refs #n`/);
  assert.equal(api.calls.some(([name]) => name === 'getIssue'), false, 'no issue lookup without a linked issue');
});

test('2. Multiple linked issues: ineligible, nothing launched', async () => {
  const api = makeApi({ pulls: [pullFixture({ body: `Refs #${ISSUE}\nRefs #2801` })] });
  const h = harness();
  const record = await run({ api, h });
  assert.equal(record.outcome, 'ineligible');
  assert.match(record.reasons.join('\n'), /Multiple linked issues \(2800, 2801\)/);
  assert.equal(h.launched.length, 0);
  assert.equal(h.dryRuns.length, 0);
});

test('3. Active pipeline driver (busy issue): competing launch suppressed, no label churn', async () => {
  const api = makeApi({ issue: { number: ISSUE, labels: [{ name: 'busy' }] } });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent() });
  assert.equal(record.outcome, 'active_driver');
  assert.equal(record.driver, 'busy');
  assert.equal(h.launched.length, 0);
  assert.equal(api.labelCalls.length, 0);
});

test('4. Fresh ship lease: competing fallback suppressed', async () => {
  const api = makeApi({
    issueComments: [leaseComment({ at: NOW - 30 * 60 * 1000 })],
  });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent() });
  assert.equal(record.outcome, 'ownership_wait');
  assert.equal(record.driver, 'v2:ship');
  assert.equal(h.launched.length, 0);
});

test('5. Active execute-plan PR: ordinary babysit does not take ownership', async () => {
  const byLabel = makeApi({ issue: { number: ISSUE, labels: [{ name: 'execute-plan' }] } });
  const h1 = harness();
  assert.equal((await run({ api: byLabel, h: h1, event: dispatchEvent() })).outcome, 'active_driver');
  assert.equal(h1.launched.length, 0);

  const byBranch = makeApi({
    pulls: [pullFixture({ head: { ref: 'cursor/household-cleanup-609f-p2', sha: SHA_A, repo: { full_name: REPO } } })],
  });
  const h2 = harness();
  const record = await run({ api: byBranch, h: h2, event: dispatchEvent() });
  assert.equal(record.outcome, 'active_driver');
  assert.equal(record.driver, 'programme');
  assert.equal(h2.launched.length, 0);
});

test('6. Closed or merged PR: no remediation, no comment, no dry-run', async () => {
  for (const pull of [
    pullFixture({ state: 'closed', merged: false }),
    pullFixture({ state: 'closed', merged: true, merged_at: '2026-12-02T11:00:00Z' }),
  ]) {
    const api = makeApi({ pulls: [pull] });
    const h = harness();
    const record = await run({ api, h, event: pullRequestEvent(pull) });
    assert.equal(record.outcome, 'obsolete_pr');
    assert.equal(api.created.length, 0);
    assert.equal(h.launched.length, 0);
    assert.equal(h.dryRuns.length, 0);
  }
});

test('7a. Superseded revision: event head is no longer the live head', async () => {
  const api = makeApi({ pulls: [pullFixture({ head: { ref: 'cursor/example-change', sha: SHA_B, repo: { full_name: REPO } } })] });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent({ headSha: SHA_A }) });
  assert.equal(record.outcome, 'superseded_revision');
  assert.equal(h.launched.length, 0);
  assert.equal(api.created.length, 0);
});

test('7b. Superseded revision: head moves between evaluation and launch', async () => {
  const moved = pullFixture({ head: { ref: 'cursor/example-change', sha: SHA_B, repo: { full_name: REPO } } });
  const api = makeApi({ pulls: [pullFixture(), moved] });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent() });
  assert.equal(record.outcome, 'superseded_revision');
  assert.equal(h.launched.length, 0, 'obsolete remediation must not launch');
});

test('10. Legitimate handoff: cleared busy label, expired lease and stale run marker all leave recovery open', async () => {
  const api = makeApi({
    issue: { number: ISSUE, labels: [] },
    issueComments: [
      leaseComment({ at: NOW - 3 * 60 * 60 * 1000 }),
      runMarkerComment({ updatedAt: NOW - 3 * 60 * 60 * 1000 }),
    ],
  });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent() });
  assert.equal(record.outcome, 'eligible');
  assert.equal(record.dispatched, true);
  assert.equal(h.launched.length, 1);
  assert.equal(h.launched[0].purpose, 'babysit');
  assert.deepEqual(api.labelCalls[0], { number: ISSUE, add: ['busy'], remove: [] });
});

test('10b. A fresh active run marker owns the issue; once its window lapses, recovery is allowed', () => {
  const fresh = findExistingOwner({
    pull: pullFixture(),
    issue: { labels: [] },
    comments: [runMarkerComment({ updatedAt: NOW - (RUN_MARKER_FRESH_MS - 60_000) })],
    now: NOW,
  });
  assert.equal(fresh.outcome, 'active_driver');
  assert.equal(fresh.driver, 'run bc-run-9');
  const lapsed = findExistingOwner({
    pull: pullFixture(),
    issue: { labels: [] },
    comments: [runMarkerComment({ updatedAt: NOW - (RUN_MARKER_FRESH_MS + 60_000) })],
    now: NOW,
  });
  assert.equal(lapsed, null);
});

test('11. Merge-lease contention: recorded as a wait, and this job never syncs or rebases', async () => {
  const api = makeApi({ mergeLeaseHolders: [{ number: 2950 }] });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent() });
  assert.equal(h.logs.find((entry) => entry.outcome === 'merge_lease_wait').holder, 2950);
  assert.equal(record.outcome, 'eligible');
  assert.equal(h.dryRuns.length, 0, 'the decision path runs no universal sync or rebase');
  assert.equal(
    api.created.some((comment) => /merge-lease/.test(comment.body)),
    false,
    'waiting on the slot is informational, not a PR comment',
  );
});

test('12. Unexpected API failure is a visible error, never a silent success', async () => {
  const h = harness();
  const failing = makeApi({ pulls: [new Error('HTTP 502 from pulls endpoint')] });
  await assert.rejects(run({ api: failing, h, event: dispatchEvent() }), /HTTP 502/);
  assert.equal(h.logs.length, 0, 'no outcome may be logged when the lookup failed');

  const lateFailure = makeApi({ issue: undefined });
  lateFailure.getIssue = async () => {
    throw new Error('HTTP 503 issue lookup');
  };
  await assert.rejects(run({ api: lateFailure, h: harness(), event: dispatchEvent() }), /HTTP 503/);
});

test('13. Explicitly requested dry-run is still available and posts its visibility report', async () => {
  const api = makeApi({ pulls: [pullFixture({ body: 'No issue here.', labels: [] })] });
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent({ diagnostic: 'true' }) });
  assert.equal(record.outcome, 'dry_run');
  assert.equal(h.dryRuns.length, 1);
  assert.equal(h.launched.length, 0);
  assert.equal(api.created.length, 1);
  assert.match(api.created[0].body, new RegExp(VISIBILITY_MARKER));
});

test('14. Merge-ready-only request grants no merge authority: launch purpose is babysit, dry-run never merges', async () => {
  const api = makeApi();
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent() });
  assert.equal(record.outcome, 'eligible');
  assert.equal(h.launched[0].purpose, 'babysit');
  assert.equal(h.launched[0].stage, 'babysit');
  assert.deepEqual(dryRunArgs(PR), ['--pr', String(PR), '--dry-run']);
  assert.equal(dryRunArgs(PR).includes('--merge'), false);
});

test('Unlabeled PRs skip issue lookups and comment I/O', async () => {
  const api = makeApi({ pulls: [pullFixture({ labels: [] })] });
  const h = harness();
  assert.equal((await run({ api, h })).outcome, 'ineligible');
  assert.deepEqual(api.calls, [['getPull', PR]]);
  assert.equal(h.launched.length, 0);
});

test('Label removal during evaluation cancels the launch before any writes', async () => {
  const api = makeApi({ pulls: [pullFixture(), pullFixture({ labels: [] })] });
  const h = harness();
  assert.equal((await run({ api, h })).outcome, 'ineligible');
  assert.equal(api.created.length, 0);
  assert.equal(api.labelCalls.length, 0);
  assert.equal(h.launched.length, 0);
});

test('Out-of-scope or disabled live flag: no launch, reason logged', async () => {
  const api = makeApi();
  const h = harness();
  const record = await run({ api, h, event: dispatchEvent(), env: env({ AUTO_BABYSIT_LIVE: 'off' }) });
  assert.equal(record.outcome, 'ineligible');
  assert.match(record.reasons.join('\n'), /AUTO_BABYSIT_LIVE/);
  assert.equal(h.launched.length, 0);
});

test('parseBabysitOutcome reads the last machine-readable line from universal_babysit output', () => {
  const output = [
    'Syncing with base branch...',
    'BABYSIT_OUTCOME {"outcome":"transient_failure","pr":2900,"sha":"x","class":"transient","attempts":3}',
    '',
  ].join('\n');
  assert.deepEqual(parseBabysitOutcome(output), {
    outcome: 'transient_failure',
    pr: 2900,
    sha: 'x',
    class: 'transient',
    attempts: 3,
  });
  assert.equal(parseBabysitOutcome('no outcome here'), null);
});

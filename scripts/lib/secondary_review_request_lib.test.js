'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  classifyCodexConnectorComment,
  reconcileCodexActuator,
  assessSecondaryActuatorLifecycle,
  STATES,
  SECONDARY_PHASE,
  parseStateMarker,
  MARKER_AUTHOR,
} = require('./secondary_review_request_lib');
const { buildStateCommentBody: primaryReviewStateBody } = require('./pr_review_request_lib');
const { run } = require('../secondary_review_request');

const accountFixture = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../fixtures/secondary_review/pr-2999/codex_account_connect_issue_comment.json'),
    'utf8',
  ),
);

test('classifyCodexConnectorComment detects account association error', () => {
  assert.equal(
    classifyCodexConnectorComment(accountFixture),
    'provider-authentication-or-account-association-unavailable',
  );
});

test('reconcile blocks when coverage metadata incomplete', () => {
  const head = 'dddddddddddddddddddddddddddddddddddddddd';
  const plan = reconcileCodexActuator({
    pull: { head: { sha: head } },
    issueComments: [],
    reviews: [],
    markerState: null,
    env: {},
  });
  assert.equal(plan.action, 'request');
});

test('reconcile waits when intent recorded and head unchanged', () => {
  const head = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  const plan = reconcileCodexActuator({
    pull: { head: { sha: head } },
    issueComments: [
      {
        body: `@codex review\n\n<!-- secondary-codex-request:v1 -->\n<!-- head:${head} -->`,
      },
    ],
    reviews: [],
    markerState: { state: STATES.CODEX_REQUESTED, head_sha: head },
    env: {},
  });
  assert.equal(plan.action, 'wait');
});

test('reconcile re-requests when intent recorded without trigger comment', () => {
  const head = 'ffffffffffffffffffffffffffffffffffffffff';
  const plan = reconcileCodexActuator({
    pull: { head: { sha: head } },
    issueComments: [],
    reviews: [],
    markerState: { state: STATES.CODEX_INTENT, head_sha: head },
    env: {},
  });
  assert.equal(plan.action, 'request');
  assert.equal(plan.reason, 'intent_without_trigger');
});

test('reconcile allows a third Codex round, then blocks a further new head', () => {
  const head = '1111111111111111111111111111111111111111';
  const planAfter = (round) => reconcileCodexActuator({
    pull: { head: { sha: head } },
    issueComments: [],
    reviews: [],
    markerState: { state: STATES.CODEX_COMPLETE, head_sha: '0'.repeat(40), round },
    env: {},
  });
  assert.deepEqual(planAfter(2), { action: 'request', reason: 'head_moved', round: 3 });
  assert.deepEqual(planAfter(3), { action: 'blocked', reason: 'review_round_budget_exhausted' });
});

test('Codex unavailable: waits out the cooldown, then asks again on the same head and round', () => {
  const head = '2222222222222222222222222222222222222222';
  const pull = { state: 'open', base: { ref: 'main' }, head: { ref: 'cursor/x', sha: head } };
  const at = (minAgo) => new Date(Date.now() - minAgo * 60_000).toISOString();
  const trigger = (created) => ({
    body: `@codex review\n<!-- secondary-codex-request:v1 -->\n<!-- head:${head} -->`, created_at: created,
  });
  const limit = {
    user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
    body: 'You have reached your Codex usage limits for code reviews.',
    created_at: at(89),
  };
  const plan = (requestedAt, comments) => reconcileCodexActuator({
    pull, issueComments: comments, reviews: [], env: {},
    markerState: { state: STATES.UNAVAILABLE, reason: 'provider-reported-limit', head_sha: head, requested_at: requestedAt, round: 2 },
  });
  const comments = [trigger(at(90)), limit];
  assert.equal(plan(at(30), comments).action, 'unavailable');
  assert.deepEqual(plan(at(90), comments), { action: 'request', reason: 'provider_retry', round: 2 });

  const lifecycle = (requestedAt) => assessSecondaryActuatorLifecycle({
    pull, env: {}, reviews: [],
    issueComments: [...comments, {
      user: { login: MARKER_AUTHOR },
      body: `<!-- secondary-review-request: ${JSON.stringify({ state: STATES.UNAVAILABLE, head_sha: head, requested_at: requestedAt })} -->`,
    }],
  });
  assert.equal(lifecycle(at(30)).recoveryRecommended, false);
  assert.equal(lifecycle(at(90)).recoveryRecommended, true);
  assert.equal(lifecycle(at(90)).mergeAllowed, false);

  // The old usage-limit notice does not count against the retry's newer trigger.
  const retried = reconcileCodexActuator({
    pull, reviews: [], env: {}, issueComments: [...comments, trigger(at(1))],
    markerState: { state: STATES.CODEX_REQUESTED, head_sha: head, requested_at: at(1), round: 2 },
  });
  assert.equal(retried.action, 'wait');
});

test('assessSecondaryActuatorLifecycle mode off is not required', () => {
  const life = assessSecondaryActuatorLifecycle({
    pull: { base: { ref: 'main' }, state: 'open' },
    env: { SECONDARY_REVIEW_MODE: 'off' },
  });
  assert.equal(life.phase, SECONDARY_PHASE.NOT_REQUIRED);
});

test('parseStateMarker trusts github-actions bot only', () => {
  const marker = { state: STATES.CODEX_REQUESTED, head_sha: 'a'.repeat(40) };
  const comments = [
    {
      id: 1,
      user: { login: 'KanopeeKa' },
      body: `<!-- secondary-review-request: ${JSON.stringify(marker)} -->`,
    },
    {
      id: 2,
      user: { login: MARKER_AUTHOR },
      body: `<!-- secondary-review-request: ${JSON.stringify(marker)} -->`,
    },
  ];
  const parsed = parseStateMarker(comments);
  assert.equal(parsed.commentId, 2);
  assert.equal(parsed.state.state, STATES.CODEX_REQUESTED);
});

/** Runs the real actuator (dry run) against a faked GitHub: `fetch` for REST, a `gh` stand-in for `collect`. */
async function runActuator({ copilot, resolved = true, requestedMinAgo = 60, ciGreen = true, threadsFail = false, pushDuringChecks = false, author = 'KanopeeKa', comments = [] }) {
  const slug = 'AgathaTrack/AgathaTrack';
  const sha = 'c'.repeat(40);
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
  const pull = {
    state: 'open',
    draft: false,
    created_at: ago(120),
    user: { login: author },
    base: { ref: 'main' },
    head: { ref: 'cursor/x-dev', sha },
    requested_reviewers: copilot === 'pending' ? [{ login: 'Copilot' }] : [],
  };
  const reviews = ['pending', 'absent'].includes(copilot) ? [] : [{
    user: { login: 'copilot-pull-request-reviewer[bot]' },
    submitted_at: ago(copilot === 'just-submitted' ? 1 : 30),
    commit_id: sha,
    body: '',
  }];
  const thread = {
    isResolved: resolved,
    comments: { nodes: [{ author: { login: 'copilot-pull-request-reviewer' }, body: 'Fix this', path: 'a.js', line: 1, url: 'u' }] },
  };
  const connection = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: reviews.length ? [thread] : [] };
  const checks = ['Analyze JavaScript', 'ci-gate / CI passed', 'execute-plan-scope'].map((name) => ({
    name, status: 'COMPLETED', conclusion: ciGreen ? 'SUCCESS' : 'FAILURE',
  }));
  const api = {
    [`/repos/${slug}/pulls/7`]: pull,
    [`/repos/${slug}/pulls/7/reviews`]: reviews,
    [`/repos/${slug}/pulls/7/comments`]: [],
    [`/repos/${slug}/issues/7/comments`]: comments,
    [`/repos/${slug}/issues/7/timeline`]: [
      { event: 'review_requested', created_at: ago(requestedMinAgo), requested_reviewer: { login: 'Copilot' } },
    ],
    [`/repos/${slug}/commits/${sha}/status`]: { statuses: [] },
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secondary-actuator-'));
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({
    api,
    threadsFail,
    pushDuringChecks,
    view: { headRefOid: sha, statusCheckRollup: checks },
    graphql: { data: { repository: { pullRequest: { reviewThreads: connection } } } },
  }));
  fs.writeFileSync(path.join(dir, 'gh'), `#!/usr/bin/env node
const cfg = JSON.parse(require('fs').readFileSync(${JSON.stringify(config)}, 'utf8'));
const args = process.argv.slice(2);
const out = (value) => process.stdout.write(JSON.stringify(value));
if (args[0] === '--version') process.stdout.write('gh version 0.0.0');
else if (args[0] === 'pr') out(cfg.view);
else if (args[1] === 'graphql') {
  if (cfg.pushDuringChecks) {
    cfg.view.headRefOid = 'd'.repeat(40);
    cfg.api['/repos/AgathaTrack/AgathaTrack/commits/' + cfg.view.headRefOid + '/status'] = { statuses: [] };
    require('fs').writeFileSync(${JSON.stringify(config)}, JSON.stringify(cfg));
  }
  if (cfg.threadsFail) { process.stderr.write('HTTP 500'); process.exit(1); }
  out(cfg.graphql);
} else {
  const data = cfg.api['/' + args.find((arg) => arg.startsWith('repos/'))];
  out(args.includes('--slurp') ? [data] : data);
}
`, { mode: 0o755 });

  const saved = { fetch: global.fetch, log: console.log, path: process.env.PATH, repo: process.env.GITHUB_REPOSITORY, mode: process.env.SECONDARY_REVIEW_MODE };
  const lines = [];
  global.fetch = async (url) => ({ ok: true, status: 200, json: async () => api[new URL(url).pathname] });
  console.log = (line) => lines.push(String(line));
  process.env.PATH = `${dir}${path.delimiter}${saved.path}`;
  process.env.GITHUB_REPOSITORY = slug;
  delete process.env.SECONDARY_REVIEW_MODE;
  try {
    await run({ repoSlug: slug, prNumber: 7, base: `/repos/${slug}`, token: 't', dryRun: true, stateCommentId: null });
  } finally {
    global.fetch = saved.fetch;
    console.log = saved.log;
    process.env.PATH = saved.path;
    for (const [key, value] of [['GITHUB_REPOSITORY', saved.repo], ['SECONDARY_REVIEW_MODE', saved.mode]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return lines.join('\n');
}

test('actuator requests Codex once Copilot is done and its threads are resolved', async () => {
  assert.match(await runActuator({ copilot: 'done' }), /would post Codex trigger/);
});

for (const [name, input, reason] of [
  ['Copilot threads are unresolved', { copilot: 'done', resolved: false }, /unresolved_review_threads/],
  ['Copilot is still reviewing', { copilot: 'pending', requestedMinAgo: 5 }, /primary_review_pending/],
  ['Copilot threads may still be publishing', { copilot: 'just-submitted' }, /copilot_quiescence/],
  ['a push lands while the primary review is checked', { copilot: 'done', pushDuringChecks: true }, /CI is not green for the current PR head/],
  ['CI is red', { copilot: 'done', ciGreen: false }, /CI is not green/],
]) {
  test(`actuator spends no Codex round while ${name}`, async () => {
    const output = await runActuator(input);
    assert.match(output, reason);
    assert.doesNotMatch(output, /would post Codex trigger|secondary state ->/);
  });
}

test('actuator proceeds when Copilot never answered within the wait timeout', async () => {
  assert.match(await runActuator({ copilot: 'pending', requestedMinAgo: 16 }), /would post Codex trigger/);
});

test('actuator proceeds on an agent PR once Copilot is recorded as not started', async () => {
  const unavailable = {
    user: { login: 'github-actions[bot]' },
    created_at: new Date(Date.now() - 30 * 60_000).toISOString(),
    body: primaryReviewStateBody({ state: 'unavailable', reason: 'primary_providers_unavailable' }),
  };
  const agentPr = { copilot: 'absent', author: 'pawpet-claude' };
  assert.match(await runActuator({ ...agentPr, comments: [unavailable] }), /would post Codex trigger/);
  assert.match(await runActuator(agentPr), /primary review not finished \(primary_lifecycle_/);
});

test('actuator fails without a request when review threads cannot be read', async () => {
  await assert.rejects(runActuator({ copilot: 'done', threadsFail: true }));
});

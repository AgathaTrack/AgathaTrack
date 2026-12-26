'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runWatchdog } = require('./codex_review_watchdog');
const { ALERT_TEXT, buildAlertComment, hasSettled } = require('./lib/codex_review_watchdog_lib');
const { mergeStatusesWithFinishTimes } = require('./secondary_review_request');
const { buildStateCommentBody } = require('./lib/secondary_review_request_lib');

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const START = Date.now();
const ago = (min) => new Date(START - min * 60000).toISOString();
const ENV = { GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '7' };

const bot = (body, min = 0) => ({ id: 1, user: { login: 'github-actions[bot]', type: 'Bot' }, body, created_at: ago(min) });
const human = (body, min) => ({ user: { login: 'someone', type: 'User' }, body, created_at: ago(min) });
const codex = (body, min) => ({ user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' }, body, created_at: ago(min) });
const marker = (state, min, extra = {}) => bot(buildStateCommentBody({
  state, head_sha: HEAD, round: 1, requested_at: ago(min), updated_at: ago(min), ...extra,
}), min);
const trigger = (min, head = HEAD) => human(`@codex review\n\n<!-- secondary-codex-request:v1 -->\n<!-- head:${head} -->`, min);
const codexStatus = (status, findings) => codex(`<!-- codex-pull-request-review-summary -->\n<!-- codex-review-state:v1 ${
  JSON.stringify({ code_review: { commit_sha: HEAD, status, has_any_findings: findings, has_unresolved_findings: findings } })} -->`, 1);
const codexReceipt = () => codex(`<!-- codex-review-receipt:v1 -->\n**Reviewed commit:** \`${HEAD.slice(0, 10)}\``, 1);

const pull = (over = {}) => ({
  number: 5, state: 'open', draft: false, user: { login: 'pawpet-claude' },
  base: { ref: 'main' }, head: { sha: HEAD, ref: 'claude/x' }, labels: [], ...over,
});
const rollup = (min, conclusion = 'SUCCESS') => ['ci-gate / CI passed', 'execute-plan-scope', 'Analyze JavaScript']
  .map((name) => ({ name, status: 'COMPLETED', conclusion, completedAt: ago(min) }));

/** Runs the watchdog on one PR against a fake GitHub. `onDispatch(comments)` plays the request workflow. */
async function check({
  pr = pull(), comments = [], checks = rollup(30), hold = null, apply = true, env = ENV,
  onDispatch = (list) => list.push(marker('codex-requested', 0)), ...over
} = {}) {
  let clock = START;
  const calls = { dispatched: [], posted: [], logs: [] };
  const deps = {
    listPulls: async () => [pr],
    snapshot: async () => ({ pull: pr, reviews: [], issueComments: [...comments] }),
    readHead: async () => ({ headRefOid: HEAD, statusCheckRollup: checks }),
    readHold: async () => hold,
    dispatch: async (n) => { calls.dispatched.push(n); onDispatch(comments); },
    comment: async (n, body) => { calls.posted.push(body); comments.push(bot(body)); },
    sleep: async (ms) => { clock += ms; },
    now: () => clock,
    ...over,
  };
  const result = await runWatchdog({ deps, apply, env, log: (line) => calls.logs.push(line) });
  return { ...calls, result, comments };
}
const alertKind = (run) => run.posted.map((body) => body.split(' ')[3]);

test('requests Codex on a ready PR that nobody asked for, without an alert', async () => {
  const run = await check();
  assert.deepEqual(run.dispatched, [5]);
  assert.deepEqual(run.posted, []);
});

test('requests Codex again when the head moved after an earlier round', async () => {
  const run = await check({ comments: [marker('codex-complete', 90, { head_sha: OLD })] });
  assert.deepEqual(run.dispatched, [5]);
});

for (const [name, opts] of Object.entries({
  'CI is red': { checks: rollup(30, 'FAILURE') },
  'CI finished under 15 minutes ago': { checks: rollup(14) },
  'the primary review is unfinished': { hold: 'unresolved_review_threads' },
  'someone asked by hand a moment ago': { comments: [human('@codex review', 5)] },
  'the request is recent': { comments: [marker('codex-requested', 10), trigger(10)] },
  'Codex already covers the head': {
    comments: [marker('codex-requested', 40), trigger(40), codexStatus('completed', false), codexReceipt()],
  },
  'the result is still being written': {
    comments: [marker('codex-requested', 3), trigger(3), codexStatus('running', null), codexReceipt()],
  },
  'the PR is a draft': { pr: pull({ draft: true }) },
  'the PR targets an integration branch': { pr: pull({ base: { ref: 'cursor/x-integration' } }) },
  'the author is not an agent': { pr: pull({ user: { login: 'dependabot[bot]' } }) },
  'secondary review is off': { env: { ...ENV, SECONDARY_REVIEW_MODE: 'off' } },
  'the actuator is off': { env: { ...ENV, SECONDARY_REVIEW_ACTUATOR: 'off' } },
})) {
  test(`does nothing when ${name}`, async () => {
    const run = await check(opts);
    assert.deepEqual([run.dispatched, run.posted, run.result.errors], [[], [], []]);
  });
}

test('asks again when a request made by hand stays unanswered', async () => {
  assert.deepEqual((await check({ comments: [human('@codex review', 20)] })).dispatched, [5]);
});

test('a trigger written for an older head does not hold the request for this head', async () => {
  const run = await check({ comments: [trigger(3, OLD)] });
  assert.deepEqual(run.dispatched, [5]);
});

test('an intent whose trigger never reached the PR is recovered once the wait is over', async () => {
  const run = await check({ comments: [marker('codex-intent', 20)] });
  assert.deepEqual([run.dispatched, run.posted], [[5], []]);
});

test('an intent still inside its wait does nothing yet', async () => {
  const run = await check({ comments: [marker('codex-intent', 3)] });
  assert.deepEqual([run.dispatched, run.posted], [[], []]);
});

test('a trigger written for this head still holds the request', async () => {
  const run = await check({ comments: [trigger(3, HEAD)] });
  assert.deepEqual(run.dispatched, []);
});

test('a commit status finished recently keeps the head unsettled', () => {
  // The GraphQL rollup omits commit statuses, so the other checks come from rollup(30) without execute-plan-scope.
  const checks = rollup(30).filter((c) => c.name !== 'execute-plan-scope');
  const status = (min) => [{ context: 'execute-plan-scope', state: 'success', updated_at: ago(min) }];
  const recent = mergeStatusesWithFinishTimes(checks, status(2));
  assert.equal(recent.find((c) => c.name === 'execute-plan-scope').completedAt, ago(2));
  assert.equal(hasSettled(recent, START), false);
  assert.equal(hasSettled(mergeStatusesWithFinishTimes(checks, status(20)), START), true);
});

for (const [name, kind, dispatched, opts] of [
  ['Codex has not answered in 15 minutes', 'no_answer', [], { comments: [marker('codex-requested', 16), trigger(16)] }],
  ['the Codex result is unreadable', 'unreadable_result', [],
    { comments: [marker('codex-requested', 20), trigger(20), codexReceipt()] }],
  ['the round limit was already hit on this head', 'rounds_spent', [],
    { comments: [marker('blocked', 60, { reason: 'review_round_budget_exhausted', round: 3 })] }],
  ['the head moved after the last round', 'rounds_spent', [],
    { comments: [marker('codex-complete', 60, { head_sha: OLD, round: 3 })] }],
  ['Codex is in its cooldown', 'codex_unavailable', [],
    { comments: [marker('unavailable', 20, { reason: 'provider-reported-limit' }), trigger(20)] }],
  ['the owner token is missing', 'configuration', [5],
    { comments: [marker('unavailable', 90, { reason: 'missing_owner_codex_token' })] }],
  ['another block is recorded', 'blocked', [], { comments: [marker('blocked', 60, { reason: 'codex_request_unknown_outcome' })] }],
  ['the request leaves no trace', 'request_not_recorded', [5], { onDispatch: () => {} }],
  ['the request fails on configuration', 'configuration', [5],
    { onDispatch: (list) => list.push(marker('unavailable', 0, { reason: 'missing_owner_codex_token' })) }],
]) {
  test(`alerts once when ${name}`, async () => {
    const run = await check(opts);
    assert.deepEqual(alertKind(run), [kind]);
    assert.deepEqual(run.dispatched, dispatched);
    assert.match(run.posted[0], /@KanopeeKa /);
    assert.deepEqual(run.result.alerted, [5]);
    const again = await check({ ...opts, comments: run.comments });
    assert.deepEqual([again.posted, again.result.alerted], [[], []], 'the same commit is not reported twice');
  });
}

test('asks again after the Codex cooldown', async () => {
  const limit = codex('You have reached your Codex usage limits for code reviews.', 89);
  const run = await check({
    comments: [marker('unavailable', 90, { reason: 'provider-reported-limit' }), trigger(90), limit],
  });
  assert.deepEqual([run.dispatched, alertKind(run)], [[5], ['codex_unavailable']]);
});

test('spent rounds are not reported while the PR is still being worked on', async () => {
  const run = await check({
    comments: [marker('codex-complete', 60, { head_sha: OLD, round: 3 })], checks: rollup(30, 'FAILURE'),
  });
  assert.deepEqual(run.posted, []);
});

test('a request held because the PR stopped being ready is not an alert', async () => {
  const checks = rollup(30);
  const run = await check({ checks, onDispatch: () => { checks[0].conclusion = 'FAILURE'; } });
  assert.deepEqual([run.dispatched, run.posted], [[5], []]);
});

test('an alert someone else wrote does not silence the watchdog', async () => {
  const fake = human(`<!-- codex-review-watchdog: ${HEAD} no_answer -->`, 1);
  const run = await check({ comments: [marker('codex-requested', 16), trigger(16), fake] });
  assert.deepEqual(alertKind(run), ['no_answer']);
});

test('a PR that cannot be read is an error and does not stop the others', async () => {
  const seen = [];
  const second = pull({ number: 6 });
  const run = await check({
    listPulls: async () => [pull(), second],
    snapshot: async (n) => {
      seen.push(n);
      if (n === 5) throw new Error('boom');
      return { pull: second, reviews: [], issueComments: [marker('codex-requested', 16), trigger(16)] };
    },
  });
  assert.deepEqual([seen, run.result.errors, run.result.alerted], [[5, 6], [5], [6]]);
});

test('dry run changes nothing', async () => {
  const request = await check({ apply: false });
  const alert = await check({ apply: false, comments: [marker('codex-requested', 16), trigger(16)] });
  assert.deepEqual([request.dispatched, alert.posted], [[], []]);
  assert.deepEqual([request.result.requested, alert.result.alerted], [[5], [5]]);
});

test('alert texts never contain the phrase that starts a Codex review', () => {
  for (const alert of Object.keys(ALERT_TEXT)) {
    assert.doesNotMatch(buildAlertComment({ headSha: HEAD, alert, detail: 'd', owners: ['x'], runUrl: null }), /@codex/i);
  }
});

test('workflow runs hourly from main, applies, and uses no repository secret', () => {
  const yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/codex-review-watchdog.yml'), 'utf8');
  assert.match(yml, /cron: '47 \* \* \* \*'/);
  assert.match(yml, /github\.ref == 'refs\/heads\/main'/);
  assert.match(yml, /codex_review_watchdog\.js --apply/);
  assert.deepEqual([...yml.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]), ['GITHUB_TOKEN']);
});

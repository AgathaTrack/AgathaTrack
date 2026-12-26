'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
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

test('reconcile blocks when head moved past maxReviewRounds', () => {
  const head = '1111111111111111111111111111111111111111';
  const plan = reconcileCodexActuator({
    pull: { head: { sha: head } },
    issueComments: [],
    reviews: [],
    markerState: { state: STATES.CODEX_COMPLETE, head_sha: '0'.repeat(40), round: 2 },
    env: { SECONDARY_REVIEW_MAX_ROUNDS: '2' },
  });
  assert.equal(plan.action, 'blocked');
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

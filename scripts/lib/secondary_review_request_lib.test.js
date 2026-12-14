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
    issueComments: [],
    reviews: [],
    markerState: { state: STATES.CODEX_REQUESTED, head_sha: head },
    env: {},
  });
  assert.equal(plan.action, 'wait');
});

test('assessSecondaryActuatorLifecycle mode off is not required', () => {
  const life = assessSecondaryActuatorLifecycle({ pull: { base: { ref: 'main' }, state: 'open' } });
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
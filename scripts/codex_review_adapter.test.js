'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseCodexReceiptReview,
  parseCodexReceiptComment,
  parseCodexStatusComment,
  assessCodexCoverage,
  SHA40,
} = require('./lib/codex_review_adapter');

const fixtureDir = path.join(__dirname, 'fixtures/secondary_review/pr-2994');

test('SHA40 rejects 39-char malformed sample from spec prose', () => {
  assert.equal(SHA40.test('4f22333ccc794529e5b564a484686c86c0f70'), false);
  assert.equal(SHA40.test('4f22333ccc794529e5b564a484686c86f86c0f70'), true);
});

test('parseCodexReceiptReview reads PR #2994 fixture review', () => {
  const reviews = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_reviews.json'), 'utf8'));
  const parsed = parseCodexReceiptReview(reviews[0]);
  assert.equal(parsed.state, 'receipt');
  assert.equal(parsed.commitSha, '4f22333ccc794529e5b564a484686c86f86c0f70');
});

test('assessCodexCoverage stale when head moved past receipt', () => {
  const reviews = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_reviews.json'), 'utf8'));
  const meta = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'meta.json'), 'utf8'));
  const head = meta.stale_fixture.current_head_at_gate;
  const result = assessCodexCoverage({ headSha: head, reviews, issueComments: [] });
  assert.equal(result.covered, false);
  assert.equal(result.stale, true);
  assert.equal(result.reviewSha, meta.stale_fixture.reviewed_sha);
});

test('spoofed human codex marker rejected', () => {
  const parsed = parseCodexStatusComment({
    user: { login: 'KanopeeKa', type: 'User' },
    body: '<!-- codex-pull-request-review-summary --><!-- codex-review-state:v1 {"code_review":{"commit_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed"}} -->',
  });
  assert.equal(parsed.state, 'unknown');
});

test('missing finding flags cannot imply clean status-only coverage', () => {
  const head = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const result = assessCodexCoverage({
    headSha: head,
    reviews: [],
    issueComments: [{
      user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
      body: `<!-- codex-pull-request-review-summary --><!-- codex-review-state:v1 {"code_review":{"commit_sha":"${head}","status":"completed"}} -->`,
    }],
  });
  assert.equal(result.covered, false);
  assert.notEqual(result.reason, 'status_completed_clean');
});

test('running status prevents receipt from satisfying coverage', () => {
  const head = 'cccccccccccccccccccccccccccccccccccccccc';
  const result = assessCodexCoverage({
    headSha: head,
    reviews: [{
      user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
      body: '<!-- codex-review-receipt:v1 -->',
      commit_id: head,
    }],
    issueComments: [{
      user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
      body: `<!-- codex-pull-request-review-summary --><!-- codex-review-state:v1 {"code_review":{"commit_sha":"${head}","has_any_findings":false,"has_unresolved_findings":false,"status":"running"}} -->`,
    }],
  });
  assert.equal(result.covered, false);
  assert.equal(result.reason, 'review_running');
});
const fixture3145 = path.join(__dirname, 'fixtures/secondary_review/pr-3145');
const HEAD_3145 = '718c3c9b111ba56775e709989b3c45e2d8b8a190';
const codexComments3145 = () => JSON.parse(fs.readFileSync(path.join(fixture3145, 'codex_issue_comments.json'), 'utf8'));

test('parseCodexReceiptComment reads the live PR #3145 clean receipt', () => {
  const receipt = codexComments3145().find((c) => c.body.includes('Reviewed commit:** `718c3c9b11`'));
  const parsed = parseCodexReceiptComment(receipt);
  assert.equal(parsed.state, 'receipt_comment');
  assert.equal(parsed.commitPrefix, '718c3c9b11');
});

test('live clean receipt comment plus completed status covers the head (PR #3145 contract)', () => {
  const result = assessCodexCoverage({ headSha: HEAD_3145, reviews: [], issueComments: codexComments3145() });
  assert.equal(result.covered, true);
  assert.equal(result.reason, 'receipt_comment_clean');
  assert.equal(result.reviewSha, HEAD_3145);
});

test('clean receipt comment does not cover a different head', () => {
  const other = '9999999999999999999999999999999999999999';
  const result = assessCodexCoverage({ headSha: other, reviews: [], issueComments: codexComments3145() });
  assert.equal(result.covered, false);
});

test('receipt comment without a status for the head is blocked, not covered', () => {
  const receiptOnly = codexComments3145().filter((c) => !c.body.includes('codex-pull-request-review-summary'));
  const result = assessCodexCoverage({ headSha: HEAD_3145, reviews: [], issueComments: receiptOnly });
  assert.equal(result.covered, false);
  assert.equal(result.reason, 'missing_status_for_receipt');
});

test('receipt comment with a running status is not coverage', () => {
  const comments = codexComments3145().map((c) => (c.body.includes('codex-pull-request-review-summary')
    ? { ...c, body: c.body.replace('"status":"completed"', '"status":"running"') }
    : c));
  const result = assessCodexCoverage({ headSha: HEAD_3145, reviews: [], issueComments: comments });
  assert.equal(result.covered, false);
  assert.equal(result.reason, 'review_running');
});

test('receipt comment next to a status that reports findings is not coverage', () => {
  const comments = codexComments3145().map((c) => (c.body.includes('codex-pull-request-review-summary')
    ? { ...c, body: c.body.replace('"has_any_findings":false', '"has_any_findings":true') }
    : c));
  const result = assessCodexCoverage({ headSha: HEAD_3145, reviews: [], issueComments: comments });
  assert.equal(result.covered, false);
  assert.equal(result.reason, 'comment_receipt_status_findings');
});

test('spoofed receipt comment from a human is ignored', () => {
  const spoofed = codexComments3145().map((c) => (c.body.includes('codex-review-receipt')
    ? { ...c, user: { login: 'KanopeeKa', type: 'User' } }
    : c));
  const result = assessCodexCoverage({ headSha: HEAD_3145, reviews: [], issueComments: spoofed });
  assert.equal(result.covered, false);
  assert.equal(result.reason, 'uncovered');
});

test('abbreviated reviewed commit shorter than 7 characters is rejected', () => {
  const parsed = parseCodexReceiptComment({
    user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
    body: '<!-- codex-review-receipt:v1 -->\n**Reviewed commit:** `718c3c`',
  });
  assert.equal(parsed.state, 'unknown');
});

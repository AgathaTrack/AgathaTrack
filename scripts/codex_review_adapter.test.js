'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseCodexReceiptReview,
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
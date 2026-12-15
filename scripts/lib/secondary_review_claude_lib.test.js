'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseClaudeStructuredSummary,
  assessClaudeCoverage,
  attestationCoversHead,
  CLAUDE_SECONDARY_MARKER,
  CLAUDE_ATTESTATION_PREFIX,
  CLAUDE_ATTESTATION_AUTHOR,
} = require('./secondary_review_claude_lib');

test('parseClaudeStructuredSummary requires findings array', () => {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  assert.equal(parseClaudeStructuredSummary(body).ok, true);
  const bad = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"summary":"no findings key"} -->`;
  assert.equal(parseClaudeStructuredSummary(bad).ok, false);
});

function reviewAtHead(head, body) {
  return [{ user: { login: 'pawpet-claude' }, commit_id: head, body }];
}

function attestationComment(head, runId = '999') {
  const payload = { approved: true, head_sha: head, pr_number: 1, claude_run_id: runId };
  const marker = `${CLAUDE_ATTESTATION_PREFIX}${JSON.stringify(payload)} -->`;
  return [{ user: { login: CLAUDE_ATTESTATION_AUTHOR }, body: marker }];
}

test('assessClaudeCoverage rejects marker-only review without attestation', () => {
  const head = 'f'.repeat(40);
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  const res = assessClaudeCoverage({
    headSha: head,
    reviews: reviewAtHead(head, body),
    issueComments: [],
    env: {},
  });
  assert.equal(res.covered, false);
  assert.equal(res.reason, 'claude_attestation_missing_or_invalid');
});

test('assessClaudeCoverage rejects attestation when workflow verify fails', () => {
  const head = 'f'.repeat(40);
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  const res = assessClaudeCoverage({
    headSha: head,
    reviews: reviewAtHead(head, body),
    issueComments: attestationComment(head, '42'),
    env: {},
  });
  assert.equal(res.covered, false);
  assert.equal(res.reason, 'claude_attestation_missing_or_invalid');
});

test('attestationCoversHead requires run id and matching sha', () => {
  const head = 'a'.repeat(40);
  assert.equal(attestationCoversHead({ approved: true, head_sha: head, claude_run_id: '1' }, head), true);
  assert.equal(attestationCoversHead({ approved: true, head_sha: head }, head), false);
  assert.equal(attestationCoversHead({ approved: true, head_sha: 'b'.repeat(40), claude_run_id: '1' }, head), false);
});

test('parseClaudeStructuredSummary rejects malformed finding entries', () => {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[{"path":"a.js"}],"summary":"ok"} -->`;
  assert.equal(parseClaudeStructuredSummary(body).ok, false);
});
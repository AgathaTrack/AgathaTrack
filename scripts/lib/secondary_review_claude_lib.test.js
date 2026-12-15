'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseClaudeStructuredSummary,
  assessClaudeCoverage,
} = require('./secondary_review_claude_lib');
const { CLAUDE_SECONDARY_MARKER } = require('./secondary_review_claude_lib');

test('parseClaudeStructuredSummary requires findings array', () => {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  assert.equal(parseClaudeStructuredSummary(body).ok, true);
  const bad = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"summary":"no findings key"} -->`;
  assert.equal(parseClaudeStructuredSummary(bad).ok, false);
});

test('assessClaudeCoverage accepts matching commit review', () => {
  const head = 'f'.repeat(40);
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  const res = assessClaudeCoverage({
    headSha: head,
    reviews: [{ user: { login: 'pawpet-claude' }, commit_id: head, body }],
  });
  assert.equal(res.covered, true);
});

test('parseClaudeStructuredSummary rejects malformed finding entries', () => {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[{"path":"a.js"}],"summary":"ok"} -->`;
  assert.equal(parseClaudeStructuredSummary(body).ok, false);
});
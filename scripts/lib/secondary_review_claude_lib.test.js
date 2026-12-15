'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseClaudeStructuredSummary,
  assessClaudeCoverage,
  buildClaudeAttestationBody,
  parseClaudeAttestation,
  verifyClaudeWorkflowRun,
} = require('./secondary_review_claude_lib');
const { CLAUDE_SECONDARY_MARKER } = require('./secondary_review_claude_lib');

const HEAD = 'f'.repeat(40);
const PR = 3058;
const RUN_ID = '987654321';
const SUMMARY_BODY = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
const REVIEW = { user: { login: 'pawpet-claude' }, commit_id: HEAD, body: SUMMARY_BODY };

function attestComment({ runId = RUN_ID, headSha = HEAD, prNumber = PR, login = 'github-actions[bot]' } = {}) {
  return {
    user: { login },
    body: buildClaudeAttestationBody({ claudeRunId: runId, headSha, prNumber }),
  };
}

const verifyOk = () => true;
const verifyFail = () => false;

test('parseClaudeStructuredSummary requires findings array', () => {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  assert.equal(parseClaudeStructuredSummary(body).ok, true);
  const bad = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"summary":"no findings key"} -->`;
  assert.equal(parseClaudeStructuredSummary(bad).ok, false);
});

test('parseClaudeStructuredSummary rejects malformed finding entries', () => {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[{"path":"a.js"}],"summary":"ok"} -->`;
  assert.equal(parseClaudeStructuredSummary(body).ok, false);
});

test('assessClaudeCoverage covers head with structured review and verified attestation', () => {
  const res = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [attestComment()],
    prNumber: PR,
    verifyRun: verifyOk,
  });
  assert.equal(res.covered, true);
  assert.equal(res.reason, 'claude_secondary_complete');
});

test('forged marker review without attestation does not cover head', () => {
  const res = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [],
    prNumber: PR,
    verifyRun: verifyOk,
  });
  assert.equal(res.covered, false);
  assert.equal(res.blocked, false);
  assert.equal(res.reason, 'claude_attestation_missing');
});

test('attestation posted by a non-bot author is ignored', () => {
  const res = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [attestComment({ login: 'pawpet-claude' })],
    prNumber: PR,
    verifyRun: verifyOk,
  });
  assert.equal(res.covered, false);
  assert.equal(res.reason, 'claude_attestation_missing');
});

test('attestation whose run fails verification does not cover head', () => {
  const res = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [attestComment({ runId: '111' })],
    prNumber: PR,
    verifyRun: verifyFail,
  });
  assert.equal(res.covered, false);
  assert.equal(res.reason, 'claude_attestation_missing');
});

test('attestation bound to another PR or head does not cover this PR head', () => {
  const otherPr = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [attestComment({ prNumber: 9999 })],
    prNumber: PR,
    verifyRun: verifyOk,
  });
  assert.equal(otherPr.covered, false);
  const otherHead = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [attestComment({ headSha: 'a'.repeat(40) })],
    prNumber: PR,
    verifyRun: verifyOk,
  });
  assert.equal(otherHead.covered, false);
});

test('review at a different commit does not cover head even with attestation', () => {
  const res = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [{ ...REVIEW, commit_id: 'a'.repeat(40) }],
    issueComments: [attestComment()],
    prNumber: PR,
    verifyRun: verifyOk,
  });
  assert.equal(res.covered, false);
  assert.equal(res.reason, 'claude_uncovered');
});

test('self-review by the PR author is blocked', () => {
  const res = assessClaudeCoverage({
    headSha: HEAD,
    reviews: [REVIEW],
    issueComments: [attestComment()],
    prNumber: PR,
    prAuthorLogin: 'pawpet-claude',
    verifyRun: verifyOk,
  });
  assert.equal(res.blocked, true);
  assert.equal(res.reason, 'claude_self_review');
});

test('parseClaudeAttestation returns the newest matching bot attestation', () => {
  const older = attestComment({ runId: '1' });
  const newer = attestComment({ runId: '2' });
  const found = parseClaudeAttestation([older, newer], { headSha: HEAD, prNumber: PR });
  assert.equal(found.claude_run_id, '2');
  assert.equal(parseClaudeAttestation([], { headSha: HEAD, prNumber: PR }), null);
});

test('verifyClaudeWorkflowRun rejects non-numeric run ids without calling gh', () => {
  assert.equal(verifyClaudeWorkflowRun('abc', { GITHUB_REPOSITORY: 'o/r', GH_TOKEN: 't' }), false);
  assert.equal(verifyClaudeWorkflowRun('', { GITHUB_REPOSITORY: 'o/r', GH_TOKEN: 't' }), false);
});

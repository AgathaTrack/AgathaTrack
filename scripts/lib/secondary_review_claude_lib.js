'use strict';

const { execFileSync } = require('child_process');
const { getSecondaryReviewConfig } = require('./secondary_review_config');

const CLAUDE_SECONDARY_MARKER = '<!-- claude-secondary-review:v1 -->';
const STRUCTURED_PREFIX = '<!-- claude-secondary-summary:v1:';
const ATTESTATION_PREFIX = '<!-- secondary-review-claude-attest:v1:';
const ATTESTATION_AUTHOR = 'github-actions[bot]';
const CLAUDE_WORKFLOW_PATH = '.github/workflows/secondary-review-claude.yml';
const SHA40 = /^[0-9a-f]{40}$/i;

function buildClaudeReviewPrompt({ repoSlug, prNumber, headSha }) {
  const config = getSecondaryReviewConfig();
  const claude = config.claude;
  return [
    `Secondary code review for PR #${prNumber} in ${repoSlug} at ${headSha}.`,
    'Review-only: do not modify files, commit, or merge.',
    `Model effort ${claude.effort}, max ${claude.maxTurns} turns.`,
    'Post exactly one COMMENT review on the PR whose body includes:',
    `${CLAUDE_SECONDARY_MARKER}`,
    `${STRUCTURED_PREFIX}{\"findings\":[],\"summary\":\"...\"} -->`,
    'commit_id must match the PR head. Findings array entries: path, line, severity, message.',
  ].join('\n');
}

function validateFindingEntry(entry) {
  if (!entry || typeof entry !== 'object') return 'finding_not_object';
  const pathOk = typeof entry.path === 'string' && entry.path.length > 0;
  const lineOk = Number.isInteger(entry.line) && entry.line > 0;
  const severityOk = typeof entry.severity === 'string' && entry.severity.length > 0;
  const messageOk = typeof entry.message === 'string' && entry.message.length > 0;
  if (!pathOk || !lineOk || !severityOk || !messageOk) return 'finding_fields_invalid';
  return null;
}

function validateFindingsArray(findings) {
  if (!Array.isArray(findings)) return { ok: false, reason: 'findings_not_array' };
  for (const entry of findings) {
    const err = validateFindingEntry(entry);
    if (err) return { ok: false, reason: err };
  }
  return { ok: true };
}

function parseClaudeStructuredSummary(body) {
  const text = String(body || '');
  if (!text.includes(CLAUDE_SECONDARY_MARKER)) return { ok: false, reason: 'missing_marker' };
  const start = text.indexOf(STRUCTURED_PREFIX);
  if (start === -1) return { ok: false, reason: 'missing_summary_json' };
  const end = text.indexOf(' -->', start);
  if (end === -1) return { ok: false, reason: 'malformed_summary' };
  try {
    const value = JSON.parse(text.slice(start + STRUCTURED_PREFIX.length, end).trim());
    if (!value || typeof value !== 'object') return { ok: false, reason: 'summary_not_object' };
    const findingsCheck = validateFindingsArray(value.findings);
    if (!findingsCheck.ok) return findingsCheck;
    if (typeof value.summary !== 'string' || !value.summary.length) {
      return { ok: false, reason: 'summary_text_missing' };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, reason: 'summary_json_invalid' };
  }
}

/**
 * Review half of coverage: a structured `pawpet-claude` review at the PR head.
 * A marker alone is not coverage — see assessClaudeCoverage for the attestation half.
 */
function assessClaudeReview({ headSha, reviews = [], prAuthorLogin = '' }) {
  const head = String(headSha || '').toLowerCase();
  const authorLogin = String(prAuthorLogin || '').toLowerCase();
  for (const review of reviews) {
    if (review?.user?.login !== 'pawpet-claude') continue;
    if (authorLogin && String(review.user.login || '').toLowerCase() === authorLogin) {
      return { covered: false, blocked: true, reason: 'claude_self_review', reviewSha: head };
    }
    const body = review.body || '';
    if (!body.includes(CLAUDE_SECONDARY_MARKER)) continue;
    if (String(review.commit_id || '').toLowerCase() !== head) continue;
    const structured = parseClaudeStructuredSummary(body);
    if (!structured.ok) {
      return { covered: false, blocked: true, reason: structured.reason, reviewSha: head };
    }
    return { covered: true, blocked: false, reason: 'claude_review_present', reviewSha: head };
  }
  return { covered: false, blocked: false, reason: 'claude_uncovered', reviewSha: null };
}

function buildClaudeAttestationBody({ claudeRunId, headSha, prNumber }) {
  const payload = {
    claude_run_id: String(claudeRunId),
    head_sha: String(headSha).toLowerCase(),
    pr_number: Number(prNumber),
  };
  return `${ATTESTATION_PREFIX}${JSON.stringify(payload)} -->`;
}

/**
 * Newest attestation by github-actions[bot] bound to this PR and head.
 * Only the workflow's GITHUB_TOKEN can post as that author.
 */
function parseClaudeAttestation(issueComments = [], { headSha, prNumber }) {
  const head = String(headSha || '').toLowerCase();
  if (!SHA40.test(head) || !Number.isInteger(prNumber)) return null;
  for (let i = issueComments.length - 1; i >= 0; i -= 1) {
    const comment = issueComments[i];
    if (comment?.user?.login !== ATTESTATION_AUTHOR) continue;
    const body = String(comment.body || '');
    const start = body.indexOf(ATTESTATION_PREFIX);
    if (start === -1) continue;
    const end = body.indexOf(' -->', start);
    if (end === -1) continue;
    let value;
    try {
      value = JSON.parse(body.slice(start + ATTESTATION_PREFIX.length, end).trim());
    } catch {
      continue;
    }
    if (String(value?.head_sha || '').toLowerCase() !== head) continue;
    if (value?.pr_number !== prNumber) continue;
    return value;
  }
  return null;
}

/**
 * Confirms the attesting run is a successful workflow_dispatch of the Claude
 * workflow on main (same trust model as verifyWaiverWorkflowRun).
 */
function verifyClaudeWorkflowRun(runId, env = process.env) {
  const id = String(runId || '').trim();
  if (!/^\d+$/.test(id)) return false;
  const repo = env.GITHUB_REPOSITORY;
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!repo || !token) return false;
  try {
    const raw = execFileSync(
      'gh',
      ['api', `repos/${repo}/actions/runs/${id}`, '--jq', '{path,conclusion,event,head_branch}'],
      { encoding: 'utf8', env: { ...process.env, GH_TOKEN: token } },
    );
    const run = JSON.parse(raw);
    return (
      run.path === CLAUDE_WORKFLOW_PATH &&
      run.conclusion === 'success' &&
      run.event === 'workflow_dispatch' &&
      run.head_branch === 'main'
    );
  } catch {
    return false;
  }
}

/**
 * Full Claude coverage: structured review at head AND a verified attestation
 * from the Claude workflow run for the same PR and head.
 */
function assessClaudeCoverage({
  headSha,
  reviews = [],
  issueComments = [],
  prNumber,
  prAuthorLogin = '',
  env = process.env,
  verifyRun = verifyClaudeWorkflowRun,
}) {
  const review = assessClaudeReview({ headSha, reviews, prAuthorLogin });
  if (!review.covered) return review;
  const attestation = parseClaudeAttestation(issueComments, {
    headSha: review.reviewSha,
    prNumber,
  });
  if (!attestation || !verifyRun(attestation.claude_run_id, env)) {
    return { covered: false, blocked: false, reason: 'claude_attestation_missing', reviewSha: null };
  }
  return { covered: true, blocked: false, reason: 'claude_secondary_complete', reviewSha: review.reviewSha };
}

module.exports = {
  CLAUDE_SECONDARY_MARKER,
  STRUCTURED_PREFIX,
  ATTESTATION_PREFIX,
  ATTESTATION_AUTHOR,
  buildClaudeReviewPrompt,
  parseClaudeStructuredSummary,
  validateFindingsArray,
  assessClaudeReview,
  assessClaudeCoverage,
  buildClaudeAttestationBody,
  parseClaudeAttestation,
  verifyClaudeWorkflowRun,
};
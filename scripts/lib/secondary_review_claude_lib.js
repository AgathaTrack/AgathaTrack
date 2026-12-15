'use strict';

const { getSecondaryReviewConfig } = require('./secondary_review_config');

const CLAUDE_SECONDARY_MARKER = '<!-- claude-secondary-review:v1 -->';
const STRUCTURED_PREFIX = '<!-- claude-secondary-summary:v1:';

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

function assessClaudeCoverage({ headSha, reviews = [], prAuthorLogin = '' }) {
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
    return { covered: true, blocked: false, reason: 'claude_secondary_complete', reviewSha: head };
  }
  return { covered: false, blocked: false, reason: 'claude_uncovered', reviewSha: null };
}

module.exports = {
  CLAUDE_SECONDARY_MARKER,
  STRUCTURED_PREFIX,
  buildClaudeReviewPrompt,
  parseClaudeStructuredSummary,
  validateFindingsArray,
  assessClaudeCoverage,
};
'use strict';

const { execFileSync } = require('child_process');
const { getSecondaryReviewConfig } = require('./secondary_review_config');

const CLAUDE_SECONDARY_MARKER = '<!-- claude-secondary-review:v1 -->';
const STRUCTURED_PREFIX = '<!-- claude-secondary-summary:v1:';
const CLAUDE_ATTESTATION_PREFIX = '<!-- secondary-review-claude-attest:v1:';
const CLAUDE_ATTESTATION_AUTHOR = 'github-actions[bot]';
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
  const jsonSlice = text.slice(start + STRUCTURED_PREFIX.length);
  let value = null;
  let searchEnd = jsonSlice.length;
  while (searchEnd > 0) {
    const closeIdx = jsonSlice.lastIndexOf('-->', searchEnd - 1);
    if (closeIdx === -1) break;
    const candidate = jsonSlice.slice(0, closeIdx).trim();
    if (!candidate.endsWith('}')) {
      searchEnd = closeIdx;
      continue;
    }
    try {
      value = JSON.parse(candidate);
      break;
    } catch {
      searchEnd = closeIdx;
    }
  }
  if (!value) {
    return { ok: false, reason: 'malformed_summary' };
  }
  try {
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

function loginOf(entry) {
  return entry?.user?.login || '';
}

function parseClaudeAttestation(issueComments) {
  for (let i = (issueComments || []).length - 1; i >= 0; i -= 1) {
    const comment = issueComments[i];
    if (loginOf(comment) !== CLAUDE_ATTESTATION_AUTHOR) continue;
    const body = String(comment.body || '');
    const start = body.indexOf(CLAUDE_ATTESTATION_PREFIX);
    if (start === -1) continue;
    const end = body.indexOf(' -->', start);
    if (end === -1) continue;
    try {
      return JSON.parse(body.slice(start + CLAUDE_ATTESTATION_PREFIX.length, end).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function attestationCoversHead(attestation, headSha, prNumber) {
  if (!attestation || attestation.approved !== true) return false;
  if (!/^\d+$/.test(String(attestation.claude_run_id || ''))) return false;
  if (!SHA40.test(String(attestation.head_sha || '')) || !SHA40.test(String(headSha || ''))) return false;
  if (String(attestation.head_sha).toLowerCase() !== String(headSha).toLowerCase()) return false;
  if (prNumber != null && prNumber !== '') {
    const expected = Number(prNumber);
    const actual = Number(attestation.pr_number);
    if (!Number.isFinite(expected) || expected <= 0 || actual !== expected) return false;
  }
  return true;
}

function verifyClaudeWorkflowRun(attestation, env = process.env) {
  const runId = String(attestation?.claude_run_id || '').trim();
  if (!/^\d+$/.test(runId)) return false;
  const repo = env.GITHUB_REPOSITORY;
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!repo || !token) return false;
  try {
    const raw = execFileSync(
      'gh',
      ['api', `repos/${repo}/actions/runs/${runId}`, '--jq', '{path,conclusion,event,head_branch}'],
      { encoding: 'utf8', env: { ...process.env, GH_TOKEN: token } },
    );
    const run = JSON.parse(raw);
    if (run.path !== CLAUDE_WORKFLOW_PATH) return false;
    if (run.conclusion !== 'success') return false;
    if (run.event !== 'workflow_dispatch') return false;
    if (run.head_branch !== 'main') return false;
    return true;
  } catch {
    return false;
  }
}

function hasValidClaudeSecondaryReviewAtHead({ headSha, reviews = [] }) {
  const head = String(headSha || '').toLowerCase();
  for (const review of reviews) {
    if (review?.user?.login !== 'pawpet-claude') continue;
    const body = review.body || '';
    if (!body.includes(CLAUDE_SECONDARY_MARKER)) continue;
    if (String(review.commit_id || '').toLowerCase() !== head) continue;
    const structured = parseClaudeStructuredSummary(body);
    if (structured.ok) return true;
  }
  return false;
}

function assessClaudeCoverage({
  headSha,
  prNumber,
  reviews = [],
  issueComments = [],
  prAuthorLogin = '',
  env = process.env,
  verifyClaudeRun = verifyClaudeWorkflowRun,
}) {
  const head = String(headSha || '').toLowerCase();
  const authorLogin = String(prAuthorLogin || '').toLowerCase();
  const attestation = parseClaudeAttestation(issueComments);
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
    if (!attestationCoversHead(attestation, headSha, prNumber) || !verifyClaudeRun(attestation, env)) {
      return {
        covered: false,
        blocked: false,
        reason: 'claude_attestation_missing_or_invalid',
        reviewSha: head,
      };
    }
    return { covered: true, blocked: false, reason: 'claude_secondary_complete', reviewSha: head };
  }
  return { covered: false, blocked: false, reason: 'claude_uncovered', reviewSha: null };
}

module.exports = {
  CLAUDE_SECONDARY_MARKER,
  STRUCTURED_PREFIX,
  CLAUDE_ATTESTATION_PREFIX,
  CLAUDE_ATTESTATION_AUTHOR,
  CLAUDE_WORKFLOW_PATH,
  buildClaudeReviewPrompt,
  parseClaudeStructuredSummary,
  parseClaudeAttestation,
  attestationCoversHead,
  verifyClaudeWorkflowRun,
  validateFindingsArray,
  hasValidClaudeSecondaryReviewAtHead,
  assessClaudeCoverage,
};
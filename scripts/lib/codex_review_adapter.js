'use strict';

/**
 * Parse Codex GitHub integration markers from REST payloads. Not a public API — versioned here.
 */

const CODEX_BOT_LOGIN = 'chatgpt-codex-connector[bot]';
const STATUS_MARKER = '<!-- codex-pull-request-review-summary -->';
const STATE_PREFIX = '<!-- codex-review-state:v1 ';
const RECEIPT_MARKER = '<!-- codex-review-receipt:v1 -->';
const SHA40 = /^[0-9a-f]{40}$/i;

function isCodexBotLogin(login) {
  return login === CODEX_BOT_LOGIN;
}

function parseJsonMarker(body, prefix) {
  if (!body || typeof body !== 'string') return { ok: false, reason: 'missing_body' };
  const start = body.indexOf(prefix);
  if (start === -1) return { ok: false, reason: 'marker_absent' };
  const jsonStart = start + prefix.length;
  const end = body.indexOf(' -->', jsonStart);
  if (end === -1) return { ok: false, reason: 'marker_malformed' };
  try {
    return { ok: true, value: JSON.parse(body.slice(jsonStart, end)) };
  } catch {
    return { ok: false, reason: 'json_invalid' };
  }
}

/**
 * @param {object} issueComment REST issue comment
 */
function parseCodexStatusComment(issueComment) {
  const login = issueComment?.user?.login;
  if (!isCodexBotLogin(login)) return { state: 'unknown', reason: 'author' };
  if (issueComment.user?.type !== 'Bot') return { state: 'unknown', reason: 'not_bot_type' };
  const body = issueComment.body || '';
  if (!body.includes(STATUS_MARKER)) return { state: 'unknown', reason: 'no_summary_marker' };
  const parsed = parseJsonMarker(body, STATE_PREFIX);
  if (!parsed.ok) return { state: 'unknown', reason: parsed.reason };
  const code = parsed.value?.code_review;
  if (!code || typeof code !== 'object') return { state: 'unknown', reason: 'missing_code_review' };
  const commitSha = code.commit_sha;
  if (!SHA40.test(String(commitSha || ''))) return { state: 'unknown', reason: 'bad_commit_sha' };
  return {
    state: 'parsed',
    commitSha: String(commitSha).toLowerCase(),
    status: code.status || null,
    hasAnyFindings: Boolean(code.has_any_findings),
    hasUnresolvedFindings: Boolean(code.has_unresolved_findings),
  };
}

/**
 * @param {object} review REST pull review
 */
function parseCodexReceiptReview(review) {
  const login = review?.user?.login;
  if (!isCodexBotLogin(login)) return { state: 'unknown', reason: 'author' };
  if (review.user?.type !== 'Bot') return { state: 'unknown', reason: 'not_bot_type' };
  const body = review.body || '';
  if (!body.includes(RECEIPT_MARKER)) return { state: 'unknown', reason: 'no_receipt' };
  const commitId = review.commit_id;
  if (!SHA40.test(String(commitId || ''))) return { state: 'unknown', reason: 'bad_commit_id' };
  return {
    state: 'receipt',
    commitSha: String(commitId).toLowerCase(),
    submittedAt: review.submitted_at || null,
  };
}

/**
 * Assess Codex coverage for a head SHA from reviews + status comment.
 * @returns {{ covered: boolean, stale: boolean, blocked: boolean, reason: string, reviewSha: string|null }}
 */
function assessCodexCoverage({ headSha, reviews = [], issueComments = [] }) {
  if (!SHA40.test(String(headSha || ''))) {
    return { covered: false, stale: false, blocked: true, reason: 'invalid_head_sha', reviewSha: null };
  }
  const head = String(headSha).toLowerCase();
  const codexReviews = reviews.filter((r) => isCodexBotLogin(r?.user?.login));
  const receipts = codexReviews
    .map(parseCodexReceiptReview)
    .filter((r) => r.state === 'receipt');
  const statusComments = issueComments
    .map(parseCodexStatusComment)
    .filter((s) => s.state === 'parsed');

  const receiptForHead = receipts.find((r) => r.commitSha === head);
  if (receiptForHead) {
    const status = statusComments[statusComments.length - 1];
    if (status && status.commitSha !== head) {
      return {
        covered: false,
        stale: false,
        blocked: true,
        reason: 'status_commit_mismatch',
        reviewSha: head,
      };
    }
    return { covered: true, stale: false, blocked: false, reason: 'receipt', reviewSha: head };
  }

  const latestStatus = statusComments[statusComments.length - 1];
  if (
    latestStatus
    && latestStatus.commitSha === head
    && latestStatus.status === 'completed'
    && !latestStatus.hasUnresolvedFindings
  ) {
    return { covered: true, stale: false, blocked: false, reason: 'status_completed_clean', reviewSha: head };
  }

  const anyReceipt = receipts[0];
  if (anyReceipt && anyReceipt.commitSha !== head) {
    return {
      covered: false,
      stale: true,
      blocked: false,
      reason: 'receipt_stale',
      reviewSha: anyReceipt.commitSha,
    };
  }
  return { covered: false, stale: false, blocked: false, reason: 'uncovered', reviewSha: null };
}

module.exports = {
  CODEX_BOT_LOGIN,
  SHA40,
  isCodexBotLogin,
  parseCodexStatusComment,
  parseCodexReceiptReview,
  assessCodexCoverage,
};
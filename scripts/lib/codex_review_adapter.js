'use strict';

/**
 * Parse Codex GitHub integration markers from REST payloads. Not a public API — versioned here.
 */

const CODEX_BOT_LOGIN = 'chatgpt-codex-connector[bot]';
const STATUS_MARKER = '<!-- codex-pull-request-review-summary -->';
const STATE_PREFIX = '<!-- codex-review-state:v1 ';
const RECEIPT_MARKER = '<!-- codex-review-receipt:v1 -->';
const SHA40 = /^[0-9a-f]{40}$/i;
/** Live zero-findings receipt names the reviewed commit abbreviated (`**Reviewed commit:** `718c3c9b11``). */
const RECEIPT_COMMIT_LINE = /\*\*Reviewed commit:\*\*\s*`([0-9a-f]{7,40})`/i;
const MIN_ABBREVIATED_SHA = 7;

/** When true, allow status-only completed reviews without receipts (requires live contract verification). */
const ENABLE_STATUS_ONLY_CLEAN_COVERAGE = false;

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
 * @param {unknown} value
 * @param {string} field
 * @param {string[]} errors
 * @returns {boolean|null}
 */
function strictBooleanField(value, field, errors) {
  if (value === true) return true;
  if (value === false) return false;
  if (value === null || value === undefined) {
    errors.push(`missing_${field}`);
    return null;
  }
  errors.push(`invalid_${field}`);
  return null;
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
  const errors = [];
  const hasAnyFindings = strictBooleanField(code.has_any_findings, 'has_any_findings', errors);
  const hasUnresolvedFindings = strictBooleanField(code.has_unresolved_findings, 'has_unresolved_findings', errors);
  const findingsComplete = errors.length === 0;
  return {
    state: findingsComplete ? 'parsed' : 'unknown',
    reason: findingsComplete ? undefined : errors[0],
    commitSha: String(commitSha).toLowerCase(),
    status: code.status || null,
    hasAnyFindings,
    hasUnresolvedFindings,
    findingsComplete,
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
 * Live Codex posts a clean (zero-findings) result as an issue comment, not a pull review: receipt marker plus an
 * abbreviated reviewed commit. Contract captured on PR #3145 (scripts/fixtures/secondary_review/pr-3145).
 * @param {object} issueComment REST issue comment
 */
function parseCodexReceiptComment(issueComment) {
  const login = issueComment?.user?.login;
  if (!isCodexBotLogin(login)) return { state: 'unknown', reason: 'author' };
  if (issueComment.user?.type !== 'Bot') return { state: 'unknown', reason: 'not_bot_type' };
  const body = issueComment.body || '';
  if (!body.includes(RECEIPT_MARKER)) return { state: 'unknown', reason: 'no_receipt' };
  const match = RECEIPT_COMMIT_LINE.exec(body);
  if (!match || match[1].length < MIN_ABBREVIATED_SHA) return { state: 'unknown', reason: 'bad_reviewed_commit' };
  return { state: 'receipt_comment', commitPrefix: match[1].toLowerCase() };
}

/**
 * @param {object[]} statusComments parsed status comments (newest last)
 * @param {string} head lowercase sha
 */
function latestStatusForSha(statusComments, head) {
  for (let i = statusComments.length - 1; i >= 0; i -= 1) {
    const row = statusComments[i];
    if (row.commitSha === head) return row;
  }
  return null;
}

/**
 * @param {object} receipt
 * @param {object|null} status
 */
function reconcileReceiptWithStatus(receipt, status) {
  if (!status) {
    return { covered: false, blocked: true, reason: 'missing_status_for_receipt' };
  }
  if (status.commitSha !== receipt.commitSha) {
    return { covered: false, blocked: true, reason: 'status_commit_mismatch' };
  }
  if (status.status === 'running') {
    return { covered: false, blocked: false, reason: 'review_running' };
  }
  if (!status.findingsComplete) {
    return { covered: false, blocked: true, reason: 'incomplete_finding_metadata' };
  }
  if (status.status !== 'completed') {
    return { covered: false, blocked: false, reason: 'status_not_completed' };
  }
  return {
    covered: true,
    blocked: false,
    reason: status.hasAnyFindings ? 'receipt_with_findings' : 'receipt_clean',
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

  const commentReceiptForHead = issueComments
    .map(parseCodexReceiptComment)
    .find((r) => r.state === 'receipt_comment' && head.startsWith(r.commitPrefix));
  const receiptForHead = receipts.find((r) => r.commitSha === head);
  if (receiptForHead) {
    const status = latestStatusForSha(statusComments, head);
    const reconciled = reconcileReceiptWithStatus(receiptForHead, status);
    return {
      covered: reconciled.covered,
      stale: false,
      blocked: reconciled.blocked,
      reason: reconciled.reason,
      reviewSha: head,
    };
  }

  const latestStatus = latestStatusForSha(statusComments, head);
  if (commentReceiptForHead) {
    const reconciled = reconcileReceiptWithStatus({ commitSha: head }, latestStatus);
    // A comment receipt only ever carries a clean result; findings arrive as pull reviews, so a status that
    // reports findings next to it is inconsistent and must not count as coverage.
    if (reconciled.covered && (latestStatus.hasAnyFindings || latestStatus.hasUnresolvedFindings)) {
      return { covered: false, stale: false, blocked: true, reason: 'comment_receipt_status_findings', reviewSha: head };
    }
    return {
      covered: reconciled.covered,
      stale: false,
      blocked: reconciled.blocked,
      reason: reconciled.covered ? 'receipt_comment_clean' : reconciled.reason,
      reviewSha: head,
    };
  }
  if (
    ENABLE_STATUS_ONLY_CLEAN_COVERAGE
    && latestStatus
    && latestStatus.status === 'completed'
    && latestStatus.findingsComplete
    && latestStatus.hasAnyFindings === false
    && latestStatus.hasUnresolvedFindings === false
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
  ENABLE_STATUS_ONLY_CLEAN_COVERAGE,
  isCodexBotLogin,
  parseCodexStatusComment,
  parseCodexReceiptReview,
  parseCodexReceiptComment,
  assessCodexCoverage,
  reconcileReceiptWithStatus,
  latestStatusForSha,
};
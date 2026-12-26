'use strict';

const {
  isCopilotLogin,
  isTrustedCursorReview,
  loginOf,
  assessCursorReviewStatus,
  assessPrimaryReviewLifecycle,
  PRIMARY_PHASE,
} = require('./pr_review_request_lib');
const { isCodexBotLogin } = require('./codex_review_adapter');
/** `cursorLogin` — identity the Cursor fallback agent posts as (`reviewers.cursor.reviewerLogin`). */
function classifyReviewer(login, body = '', cursorLogin = null) {
  if (isCopilotLogin(login)) return 'copilot';
  if (isCodexBotLogin(login)) return 'codex';
  if (login === 'pawpet-claude' && String(body || '').includes('<!-- claude-secondary-review:v1 -->')) {
    return 'claude';
  }
  return isTrustedCursorReview(login, body, cursorLogin) ? 'cursor' : 'human';
}

// The ruleset's Copilot request lands seconds after the PR opens; until then a young PR is not "no review".
const COPILOT_REQUEST_GRACE_MS = 3 * 60 * 1000;
/** After a Copilot review is submitted, inline threads may lag; merging is blocked until this elapses. */
const COPILOT_REVIEW_QUIESCENCE_MS = 3 * 60 * 1000;
/** Same as the `wait` / `gate` default timeout: after this a pending Copilot review counts as unavailable. */
const COPILOT_WAIT_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * A pending request wins over an earlier review: GitHub keeps Copilot in `requested_reviewers`
 * until the (re-)review is submitted, so threads from that review are not in yet.
 */
function assessCopilotStatus({ reviews, reviewComments, requestedReviewers, createdAt, now = Date.now() }) {
  const copilotComments = (reviewComments || []).filter((c) => isCopilotLogin(loginOf(c)));
  if ((requestedReviewers || []).some((r) => isCopilotLogin(loginOf(r)))) {
    return { state: 'pending', reason: 'review_requested', inlineCommentCount: copilotComments.length };
  }
  if ((reviews || []).some((r) => isCopilotLogin(loginOf(r)))) {
    return { state: 'complete', reason: 'review_submitted', inlineCommentCount: copilotComments.length };
  }
  if (copilotComments.length > 0) {
    return { state: 'complete', reason: 'inline_comments_only', inlineCommentCount: copilotComments.length };
  }
  const age = createdAt ? now - Date.parse(createdAt) : Infinity;
  if (age < COPILOT_REQUEST_GRACE_MS) {
    return { state: 'pending', reason: 'awaiting_request', inlineCommentCount: 0 };
  }
  return { state: 'absent', reason: 'no_review', inlineCommentCount: 0 };
}

/** Latest Copilot review submission time (epoch ms), or null when none. */
function latestCopilotReviewSubmittedAt(reviews) {
  let latest = null;
  for (const review of reviews || []) {
    if (!isCopilotLogin(loginOf(review))) continue;
    const ts = Date.parse(review.submitted_at || review.created_at || '');
    if (!Number.isFinite(ts)) continue;
    if (latest === null || ts > latest) latest = ts;
  }
  return latest;
}

/**
 * Temporary merge block after Copilot submits a review (overview before inline threads).
 * Driven only by REST review submission times — not by a pending re-request or Cursor fallback.
 * Distinct from unavailable-review exit `3`; must not bypass on timeout while active.
 */
function assessCopilotQuiescence({ reviews, now = Date.now() }) {
  const submittedAt = latestCopilotReviewSubmittedAt(reviews);
  if (submittedAt === null) {
    return { active: false, reason: 'no_submitted_review' };
  }
  const untilMs = submittedAt + COPILOT_REVIEW_QUIESCENCE_MS;
  if (now < untilMs) {
    return {
      active: true,
      reason: 'awaiting_thread_publication',
      latestReviewSubmittedAt: new Date(submittedAt).toISOString(),
      untilMs,
      remainingMs: untilMs - now,
    };
  }
  return { active: false, reason: 'elapsed', latestReviewSubmittedAt: new Date(submittedAt).toISOString() };
}

function normalizeReviewThread(thread, { cursorLogin = null } = {}) {
  const comments = thread?.comments?.nodes || [];
  const first = comments[0] || {};
  const author = first.author?.login || 'unknown';
  return {
    isResolved: Boolean(thread?.isResolved),
    reviewer: classifyReviewer(author, first.body, cursorLogin),
    author,
    path: first.path || null,
    line: first.line ?? null,
    body: first.body || '',
    url: first.url || null,
    commentCount: comments.length,
  };
}

function normalizeReviewThreads(graphqlThreads, options = {}) {
  return (graphqlThreads || []).map((thread) => normalizeReviewThread(thread, options));
}

/**
 * One `reviewThreads` page. `gh api graphql` can exit 0 with an `errors` array and no `data`:
 * that must throw, never read as zero threads.
 */
function readReviewThreadPage(graphql, prNumber) {
  if (Array.isArray(graphql?.errors) && graphql.errors.length > 0) {
    throw new Error(`review threads query failed: ${graphql.errors.map((e) => e.message).join('; ')}`);
  }
  const connection = graphql?.data?.repository?.pullRequest?.reviewThreads;
  if (!connection || !Array.isArray(connection.nodes)) {
    throw new Error(`review threads query returned no reviewThreads for PR #${prNumber}`);
  }
  const nextCursor = connection.pageInfo?.hasNextPage ? connection.pageInfo.endCursor || null : null;
  if (connection.pageInfo?.hasNextPage && !nextCursor) {
    throw new Error(`review threads page for PR #${prNumber} has a next page but no cursor`);
  }
  return { nodes: connection.nodes, nextCursor };
}

const CURSOR_NOT_EVALUATED = Object.freeze({
  state: 'skipped',
  reason: 'not_evaluated',
  inlineCommentCount: 0,
  reviewerLogin: null,
  supersedesCopilot: false,
});

/**
 * `readyForTriage` — `threads` is the full set to triage: no automated review (Copilot, or the Cursor
 *   fallback on agent-authored PRs) in progress, or the wait timed out and it counts as unavailable.
 * `mergeReady` — no automated review in progress and nothing unresolved.
 */
function buildCollectReport({
  prNumber,
  copilot: copilotRaw,
  cursor = CURSOR_NOT_EVALUATED,
  copilotQuiescence = { active: false, reason: 'not_evaluated' },
  primaryLifecycle = { required: false, mergeAllowed: true, phase: PRIMARY_PHASE.NOT_REQUIRED, reason: 'not_evaluated' },
  threads,
  timedOut = false,
}) {
  const unresolvedThreads = threads.filter((thread) => !thread.isResolved);
  const countBy = (reviewer) => unresolvedThreads.filter((thread) => thread.reviewer === reviewer).length;

  // The runner withdrew Copilot for the fallback; a request it could not delete must not stall babysit.
  const copilot = cursor.supersedesCopilot && copilotRaw.state === 'pending'
    ? { ...copilotRaw, state: 'skipped', reason: 'superseded_by_cursor_fallback' }
    : copilotRaw;
  const copilotPending = copilot.state === 'pending';
  const cursorPending = cursor.state === 'pending';
  const copilotUnavailable = copilotPending && timedOut;
  const cursorUnavailable =
    cursor.state === 'unavailable' || (cursorPending && timedOut);
  const cursorBlocked = cursor.state === 'blocked';
  const anyPending = copilotPending || cursorPending;
  const readyForTriage = !anyPending || timedOut;
  const quiescenceBlocksMerge = Boolean(copilotQuiescence.active);
  const primaryLifecycleBlocksMerge =
    Boolean(primaryLifecycle.required) && !primaryLifecycle.mergeAllowed;
  const mergeReady =
    !anyPending &&
    !cursorUnavailable &&
    !cursorBlocked &&
    !quiescenceBlocksMerge &&
    !primaryLifecycleBlocksMerge &&
    unresolvedThreads.length === 0;

  const warnings = [];
  if (quiescenceBlocksMerge) {
    warnings.push(
      'Copilot review quiescence — triage threads now; merge blocked until inline publication window elapses (not Copilot unavailable).'
    );
  }
  if (copilotUnavailable) {
    warnings.push(
      'Copilot review still pending after the wait timeout — treat Copilot as unavailable (pr-review-cost-efficiency.md §Copilot unavailable) and triage the threads present.'
    );
  } else if (copilotPending) {
    warnings.push('Copilot review in progress — more threads may arrive. Run `wait` before triage or merge.');
  }
  if (primaryLifecycleBlocksMerge) {
    warnings.push(
      `Primary review lifecycle not satisfied (${primaryLifecycle.phase}: ${primaryLifecycle.reason}) — merge blocked (babysit gate exit 7).`
    );
  }
  if (cursor.state === 'blocked') {
    warnings.push(
      `Automated review configuration blocked (${cursor.reason}) — fix credentials or reconcile launch before merge.`
    );
  } else if (cursor.state === 'unavailable') {
    warnings.push(
      `No automated review ran (${cursor.reason}) — treat review as unavailable (pr-review-cost-efficiency.md §Copilot unavailable) and triage the threads present.`
    );
  } else if (cursorUnavailable) {
    warnings.push(
      'Cursor fallback review still pending after the wait timeout — treat it as unavailable (pr-review-cost-efficiency.md §Copilot unavailable) and triage the threads present.'
    );
  } else if (cursorPending) {
    warnings.push('Cursor fallback review in progress (agent-authored PR) — more threads may arrive. Run `wait` before triage or merge.');
  }

  return {
    prNumber,
    reviewers: { copilot, cursor },
    threads: unresolvedThreads,
    summary: {
      unresolvedCount: unresolvedThreads.length,
      copilotCount: countBy('copilot'),
      cursorCount: countBy('cursor'),
      humanCount: countBy('human'),
    },
    readyForTriage,
    mergeReady,
    copilotQuiescence,
    primaryLifecycle,
    primaryLifecycleBlocksMerge,
    copilotUnavailable,
    cursorUnavailable,
    cursorBlocked,
    timedOut,
    warnings,
  };
}

/**
 * Why a secondary (Codex) review must not be requested yet, or null when the primary review is finished.
 * Shared by the babysit gate and the secondary request actuator, so every route applies the same order.
 * `copilotWaitExpired` — Copilot was asked and never answered; it counts as unavailable, as in `gate`.
 */
function primaryReviewHold(report, { copilotWaitExpired = false } = {}) {
  if (report.summary.unresolvedCount > 0) return 'unresolved_review_threads';
  if (report.primaryLifecycleBlocksMerge) return `primary_lifecycle_${report.primaryLifecycle?.phase || 'unknown'}`;
  if (report.copilotQuiescence?.active) return 'copilot_quiescence';
  if (report.readyForTriage) return null;
  const onlyCopilotPending = report.reviewers.cursor.state !== 'pending';
  return copilotWaitExpired && onlyCopilotPending ? null : 'primary_review_pending';
}

/** Copilot has been requested for at least `timeoutMs` (latest request in the issue timeline). */
function isCopilotWaitExpired({ timeline, timeoutMs = COPILOT_WAIT_TIMEOUT_MS, now = Date.now() }) {
  let latest = null;
  for (const event of timeline || []) {
    if (event?.event !== 'review_requested' || !isCopilotLogin(event.requested_reviewer?.login)) continue;
    const ts = Date.parse(event.created_at || '');
    if (Number.isFinite(ts) && (latest === null || ts > latest)) latest = ts;
  }
  return latest !== null && now - latest >= timeoutMs;
}

function parsePrRef(prRef, defaultOwner, defaultRepo) {
  const raw = String(prRef || '').trim();
  if (!raw) {
    throw new Error('PR reference is required');
  }

  const urlMatch = raw.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2], number: Number(urlMatch[3]) };
  }

  const slugMatch = raw.match(/^([^/#]+)\/([^#]+)#(\d+)$/);
  if (slugMatch) {
    return { owner: slugMatch[1], repo: slugMatch[2], number: Number(slugMatch[3]) };
  }

  if (/^\d+$/.test(raw)) {
    if (!defaultOwner || !defaultRepo) {
      throw new Error('PR number requires default owner/repo from gh context');
    }
    return { owner: defaultOwner, repo: defaultRepo, number: Number(raw) };
  }

  throw new Error(`Could not parse PR reference: ${raw}`);
}

/** Same composition as fetchReviewSnapshot (without live GitHub); for tests and tooling. */
function buildReviewCollectReport({
  prNumber,
  pull = {},
  reviews = [],
  reviewComments = [],
  issueComments = [],
  threads = [],
  timedOut = false,
  now = Date.now(),
  cursor: cursorInput = null,
}) {
  const cursor =
    cursorInput ?? assessCursorReviewStatus({ issueComments, reviews, reviewComments });
  const requestedReviewers = pull.requested_reviewers || [];
  const copilot = assessCopilotStatus({
    reviews,
    reviewComments,
    requestedReviewers,
    createdAt: pull.created_at,
    now,
  });
  const copilotQuiescence = assessCopilotQuiescence({ reviews, now });
  const primaryLifecycle = assessPrimaryReviewLifecycle({
    pull,
    issueComments,
    reviews,
    reviewComments,
  });
  return buildCollectReport({
    prNumber,
    copilot,
    copilotQuiescence,
    primaryLifecycle,
    cursor,
    threads,
    timedOut,
  });
}

module.exports = {
  COPILOT_REQUEST_GRACE_MS,
  COPILOT_REVIEW_QUIESCENCE_MS,
  classifyReviewer,
  isCopilotLogin,
  assessCopilotStatus,
  latestCopilotReviewSubmittedAt,
  assessCopilotQuiescence,
  normalizeReviewThreads,
  buildCollectReport,
  buildReviewCollectReport,
  primaryReviewHold,
  isCopilotWaitExpired,
  COPILOT_WAIT_TIMEOUT_MS,
  parsePrRef,
  readReviewThreadPage,
};

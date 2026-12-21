'use strict';

/**
 * Owner scope acknowledgment via an APPROVING pull request review on the PR head.
 * Reusable by execute-plan scope (WP7a) and future unified safety gate (#1980).
 * Carry-forward across rebase when base drift does not overlap (scope-ack hybrid).
 */

const { canCarryForwardScopeAck } = require('./execute_plan_scope_base_drift');

function reviewSubmittedMs(review) {
  if (!review || !review.submitted_at) return 0;
  const ms = Date.parse(review.submitted_at);
  return Number.isFinite(ms) ? ms : 0;
}

/** Newest-first: `submitted_at`, then review `id` (matches `execute_plan_observe.js`). */
function compareReviewsNewestFirst(a, b) {
  const byTime = reviewSubmittedMs(b) - reviewSubmittedMs(a);
  if (byTime !== 0) return byTime;
  return Number(b.id) - Number(a.id);
}

function isNewerReview(candidate, incumbent) {
  return !incumbent || compareReviewsNewestFirst(candidate, incumbent) < 0;
}

/**
 * @param {object} review  GitHub pull request review
 * @param {{ headSha: string, owners: string[], botLogin: string }} opts
 * @returns {boolean}
 */
function qualifiesOwnerScopeAck(review, { headSha, owners, botLogin }) {
  if (!review || String(review.state).toUpperCase() !== 'APPROVED') return false;
  if (review.commit_id !== headSha) return false;
  const login = review.user && review.user.login;
  if (!login || login === botLogin) return false;
  return (owners || []).includes(login);
}

/** Latest review per owner on `headSha`; scope ack only if that review is APPROVING. */
function findOwnerScopeAckReview(reviews, opts) {
  const latestByOwner = new Map();
  for (const r of reviews || []) {
    if (!r || r.commit_id !== opts.headSha) continue;
    const login = r.user && r.user.login;
    if (!login || login === opts.botLogin) continue;
    if (!(opts.owners || []).includes(login)) continue;
    const prev = latestByOwner.get(login);
    if (isNewerReview(r, prev)) latestByOwner.set(login, r);
  }
  for (const login of opts.owners || []) {
    const latest = latestByOwner.get(login);
    if (latest && qualifiesOwnerScopeAck(latest, opts)) return latest;
  }
  return null;
}

function latestReviewsByOwnerOnHead(reviews, { headSha, owners, botLogin }) {
  const latestByOwner = new Map();
  for (const r of reviews || []) {
    if (!r || r.commit_id !== headSha) continue;
    const login = r.user && r.user.login;
    if (!login || login === botLogin) continue;
    if (!(owners || []).includes(login)) continue;
    const prev = latestByOwner.get(login);
    if (isNewerReview(r, prev)) latestByOwner.set(login, r);
  }
  return latestByOwner;
}

/** Newest owner APPROVED review on a pre-rebase head where that approval was not superseded on that commit. */
function findCarryForwardApprovedReview(reviews, ownerLogin, { headSha, botLogin }) {
  const latestByCommit = new Map();
  for (const r of reviews || []) {
    if (!r || r.commit_id === headSha) continue;
    const login = r.user && r.user.login;
    if (login !== ownerLogin || login === botLogin) continue;
    const prev = latestByCommit.get(r.commit_id);
    if (isNewerReview(r, prev)) latestByCommit.set(r.commit_id, r);
  }
  const candidates = [...latestByCommit.values()].sort(compareReviewsNewestFirst);
  for (const latest of candidates) {
    if (String(latest.state).toUpperCase() === 'APPROVED') return latest;
  }
  return null;
}

function latestOnHeadBlocksCarryForward(review) {
  const state = review && String(review.state).toUpperCase();
  return state === 'CHANGES_REQUESTED' || state === 'DISMISSED';
}

const NON_SUBSTANTIVE_REVIEW_STATES = new Set(['COMMENTED', 'PENDING']);

/** Newest owner review that is not a comment-only / pending placeholder (any commit on the PR). */
function ownersLatestSubstantiveReview(reviews, ownerLogin, botLogin) {
  let latest = null;
  for (const r of reviews || []) {
    const login = r.user && r.user.login;
    if (login !== ownerLogin || login === botLogin) continue;
    const state = String(r.state).toUpperCase();
    if (NON_SUBSTANTIVE_REVIEW_STATES.has(state)) continue;
    if (isNewerReview(r, latest)) latest = r;
  }
  return latest;
}

/** Carry-forward allowed only when the candidate approval is still the owner's latest substantive review. */
function carryForwardCandidateStillAuthoritative(reviews, candidate, ownerLogin, botLogin) {
  if (!candidate) return false;
  const latest = ownersLatestSubstantiveReview(reviews, ownerLogin, botLogin);
  return latest != null && Number(latest.id) === Number(candidate.id);
}

/**
 * Resolves owner scope ack on the current head, or carry-forward from a pre-rebase approval.
 * @param {object} client  execute_plan_github client (compare + blob SHAs)
 * @param {object[]} reviews
 * @param {{ headSha: string, owners: string[], botLogin: string, baseRef: string, prChangedPaths: string[] }} opts
 */
async function resolveOwnerScopeAckReview(client, reviews, opts) {
  const onHead = findOwnerScopeAckReview(reviews, opts);
  if (onHead) return onHead;

  const latestOnHead = latestReviewsByOwnerOnHead(reviews, opts);
  for (const login of opts.owners || []) {
    const latest = latestOnHead.get(login);
    if (latest && latestOnHeadBlocksCarryForward(latest)) continue;

    const candidate = findCarryForwardApprovedReview(reviews, login, opts);
    if (!candidate) continue;
    if (!carryForwardCandidateStillAuthoritative(reviews, candidate, login, opts.botLogin)) continue;

    const carry = await canCarryForwardScopeAck(client, {
      baseRef: opts.baseRef,
      approvedHeadSha: candidate.commit_id,
      currentHeadSha: opts.headSha,
      prChangedPaths: opts.prChangedPaths || [],
    });
    if (carry.ok) return candidate;
  }
  return null;
}

module.exports = {
  qualifiesOwnerScopeAck,
  findOwnerScopeAckReview,
  resolveOwnerScopeAckReview,
  latestReviewsByOwnerOnHead,
  findCarryForwardApprovedReview,
  latestOnHeadBlocksCarryForward,
  ownersLatestSubstantiveReview,
  carryForwardCandidateStillAuthoritative,
};

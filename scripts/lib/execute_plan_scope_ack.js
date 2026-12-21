'use strict';

/**
 * Owner scope acknowledgment via an APPROVING pull request review on the PR head.
 * Reusable by execute-plan scope (WP7a) and future unified safety gate (#1980).
 * Carry-forward across rebase when base drift does not overlap (scope-ack hybrid).
 */

const { canCarryForwardScopeAck } = require('./execute_plan_scope_base_drift');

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
  const list = [...(reviews || [])].sort((a, b) => Number(b.id) - Number(a.id));
  for (const r of list) {
    if (!r || r.commit_id !== opts.headSha) continue;
    const login = r.user && r.user.login;
    if (!login || login === opts.botLogin) continue;
    if (!(opts.owners || []).includes(login)) continue;
    if (!latestByOwner.has(login)) latestByOwner.set(login, r);
  }
  for (const login of opts.owners || []) {
    const latest = latestByOwner.get(login);
    if (latest && qualifiesOwnerScopeAck(latest, opts)) return latest;
  }
  return null;
}

function latestReviewsByOwnerOnHead(reviews, { headSha, owners, botLogin }) {
  const latestByOwner = new Map();
  const list = [...(reviews || [])].sort((a, b) => Number(b.id) - Number(a.id));
  for (const r of list) {
    if (!r || r.commit_id !== headSha) continue;
    const login = r.user && r.user.login;
    if (!login || login === botLogin) continue;
    if (!(owners || []).includes(login)) continue;
    if (!latestByOwner.has(login)) latestByOwner.set(login, r);
  }
  return latestByOwner;
}

function findNewestApprovedReviewOnOtherHead(reviews, ownerLogin, { headSha, botLogin }) {
  const list = [...(reviews || [])].sort((a, b) => Number(b.id) - Number(a.id));
  for (const r of list) {
    if (!r || r.commit_id === headSha) continue;
    const login = r.user && r.user.login;
    if (login !== ownerLogin || login === botLogin) continue;
    if (String(r.state).toUpperCase() !== 'APPROVED') continue;
    return r;
  }
  return null;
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
    if (latest && String(latest.state).toUpperCase() === 'CHANGES_REQUESTED') continue;

    const candidate = findNewestApprovedReviewOnOtherHead(reviews, login, opts);
    if (!candidate) continue;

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
  findNewestApprovedReviewOnOtherHead,
};

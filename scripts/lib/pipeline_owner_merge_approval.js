'use strict';

/**
 * Owner approval to merge one PR (GITHUB-ISSUE-WORKFLOW-D-012).
 *
 * The owner posts a comment on the PR whose whole text is `Approve merge of #<that PR>`. It replaces
 * engine launch evidence for `merge` only. Stage, holds and pending launches still apply.
 */
const APPROVAL_COMMENT = /^approve merge of #([1-9]\d*)[.!]?$/i;

/**
 * Written by the owner in person: not through a GitHub App acting for them, and never edited (anyone
 * with write access can edit a comment without changing its author).
 */
function isUntouchedOwnerComment(comment, owner) {
  const login = String(comment?.user?.login || '').trim().toLowerCase();
  return (
    login === owner &&
    !comment.performed_via_github_app &&
    Boolean(comment.created_at) &&
    comment.updated_at === comment.created_at
  );
}

/**
 * @param {{ pullComments?: object[], owner?: string, pullNumber?: number }} input
 * @returns {boolean} false whenever the owner or the PR number is unknown
 */
function hasOwnerMergeApproval({ pullComments, owner, pullNumber }) {
  const ownerLogin = String(owner || '').trim().toLowerCase();
  if (!ownerLogin || !Number.isInteger(pullNumber) || pullNumber <= 0) {
    return false;
  }
  return (pullComments || []).some((comment) => {
    const match = APPROVAL_COMMENT.exec(String(comment?.body || '').trim());
    return match !== null && Number(match[1]) === pullNumber && isUntouchedOwnerComment(comment, ownerLogin);
  });
}

module.exports = { hasOwnerMergeApproval };

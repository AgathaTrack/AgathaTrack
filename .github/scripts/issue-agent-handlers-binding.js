'use strict';

/**
 * Issue-agent handlers: delivery binding (#3088 review)
 *
 * Which issue a merged PR delivers is fixed by immutable merge-time evidence: the squash commit on main.
 * On this repo the squash message is built from the PR's commit messages (squash_merge_commit_message =
 * COMMIT_MESSAGES), so its subject is the PR title as it was at merge, and the `(#n)` it writes there is
 * the delivery declaration. The primary is that `(#n)`. A later PR title or body edit therefore cannot
 * move the primary; it can only make the binding fail closed, because the primary must still be one of
 * the PR's references. Every other reference is contextual and gets no lifecycle write. A PR with
 * references and no such `(#n)` writes nothing: the handlers fail closed on a null primary.
 */
const { parseLinkedIssues } = require('./issue-agent-handlers-shared');

/**
 * Reads the merge commit's message: { subject, refs } where refs are the Refs/Fixes/Closes/Resolves
 * numbers in that message, excluding the PR's own number. Null when the commit cannot be read or is
 * empty (fail closed).
 */
async function readMergeEvidence({ api, owner, repo, mergeSha, prNumber, token }) {
  if (!mergeSha) {
    return null;
  }
  let message;
  try {
    message = await api.fetchCommitMessage(owner, repo, mergeSha, token);
  } catch (error) {
    console.error(`PR #${prNumber}: merge commit unreadable, no delivery binding (${error.message})`);
    return null;
  }
  const text = String(message || '');
  if (!text.trim()) {
    return null;
  }
  return {
    subject: text.split('\n')[0],
    refs: parseLinkedIssues(text).filter((n) => n !== Number(prNumber)),
  };
}

/** The `(#n)` the merge-time subject writes (the PR's own number excluded), or null when absent or several. */
function subjectDeliveryNumber(subject, prNumber) {
  const named = [...String(subject || '').matchAll(/\(#(\d+)\)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => n !== Number(prNumber));
  const unique = [...new Set(named)];
  return unique.length === 1 ? unique[0] : null;
}

/**
 * Binding for one merged PR. `refs` is the PR's reference set: the merge commit's references plus the
 * current body's, so every named issue is at least visible. `primary` is the issue the merge-time subject
 * delivers, when it writes one. `reason` is set when the binding must fail closed: the merge commit is
 * unreadable, or the subject delivers an issue the PR does not reference.
 */
async function mergeBinding({ api, owner, repo, mergeSha, prNumber, token, bodyText }) {
  const evidence = await readMergeEvidence({ api, owner, repo, mergeSha, prNumber, token });
  if (!evidence) {
    return { refs: [], primary: null, reason: 'merge commit unreadable or empty' };
  }
  const bodyRefs = parseLinkedIssues(bodyText || '').filter((n) => n !== Number(prNumber));
  const refs = [...new Set([...evidence.refs, ...bodyRefs])];
  const primary = subjectDeliveryNumber(evidence.subject, prNumber);
  if (primary != null && !refs.includes(primary)) {
    return { refs, primary: null, reason: `merge-time title names #${primary}, which the PR does not reference` };
  }
  return { refs, primary, reason: null };
}

module.exports = { readMergeEvidence, mergeBinding, subjectDeliveryNumber };

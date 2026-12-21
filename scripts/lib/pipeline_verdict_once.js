'use strict';

/**
 * One verdict per run (PIPE-V2-D-REV3-011, PIPE-V2-D-REV3-013, #3136). The engine counts only the
 * first reveal of a run's nonce, so a later verdict is silently ignored. The CLI refuses it instead, and
 * tells the worker to stop. A lookup that fails or is cut short refuses too (fail closed), so no second
 * verdict is posted on a guess.
 */

const { parseVerdict } = require('../issue_pipeline_v2_verdict');
const { commitOf } = require('../issue_pipeline_v2_secrets');

/** The first verdict in `comments` posted with this run's nonce, or null. */
function priorVerdictForRun(comments, nonce) {
  const commit = commitOf(String(nonce).toLowerCase());
  for (const comment of comments || []) {
    const verdict = parseVerdict(comment.body);
    if (verdict && commitOf(verdict.nonce) === commit) return verdict;
  }
  return null;
}

/** Throws when this run already posted a verdict, or when the comments cannot all be read. */
async function assertNoPriorVerdict({ listComments, nonce }) {
  let comments;
  try {
    comments = await listComments();
  } catch (error) {
    throw new Error(
      `could not check whether this run already recorded a verdict (${error.message || error}); ` +
        'no verdict posted — retry the same command',
    );
  }
  const prior = priorVerdictForRun(comments, nonce);
  if (prior) {
    throw new Error(
      `this run already recorded \`${prior.kind} ${prior.value}\`; a run records one verdict, so stop here ` +
        '(no verdict posted, no further merges, babysitting or verdicts in this run)',
    );
  }
}

module.exports = { assertNoPriorVerdict, priorVerdictForRun };

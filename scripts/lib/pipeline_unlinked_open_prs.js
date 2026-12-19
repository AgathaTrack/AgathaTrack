'use strict';

/**
 * Open pipeline-authored PRs mentioned on an issue but without Refs/Fixes/Closes (spin-offs).
 * @module scripts/lib/pipeline_unlinked_open_prs
 */

const { rest } = require('../../.github/scripts/github-project-lib');
const { fetchAllPages } = require('../issue_pipeline_v2_comments');
const {
  collectCrossReferencedPrNumbers,
  collectMentionedPrNumbers,
  prLinksIssue,
} = require('./list_linked_prs');
const { isAutoBabysitTarget, isPipelineLogin } = require('./auto_babysit_scope');

async function loadMentionedPrNumbers({ owner, repo, issueNumber, token, restFn, comments, timeline }) {
  const issueComments =
    comments != null
      ? comments
      : await fetchAllPages({
          path: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/comments`,
          token,
          restFn,
        });
  const events =
    timeline != null
      ? timeline
      : await fetchAllPages({
          path: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/timeline`,
          token,
          restFn,
        });
  const numbers = new Set([
    ...collectMentionedPrNumbers(issueComments, owner, repo),
    ...collectCrossReferencedPrNumbers(events, owner, repo),
  ]);
  return numbers;
}

/**
 * `strict` makes a failed PR fetch throw instead of skipping that PR, for callers that must not act on an
 * incomplete list (a babysit run's target lookup).
 * @returns {Promise<Array<{ number: number, author: string, base: string|null }>>}
 */
async function listUnlinkedOpenPipelinePrs({
  owner,
  repo,
  issueNumber,
  token,
  restFn = rest,
  comments,
  timeline,
  strict = false,
  autoBabysitOnly = false,
}) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const mentioned = await loadMentionedPrNumbers({
    owner,
    repo,
    issueNumber,
    token,
    restFn,
    comments,
    timeline,
  });
  const out = [];
  for (const number of [...mentioned].sort((a, b) => a - b)) {
    let pull;
    try {
      pull = await restFn('GET', `${base}/pulls/${number}`, token);
    } catch (error) {
      if (strict) {
        throw new Error(`unlinked-pr-lookup-failed: PR #${number}: ${error.message}`);
      }
      continue;
    }
    if (!pull || pull.state !== 'open') {
      continue;
    }
    const author = pull.user?.login;
    if (!isPipelineLogin(author)) {
      continue;
    }
    if ((autoBabysitOnly && !isAutoBabysitTarget(pull)) || prLinksIssue(pull, issueNumber)) {
      continue;
    }
    out.push({ number, author, base: pull.base?.ref ?? null });
  }
  return out;
}

module.exports = {
  listUnlinkedOpenPipelinePrs,
  loadMentionedPrNumbers,
};
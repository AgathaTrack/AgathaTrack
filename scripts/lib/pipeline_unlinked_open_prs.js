'use strict';

/**
 * Open pipeline-authored PRs mentioned on an issue but without Refs/Fixes/Closes (spin-offs).
 * @module scripts/lib/pipeline_unlinked_open_prs
 */

const { rest } = require('../../.github/scripts/github-project-lib');
const {
  collectMentionedPrNumbers,
  prLinksIssue,
} = require('./list_linked_prs');
const { isPipelineLogin } = require('./auto_babysit_scope');

/**
 * @returns {Promise<Array<{ number: number, author: string }>>}
 */
async function listUnlinkedOpenPipelinePrs({
  owner,
  repo,
  issueNumber,
  token,
  restFn = rest,
  comments,
}) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const mentioned = collectMentionedPrNumbers(comments, owner, repo);
  const out = [];
  for (const number of [...mentioned].sort((a, b) => a - b)) {
    let pull;
    try {
      pull = await restFn('GET', `${base}/pulls/${number}`, token);
    } catch {
      continue;
    }
    if (!pull || pull.state !== 'open') {
      continue;
    }
    const author = pull.user?.login;
    if (!isPipelineLogin(author)) {
      continue;
    }
    if (prLinksIssue(pull, issueNumber)) {
      continue;
    }
    out.push({ number, author });
  }
  return out;
}

module.exports = {
  listUnlinkedOpenPipelinePrs,
};
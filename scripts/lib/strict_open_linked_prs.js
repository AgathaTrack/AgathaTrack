'use strict';

const { prLinksIssue } = require('./list_linked_prs');

const DEFAULT_PAGE_CAP = 50;

class LinkedPrVerificationError extends Error {
  constructor(reason, detail) {
    super(reason);
    this.name = 'LinkedPrVerificationError';
    this.reason = reason;
    this.detail = detail || null;
  }
}

/** Paginate open PRs for hard gates. Fails closed on incomplete Link chains or caps. */
async function listOpenPullsStrict(client, { pageCap = DEFAULT_PAGE_CAP } = {}) {
  if (!client || typeof client.listOpenPullsStrict !== 'function') {
    throw new LinkedPrVerificationError('linked-pr-verification-failed', 'client.listOpenPullsStrict missing');
  }
  return client.listOpenPullsStrict({ pageCap });
}

/** Open linked PRs for issueNumber; throws LinkedPrVerificationError on verification failure. */
async function findOpenLinkedPrsStrict(client, issueNumber, listOpen = listOpenPullsStrict) {
  const pulls = await listOpen(client);
  return pulls.filter((pr) => prLinksIssue(pr, issueNumber));
}

module.exports = {
  LinkedPrVerificationError,
  DEFAULT_PAGE_CAP,
  listOpenPullsStrict,
  findOpenLinkedPrsStrict,
};
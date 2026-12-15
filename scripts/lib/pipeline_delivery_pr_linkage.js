'use strict';

const { linksIssue } = require('./list_linked_prs');

const REFS_RE = /\b(?:refs|fixes|closes|resolves)\s+#(\d+)\b/gi;

/**
 * Delivery-linked issue numbers from PR title/body (PIPE-V2-D-LINK-001 style).
 * @param {{ title?: string, body?: string }} pr
 * @returns {number[]}
 */
function deliveryLinkedIssueNumbers(pr) {
  const text = `${pr?.title || ''}\n${pr?.body || ''}`;
  const numbers = new Set();
  let match;
  REFS_RE.lastIndex = 0;
  while ((match = REFS_RE.exec(text)) !== null) {
    const n = Number(match[1]);
    if (Number.isInteger(n) && n > 0) {
      numbers.add(n);
    }
  }
  return [...numbers];
}

/**
 * @param {{ title?: string, body?: string }} pr
 * @param {number} issueNumber
 */
function prDeliveryLinksIssue(pr, issueNumber) {
  return linksIssue(`${pr?.title || ''}\n${pr?.body || ''}`, issueNumber);
}

module.exports = {
  deliveryLinkedIssueNumbers,
  prDeliveryLinksIssue,
};
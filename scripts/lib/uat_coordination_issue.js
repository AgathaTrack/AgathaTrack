'use strict';

/**
 * GitHub issue number for PR-only UAT result comments (#313 by default).
 * Override with UAT_COORDINATION_ISSUE env / repo Actions variable.
 */
function resolveCoordinationIssue(issueOverride) {
  const issueNumber = Number(issueOverride || process.env.UAT_COORDINATION_ISSUE || '0');
  if (!Number.isInteger(issueNumber) || issueNumber < 1) {
    return null;
  }
  return issueNumber;
}

module.exports = {
  resolveCoordinationIssue,
};
'use strict';

const { listLaunchRecords } = require('../issue_pipeline_v2_launch');

/**
 * @typedef {'confirmed-eligible'|'confirmed-premature'|'unknown'} MergeEligibilityClass
 */

/**
 * Proxy when historical Stage at merge time is unavailable: confirmed engine
 * `v2:launch` purpose=delivery before PR merged_at (engine launches only from Ready).
 *
 * @param {{ comments?: object[], engineLogins?: string[], mergedAt: string|number, issueNumber: number }} input
 * @returns {MergeEligibilityClass}
 */
function classifyMergeCloseoutEligibility(input) {
  const mergedAtMs = typeof input.mergedAt === 'number' ? input.mergedAt : Date.parse(input.mergedAt);
  if (!Number.isFinite(mergedAtMs)) {
    return 'unknown';
  }
  const deliveryLaunches = listLaunchRecords({
    comments: input.comments,
    engineLogins: input.engineLogins,
  }).filter((r) => r.kind === 'launch' && r.purpose === 'delivery' && Number.isFinite(r.at));
  const beforeMerge = deliveryLaunches.filter((r) => r.at < mergedAtMs);
  if (beforeMerge.length > 0) {
    return 'confirmed-eligible';
  }
  return 'confirmed-premature';
}

module.exports = {
  classifyMergeCloseoutEligibility,
};
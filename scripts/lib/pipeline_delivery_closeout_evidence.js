'use strict';

const { listLaunchRecords } = require('../issue_pipeline_v2_launch');

/**
 * @typedef {'confirmed-eligible'|'confirmed-premature'|'unknown'} MergeEligibilityClass
 */

const OWNER_SHIP_CLOSEOUT_ADOPTION =
  /engine adoption.*(?:v2:delivered|post\s+v2:delivered|move\s+In\s+Main)|Option\s+1\s+for\s+closure/i;

/**
 * Owner `/ship-issue` option-1: explicit engine-adoption comment on the issue (D-V2-2).
 * @param {object[]|undefined} comments
 * @param {string|undefined} ownerAssignee
 */
function hasOwnerShipCloseoutAdoption(comments, ownerAssignee) {
  const owner = String(ownerAssignee || 'KanopeeKa')
    .trim()
    .toLowerCase();
  if (!owner) {
    return false;
  }
  for (let i = (comments || []).length - 1; i >= 0; i -= 1) {
    const comment = comments[i];
    const login = String(comment.user?.login || '')
      .trim()
      .toLowerCase();
    if (login !== owner) {
      continue;
    }
    if (OWNER_SHIP_CLOSEOUT_ADOPTION.test(comment.body || '')) {
      return true;
    }
  }
  return false;
}

/**
 * Proxy when historical Stage at merge time is unavailable: confirmed engine
 * `v2:launch` purpose=delivery before PR merged_at (engine launches only from Ready).
 *
 * @param {{ comments?: object[], engineLogins?: string[], mergedAt: string|number, issueNumber: number, labels?: string[], ownerAssignee?: string }} input
 * @returns {MergeEligibilityClass}
 */
function classifyMergeCloseoutEligibility(input) {
  const mergedAtMs = typeof input.mergedAt === 'number' ? input.mergedAt : Date.parse(input.mergedAt);
  if (!Number.isFinite(mergedAtMs)) {
    return 'unknown';
  }
  const labels = (input.labels || []).map((label) => String(label).trim().toLowerCase());
  if (
    labels.includes('ship-issue') &&
    labels.includes('delivery-issue') &&
    hasOwnerShipCloseoutAdoption(input.comments, input.ownerAssignee)
  ) {
    return 'confirmed-eligible';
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
  hasOwnerShipCloseoutAdoption,
};
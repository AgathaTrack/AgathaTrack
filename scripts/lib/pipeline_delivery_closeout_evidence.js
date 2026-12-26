'use strict';

const { listLaunchRecords, newestDeliveredCommentAt } = require('../issue_pipeline_v2_launch');
const { isAutoBabysitTarget, isPipelineLogin } = require('./auto_babysit_scope');
const {
  deliveryLaunchesBeforeMerge,
  pullAuthorMatchesLaunchedWorker,
} = require('./pipeline_delivery_worker_launch_evidence');

/**
 * @typedef {'confirmed-eligible'|'confirmed-premature'|'unknown'} MergeEligibilityClass
 */

/**
 * Structured owner adoption marker. Optional `pr=<n>` binds it to one PR (PIPE-V2 closeout, #3115).
 * Group 1 is the raw `pr=` value; undefined means a legacy bare marker.
 */
const SHIP_CLOSEOUT_ADOPTION_MARKER = /<!--\s*v2:ship-closeout-adoption(?:\s+pr=(\S*?))?\s*-->/i;
const OPTION_1_CLOSEOUT_LINE = /^\s*Option\s+1\s+for\s+closure\s*:?\s*$/i;
const OPTION_1_NEGATED_LINE =
  /^\s*.*\b(?:not|no|don't|do not|reject|decline|deny|refuse)\b.*Option\s+1\s+for\s+closure/i;

/**
 * Classify one owner comment's adoption evidence.
 *   null                     — no adoption (absent, or negated option-1 line)
 *   { legacy: true }         — unbound bare marker or `Option 1 for closure` line; time-windowed
 *   { legacy: false, pr }    — `pr=<n>` marker; pr is a number, or null when the value is malformed
 *
 * @param {string} body
 * @returns {null|{legacy: true}|{legacy: false, pr: number|null}}
 */
function shipCloseoutAdoptionForm(body) {
  const text = String(body || '');
  const marker = SHIP_CLOSEOUT_ADOPTION_MARKER.exec(text);
  if (marker) {
    if (marker[1] === undefined) {
      return { legacy: true };
    }
    return { legacy: false, pr: /^\d+$/.test(marker[1]) ? Number(marker[1]) : null };
  }
  for (const line of text.split(/\r?\n/)) {
    if (OPTION_1_NEGATED_LINE.test(line)) {
      return null;
    }
    if (OPTION_1_CLOSEOUT_LINE.test(line)) {
      return { legacy: true };
    }
  }
  return null;
}

/**
 * Owner `/ship-issue` option-1: structured marker or exact affirmative line (D-V2-2).
 * Does not bind to a PR; use hasOwnerShipCloseoutAdoption for merge-scoped decisions.
 * @param {string} body
 */
function commentHasShipCloseoutAdoption(body) {
  return shipCloseoutAdoptionForm(body) !== null;
}

/**
 * Owner adoption that authorises exactly one merge (#3115).
 *   - `pr=<n>` marker: authorises only PR n; no time bound.
 *   - Legacy bare marker or option-1 line: authorises the merge only when the comment was created
 *     strictly before that PR's merge and strictly after the newest `v2:delivered` on the issue.
 *   - Owner unset, or pull number unknown: fail closed (no adoption).
 *
 * @param {object[]|undefined} comments
 * @param {string|undefined} ownerAssignee configured owner login; no default
 * @param {{ pullNumber?: number, mergedAtMs: number, newestDeliveredAt?: number }} binding
 */
function hasOwnerShipCloseoutAdoption(comments, ownerAssignee, binding) {
  const owner = String(ownerAssignee || '')
    .trim()
    .toLowerCase();
  if (!owner) {
    return false;
  }
  const pullNumber = binding?.pullNumber;
  if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
    return false;
  }
  const mergedAtMs = binding.mergedAtMs;
  const newestDeliveredAt = Number.isFinite(binding.newestDeliveredAt) ? binding.newestDeliveredAt : 0;
  for (const comment of comments || []) {
    const login = String(comment.user?.login || '')
      .trim()
      .toLowerCase();
    if (login !== owner) {
      continue;
    }
    const form = shipCloseoutAdoptionForm(comment.body);
    if (!form) {
      continue;
    }
    if (!form.legacy) {
      if (form.pr === pullNumber) {
        return true;
      }
      continue;
    }
    const createdAt = Date.parse(comment.created_at);
    if (!Number.isFinite(createdAt)) {
      continue;
    }
    if (createdAt < mergedAtMs && createdAt > newestDeliveredAt) {
      return true;
    }
  }
  return false;
}

/**
 * Proxy when historical Stage at merge time is unavailable: confirmed engine
 * `v2:launch` purpose=delivery before PR merged_at (engine launches only from Ready).
 *
 * @param {{ comments?: object[], engineLogins?: string[], mergedAt: string|number, issueNumber: number, pullNumber?: number, mergeSha?: string, engineDeliveryPr?: boolean, labels?: string[], ownerAssignee?: string, pull?: object, config?: object }} input
 * @returns {MergeEligibilityClass}
 */
function classifyMergeCloseoutEligibility(input) {
  const mergedAtMs = typeof input.mergedAt === 'number' ? input.mergedAt : Date.parse(input.mergedAt);
  if (!Number.isFinite(mergedAtMs)) {
    return 'unknown';
  }
  const newestDeliveredAt = newestDeliveredCommentAt(input.comments);
  const labels = (input.labels || []).map((label) => String(label).trim().toLowerCase());
  if (
    labels.includes('ship-issue') &&
    labels.includes('delivery-issue') &&
    hasOwnerShipCloseoutAdoption(input.comments, input.ownerAssignee, {
      pullNumber: input.pullNumber,
      mergedAtMs,
      newestDeliveredAt,
    })
  ) {
    return 'confirmed-eligible';
  }
  const records = listLaunchRecords({
    comments: input.comments,
    engineLogins: input.engineLogins,
  });
  const mergeSha = String(input.mergeSha || '').toLowerCase();
  if (
    mergeSha &&
    records.some((r) => r.mergeSha === mergeSha && Number.isFinite(r.at) && r.at < mergedAtMs)
  ) {
    return 'confirmed-eligible';
  }
  const deliveryLaunches = deliveryLaunchesBeforeMerge({
    comments: input.comments,
    engineLogins: input.engineLogins,
    mergedAtMs,
    newestDeliveredAt,
  });
  if (deliveryLaunches.length === 0) {
    return 'confirmed-premature';
  }
  const pullNumber = input.pullNumber;
  if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
    return 'confirmed-premature';
  }
  const engineDeliveryPr = input.engineDeliveryPr;
  const pull = input.pull;
  const config = input.config;
  if (engineDeliveryPr === true) {
    return 'confirmed-eligible';
  }
  if (engineDeliveryPr === false) {
    if (config && pullAuthorMatchesLaunchedWorker(pull, deliveryLaunches, config)) {
      return 'confirmed-eligible';
    }
    return 'confirmed-premature';
  }
  const pullAuthor = pull?.user?.login || pull?.author;
  if (!pull || !pullAuthor) {
    return 'confirmed-eligible';
  }
  if (isAutoBabysitTarget(pull) || isPipelineLogin(pullAuthor)) {
    return 'confirmed-eligible';
  }
  if (config && pullAuthorMatchesLaunchedWorker(pull, deliveryLaunches, config)) {
    return 'confirmed-eligible';
  }
  return 'confirmed-premature';
}

module.exports = {
  classifyMergeCloseoutEligibility,
  commentHasShipCloseoutAdoption,
  hasOwnerShipCloseoutAdoption,
  shipCloseoutAdoptionForm,
};

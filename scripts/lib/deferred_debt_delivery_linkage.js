'use strict';

/**
 * Deferred debt issues (title `[DEBT]`) opened for future work must not be treated as delivery
 * targets when a merged PR only carries a contextual `Refs #n` (exemplar: #3083 / PR #3084).
 * Delivery linkage applies once the issue gains an explicit `## Delivery plan` section.
 */

const DEBT_TITLE = /^\[DEBT\]/i;
const DELIVERY_PLAN_HEADING = /^#{1,4}\s*Delivery plan\s*$/im;

function isDeferredDebtIssue(issue) {
  return DEBT_TITLE.test(String(issue?.title || '').trim());
}

function issueHasExplicitDeliveryPlan(body) {
  return DELIVERY_PLAN_HEADING.test(String(body || ''));
}

/**
 * @param {{ title?: string, body?: string }|null|undefined} issue
 */
function acceptsDeliveryPrLinkage(issue) {
  if (!issue) {
    return true;
  }
  if (!isDeferredDebtIssue(issue)) {
    return true;
  }
  return issueHasExplicitDeliveryPlan(issue.body);
}

module.exports = {
  isDeferredDebtIssue,
  issueHasExplicitDeliveryPlan,
  acceptsDeliveryPrLinkage,
};
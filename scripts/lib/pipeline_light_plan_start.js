'use strict';

/**
 * Hand-started light-plans (GITHUB-ISSUE-WORKFLOW-R-011). The engine starts nothing for them, so a
 * Backlog issue needs its own evidence that delivery began: the `v2:hand-start` record that
 * `start-work --method light-plan` posts, or a release already merged into `main`. `busy` alone is
 * not evidence, because analysis sessions set it too.
 */

const { deliveryMethod } = require('../issue_pipeline_v2_delivery_plan');
const { isDeliveryRecordAuthor } = require('./github_issue_workflow_delivery_recorded');
const { findDeliveredMarkerForPr } = require('./github_issue_workflow_markers');
const { mergedReleasePr } = require('./list_linked_prs');

const LIGHT_PLAN = 'light-plan';
const HAND_START_MARKER = /<!--\s*v2:hand-start\s+method=light-plan\s*-->/i;

function buildHandStartMarker() {
  return `<!-- v2:hand-start method=${LIGHT_PLAN} -->`;
}

/** The label and the `Method:` line must agree: a mismatch would run the plain-PR delivery rows. */
function isLightPlanIssue({ labels = [], issue }) {
  return labels.includes(LIGHT_PLAN) && deliveryMethod(issue?.body) === LIGHT_PLAN;
}

function handStarted({ labels = [], comments, config }) {
  return labels.includes('busy') && (comments || []).some(
    (comment) => HAND_START_MARKER.test(comment.body || '') && isDeliveryRecordAuthor(comment.user?.login, config),
  );
}

/** Merged release PR that no engine, agent or owner login has recorded with `v2:delivered`, or null. */
function unrecordedReleasePr({ prs, comments, config }) {
  const pr = mergedReleasePr(prs);
  const trusted = (comments || []).filter((comment) => isDeliveryRecordAuthor(comment.user?.login, config));
  return pr != null && !findDeliveredMarkerForPr(trusted, pr) ? pr : null;
}

/**
 * Why a Backlog light-plan belongs In progress, or null.
 * A Stage somebody set to Backlog is a decision, so a merged release moves only an unset Stage.
 * @returns {Promise<'hand-started'|'release-merged'|null>}
 */
async function lightPlanStart({ entry, comments, config, loadPrs }) {
  const { labels } = entry;
  if (!isLightPlanIssue(entry) || labels.includes('analyse-only')) return null;
  if (handStarted({ labels, comments, config })) return 'hand-started';
  if (String(entry.parsed.stage || '').trim()) return null;
  return mergedReleasePr(await loadPrs()) == null ? null : 'release-merged';
}

module.exports = {
  LIGHT_PLAN,
  buildHandStartMarker,
  isLightPlanIssue,
  lightPlanStart,
  unrecordedReleasePr,
};

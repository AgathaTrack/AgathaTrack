'use strict';

const { dodComplete } = require('./delivery_dod');
const { DELIVERED_MARKER } = require('./github_issue_workflow_markers');
const { listDeliveryWorkerLaunchRecords } = require('./pipeline_delivery_worker_launch_evidence');

/**
 * DoD complete, at least one linked PR merged into main, no open linked PRs, engine delivery
 * history, and no engine `v2:delivered` yet (close-out pending).
 */
function issueMergedAwaitingCloseout({ issueBody, comments, engineLogins, linkedPrs }) {
  if (!dodComplete(issueBody)) {
    return false;
  }
  const prs = linkedPrs || [];
  const mergedMain = prs.some((pr) => pr.merged && pr.base === 'main');
  const openLinked = prs.some((pr) => pr.state === 'open');
  if (!mergedMain || openLinked) {
    return false;
  }
  if (listDeliveryWorkerLaunchRecords({ comments, engineLogins }).length === 0) {
    return false;
  }
  const engine = new Set(engineLogins || []);
  const delivered = (comments || []).some(
    (comment) => engine.has(comment.user?.login) && DELIVERED_MARKER.test(comment.body || ''),
  );
  return !delivered;
}

module.exports = {
  issueMergedAwaitingCloseout,
};

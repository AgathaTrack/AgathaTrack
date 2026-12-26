'use strict';

const { dodComplete } = require('./delivery_dod');
const { DELIVERED_MARKER } = require('./github_issue_workflow_markers');
const { listDeliveryWorkerLaunchRecords } = require('./pipeline_delivery_worker_launch_evidence');

const CLOSEOUT_UNAUTHORIZED = 'v2:closeout-unauthorized';
const CLOSEOUT_UNAUTHORIZED_MARKER = /<!--\s*v2:closeout-unauthorized\b[^>]*\bpr=(\d+)\b/i;

function buildCloseoutUnauthorizedMarker(prNumber) {
  const pr = Number(prNumber);
  if (!Number.isInteger(pr) || pr < 1) {
    throw new RangeError('buildCloseoutUnauthorizedMarker: pr must be a positive integer');
  }
  return `<!-- ${CLOSEOUT_UNAUTHORIZED} pr=${pr} -->`;
}

function buildCloseoutUnauthorizedAlert({ pr, reason, remedy }) {
  const prNum = Number(pr);
  return [
    buildCloseoutUnauthorizedMarker(prNum),
    `PR #${prNum} is merged into \`main\` with a complete Definition of Done, but the engine cannot authorize close-out.`,
    reason,
    remedy,
  ].join('\n');
}

function closeoutUnauthorizedAlertPrs(comments) {
  const prs = new Set();
  for (const comment of comments || []) {
    const match = CLOSEOUT_UNAUTHORIZED_MARKER.exec(comment.body || '');
    if (match) {
      prs.add(Number(match[1]));
    }
  }
  return prs;
}

function latestCloseoutUnauthorizedAlertPr(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  let latestAt = null;
  let pr = null;
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const match = CLOSEOUT_UNAUTHORIZED_MARKER.exec(comment.body || '');
    if (!match) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at)) {
      continue;
    }
    if (latestAt == null || at >= latestAt) {
      latestAt = at;
      pr = Number(match[1]);
    }
  }
  return pr;
}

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
  CLOSEOUT_UNAUTHORIZED,
  buildCloseoutUnauthorizedAlert,
  closeoutUnauthorizedAlertPrs,
  latestCloseoutUnauthorizedAlertPr,
  issueMergedAwaitingCloseout,
};
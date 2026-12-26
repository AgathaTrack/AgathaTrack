'use strict';

const { subjectDeliveryNumber } = require('./issue_delivery_binding');
const { dodComplete } = require('../issue_pipeline_v2_release');

const PARTIAL_DELIVERY_LINE = /^Delivery:\s*partial\s*$/im;

function labelNames(labels) {
  return (labels || []).map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean);
}

function hasOpenChecklistItem(body) {
  // Any bullet marker (-, *, +), indented or not, with an unchecked box.
  return /^\s*[-*+]\s+\[ \]/m.test(String(body || ''));
}

/**
 * @param {{ number: number, title?: string, body?: string, merged_at?: string|null, merge_commit_sha?: string|null }} pr
 */
function prTitleDeliversIssue(pr, issueNumber) {
  if (!pr?.merged_at) {
    return false;
  }
  const delivered = subjectDeliveryNumber(pr.title, pr.number);
  return delivered === issueNumber;
}

/**
 * @param {object} input
 * @returns {'ready_to_close'|'needs_review'|null}
 */
function classifyOpenIssue(input) {
  const {
    issue,
    stage = '',
    linkedPrs = [],
    prodContainsMerge = false,
    openLinkedPrs = 0,
    acceptanceFailed = false,
    blockedByOpen = [],
    subIssuesOpen = 0,
    unreadable = false,
  } = input;
  if (unreadable) {
    return null;
  }
  const labels = labelNames(issue.labels);
  if (labels.includes('manual-only')) {
    return null;
  }
  if (labels.includes('busy') || String(input.blocked || '').trim()) {
    return 'needs_review';
  }
  if (acceptanceFailed) {
    return 'needs_review';
  }
  if (blockedByOpen.length > 0 || subIssuesOpen > 0) {
    return 'needs_review';
  }
  const mergedTitleLinked = linkedPrs.filter((pr) => prTitleDeliversIssue(pr, issue.number));
  const bodyOnlyRefs =
    linkedPrs.some((pr) => pr.merged_at && !prTitleDeliversIssue(pr, issue.number)) &&
    mergedTitleLinked.length === 0;
  if (String(stage).trim() === 'Done') {
    return 'needs_review';
  }
  if (bodyOnlyRefs || hasOpenChecklistItem(issue.body)) {
    return 'needs_review';
  }
  // A historical `Delivery: partial` PR does not veto a later full delivery. Only a title-linked delivery
  // that itself declares partial is contradictory, so it is never auto-closed.
  if (mergedTitleLinked.some((pr) => PARTIAL_DELIVERY_LINE.test(String(pr.body || '')))) {
    return 'needs_review';
  }
  if (!mergedTitleLinked.length) {
    return null;
  }
  if (openLinkedPrs > 0) {
    return 'needs_review';
  }
  if (!prodContainsMerge) {
    return 'needs_review';
  }
  if (!dodComplete(issue.body)) {
    return 'needs_review';
  }
  return 'ready_to_close';
}

module.exports = {
  classifyOpenIssue,
  prTitleDeliversIssue,
  hasOpenChecklistItem,
  labelNames,
  PARTIAL_DELIVERY_LINE,
};
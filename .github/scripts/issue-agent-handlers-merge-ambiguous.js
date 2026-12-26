'use strict';

const { PARTIAL_DELIVERY_LINE } = require('../../scripts/lib/pr_delivery_title_rule');
const { upsertMarkerComment } = require('./github-project-lib');

const AMBIGUOUS_MARKER = '<!-- v2:delivery-binding-ambiguous -->';

/**
 * One idempotent PR comment when merge binding was ambiguous (body Refs without title `(#n)`).
 * Never throws — a failed comment must not break the handler.
 */
async function postAmbiguousDeliveryBindingComment({
  owner,
  repo,
  prNumber,
  issueNumbers,
  prBody,
  token,
  reason = 'no delivery binding: merge-time title does not name exactly one referenced issue',
  api = null,
}) {
  if (PARTIAL_DELIVERY_LINE.test(String(prBody || ''))) {
    return { skipped: 'partial_delivery' };
  }
  if (!issueNumbers?.length) {
    return { skipped: 'no_issues' };
  }
  const issueList = issueNumbers.map((n) => `#${n}`).join(', ');
  const body = [
    AMBIGUOUS_MARKER,
    '### Delivery issue link missing from merge title',
    '',
    `This squash merge referenced ${issueList} in the PR body, but the merge commit title did not declare which issue was delivered with a single \`(#n)\` suffix.`,
    '',
    `**Reason:** ${reason}`,
    '',
    '**No lifecycle write was made to those issues.** To finish by hand:',
    '',
    '1. Confirm delivery on the tracking issue (engine `finish-work` / `v2:delivered`, or close with evidence if work is complete).',
    '2. Future PRs into `main` must put `(#<delivered-issue>)` in the **PR title** (see `AGENTS.md` §GitHub issues).',
    '',
    'Contextual `Refs` lines may stay in the body; the title chooses the delivered issue.',
  ].join('\n');
  try {
    const commentFn = api?.upsertMarkerComment || upsertMarkerComment;
    await commentFn({
      owner,
      repo,
      issueNumber: prNumber,
      marker: AMBIGUOUS_MARKER,
      body,
      token,
    });
    return { posted: true, issues: issueNumbers };
  } catch (error) {
    console.error(
      `PR #${prNumber}: ambiguous delivery binding comment failed (${error.message}); handler continues`,
    );
    return { posted: false, error: error.message };
  }
}

function workflowWarningLines({ prNumber, issueNumbers, reason }) {
  const list = (issueNumbers || []).map((n) => `#${n}`).join(', ');
  return [
    `::warning title=Ambiguous delivery binding::PR #${prNumber} merged with issue refs (${list}) but no title (#n). ${reason}`,
    `### Ambiguous delivery binding`,
    `- **PR:** #${prNumber}`,
    `- **Referenced issues:** ${list || '(none)'}`,
    `- **Reason:** ${reason}`,
  ];
}

module.exports = {
  AMBIGUOUS_MARKER,
  postAmbiguousDeliveryBindingComment,
  workflowWarningLines,
};
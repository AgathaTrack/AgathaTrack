'use strict';

/**
 * Issue-agent handlers: merge
 *
 * Split out of issue-agent-handlers.js (R3 of #2717 S13). Moved verbatim; the entry
 * module re-exports every name, so workflows and tests keep their paths.
 */
const { TRUSTED_UAT_BRANCH_AUTHORS, parseLinkedIssues, isPlanControlIssue, ownedByV2Engine, ioOr } = require('./issue-agent-handlers-shared');

async function syncEnqueueAfterMergeSafe({
  mergeSha,
  prNumber,
  enqueuedBy,
  token,
}) {
  try {
    const { syncEnqueueAfterMerge } = require('../../scripts/lib/uat_queue_apply');
    return await syncEnqueueAfterMerge({
      mergeSha,
      prNumber: Number(prNumber),
      enqueuedBy,
      token,
    });
  } catch (error) {
    console.warn(`UAT queue enqueue skipped: ${error.message}`);
    return { skipped: true, reason: error.message };
  }
}


async function handleMergedPr({
  owner,
  repo,
  prNumber,
  prBody,
  mergeSha,
  token,
  botToken,
  projectsPat,
  projectId,
  statusFieldId,
  io,
}) {
  const api = ioOr(io);
  const issueNumbers = parseLinkedIssues(prBody || '');
  const enqueuedBy =
    issueNumbers.length > 0
      ? `issue-${issueNumbers.join(',')}`
      : `pr-${prNumber}`;
  const queueResult = await syncEnqueueAfterMergeSafe({
    mergeSha,
    prNumber,
    enqueuedBy,
    token,
  });

  if (issueNumbers.length === 0) {
    console.log(
      `PR #${prNumber} has no linked issues — UAT queue enqueue ${queueResult.skipped ? 'skipped' : 'done'}.`,
    );
    return { skipped: true, reason: 'no linked issues', queueSync: queueResult };
  }

  const expectedTag = `uat-YYMMDD-${Number(prNumber)}`;
  const results = [];
  for (const issueNumber of issueNumbers) {
    const issue = await api.fetchIssue(owner, repo, issueNumber, token);
    if (ownedByV2Engine(issue)) {
      results.push({ issueNumber, expectedTag, status: 'skipped-v2-owned' });
      console.log(`Issue #${issueNumber}: owned by the v2 engine, merge handler leaves it alone`);
      continue;
    }
    await api.setLabels(owner, repo, issueNumber, [], ['busy'], token);
    await api.reopenIssue(owner, repo, issueNumber, token);

    if (isPlanControlIssue(issue)) {
      results.push({
        issueNumber,
        expectedTag,
        status: 'reopened-plan-control',
      });
      console.log(
        `Issue #${issueNumber}: plan control issue reopened after merge auto-close; UAT status skipped`,
      );
      continue;
    }

    const refreshedIssue = await api.fetchIssue(owner, repo, issueNumber, token);
    const mayMain = await api.mayEnterInMain({
      owner,
      repo,
      issueNumber,
      issue: refreshedIssue,
      token,
    });
    // PIPE-UMB-D-001: an umbrella waits for its sub-issues before In Main (only where Stage is written).
    const readyForMain =
      mayMain && (!projectsPat || (await api.umbrellaClear({ owner, repo, issueNumber, projectsPat })));
    // Same project-configuration guard as the Stage writes below (#2444): without it the In Main Stage
    // write would run where the legacy handler never wrote Stage.
    if (readyForMain && projectsPat && projectId && statusFieldId) {
      await api.setIssueStage({ owner, repo, issueNumber, stageName: 'In Main', projectsPat });
    }
    const boardStatus = readyForMain ? 'In Main' : 'In progress';
    // Say why the Stage did not move: the umbrella rule (PIPE-UMB-D-001) or the open-PR / DoD case.
    const waitNote = readyForMain
      ? ''
      : mayMain
        ? ' (an umbrella waits for its sub-issues; Stage moves to In Main once every one is In Main or later)'
        : ' (another linked PR is still open or the DoD is not ticked; In Main follows the last merge)';

    // Prod notify reads the merge SHA only from a bot-authored comment (#2363 §5.1), so the
    // In Main record is written, and later edited, with the bot token.
    if (!botToken) {
      console.log(
        `Issue #${issueNumber}: EXECUTE_PLAN_BOT_TOKEN missing — In Main comment written with the Actions token; prod notify will not close this issue.`,
      );
    }
    await api.upsertMarkerComment({
      owner,
      repo,
      issueNumber,
      token: botToken || token,
      match: (comment) => TRUSTED_UAT_BRANCH_AUTHORS.has(comment?.user?.login),
      marker: '<!-- agent-uat-branch -->',
      body: `<!-- agent-uat-branch -->
## Merged to main

PR #${prNumber} merged for this issue.

- Merge commit: \`${mergeSha}\`
- Expected UAT tag: \`${expectedTag}\` (created by **Promote UAT** on push to \`main\`)
- Stage: **${boardStatus}**${waitNote}
- Issue reopened for UAT tracking (use **Done** after validation; do not rely on auto-close).

UAT deploy runs automatically when the tag is pushed.`,
    });

    results.push({
      issueNumber,
      expectedTag,
      status: boardStatus,
    });
    console.log(
      `Issue #${issueNumber}: reopened, status ${boardStatus}, expected UAT tag ${expectedTag}`,
    );
  }

  if (!queueResult.skipped) {
    console.log(
      `UAT queue: enqueued PR #${prNumber} merge ${mergeSha} on issue #${queueResult.issueNumber}`,
    );
  }

  return { results, queueSync: queueResult };
}


module.exports = {
  handleMergedPr,
};

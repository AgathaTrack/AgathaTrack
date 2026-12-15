'use strict';

/**
 * Issue-agent handlers: merge
 *
 * Split out of issue-agent-handlers.js (R3 of #2717 S13). Lifecycle logic is unchanged since then.
 * GH-03c: linked numbers are resolved to typed kinds before any lifecycle write, so a pull request
 * named by `Refs #n` is a controlled skip instead of a failed run (#2916 incident).
 */
const {
  TRUSTED_UAT_BRANCH_AUTHORS,
  REFERENCE_KIND,
  parseLinkedIssues,
  isPlanControlIssue,
  ownedByV2Engine,
  acceptsLegacyMergeUatTracking,
  ioOr,
  resolveLinkedReferences,
  logReferenceOutcome,
  enqueuedByFor,
} = require('./issue-agent-handlers-shared');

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
  const numbers = parseLinkedIssues(prBody || '');

  // Phase 1 (read-only): resolve every linked number to a typed kind. An unexpected failure is
  // re-thrown after the UAT enqueue, attributed to the PR, so release validation is not lost; no
  // issue lifecycle write has started at this point.
  let references;
  try {
    references = await resolveLinkedReferences({ api, owner, repo, numbers, token, source: 'merge', prNumber });
  } catch (error) {
    await syncEnqueueAfterMergeSafe({ mergeSha, prNumber, enqueuedBy: enqueuedByFor(prNumber, []), token });
    console.error(`PR #${prNumber}: linked reference resolution failed; no issue was changed (${error.message})`);
    throw error;
  }

  const issueNumbers = references.filter((ref) => ref.kind === REFERENCE_KIND.ISSUE).map((ref) => ref.number);

  const outcomeByNumber = new Map(
    references.filter((ref) => ref.kind !== REFERENCE_KIND.ISSUE).map((ref) => [
      ref.number,
      ref.kind === REFERENCE_KIND.PULL_REQUEST ? 'reference_is_pull_request' : 'reference_not_found',
    ]),
  );

  if (references.length === 0) {
    const queueResult = await syncEnqueueAfterMergeSafe({
      mergeSha,
      prNumber,
      enqueuedBy: enqueuedByFor(prNumber, []),
      token,
    });
    console.log(
      `PR #${prNumber} has no linked issues — UAT queue enqueue ${queueResult.skipped ? 'skipped' : 'done'}.`,
    );
    return { skipped: true, outcome: 'no_issue_reference', reason: 'no linked issues', references: [], results: [], queueSync: queueResult };
  }

  // Phase 2 (read-only): eligibility for every resolved issue, before any write.
  const expectedTag = `uat-YYMMDD-${Number(prNumber)}`;
  const results = [];
  const candidates = [];
  try {
    for (const issueNumber of issueNumbers) {
      const issue = await api.fetchIssue(owner, repo, issueNumber, token);
      if (ownedByV2Engine(issue)) {
        results.push({ issueNumber, expectedTag, status: 'skipped-v2-owned', outcome: 'reference_ineligible' });
        outcomeByNumber.set(issueNumber, 'reference_ineligible');
        logReferenceOutcome({ source: 'merge', prNumber, number: issueNumber, outcome: 'reference_ineligible', reason: 'owned by the v2 engine; the merge handler leaves it alone' });
        console.log(`Issue #${issueNumber}: owned by the v2 engine, merge handler leaves it alone`);
        continue;
      }
      if (!acceptsLegacyMergeUatTracking(issue)) {
        results.push({ issueNumber, expectedTag, status: 'skipped-deferred-debt', outcome: 'reference_ineligible' });
        outcomeByNumber.set(issueNumber, 'reference_ineligible');
        logReferenceOutcome({
          source: 'merge',
          prNumber,
          number: issueNumber,
          outcome: 'reference_ineligible',
          reason: 'deferred debt issue without a Delivery plan; contextual Refs only',
        });
        console.log(`Issue #${issueNumber}: deferred debt without Delivery plan — merge handler leaves it alone`);
        continue;
      }
      candidates.push({ issueNumber, issue });
    }
  } catch (error) {
    await syncEnqueueAfterMergeSafe({ mergeSha, prNumber, enqueuedBy: enqueuedByFor(prNumber, []), token });
    throw error;
  }

  const queueResult = await syncEnqueueAfterMergeSafe({
    mergeSha,
    prNumber,
    enqueuedBy: enqueuedByFor(
      prNumber,
      candidates.map((entry) => entry.issueNumber),
    ),
    token,
  });

  if (candidates.length === 0) {
    return {
      skipped: true,
      outcome: 'no_eligible_issue',
      reason: 'no eligible linked issue (pull requests, missing references or v2-owned issues only)',
      references: referenceReport(references, outcomeByNumber),
      results,
      queueSync: queueResult,
    };
  }

  // Phase 3: existing lifecycle writes, per eligible issue.
  for (const { issueNumber, issue } of candidates) {
    await api.setLabels(owner, repo, issueNumber, [], ['busy'], token);
    await api.reopenIssue(owner, repo, issueNumber, token);

    if (isPlanControlIssue(issue)) {
      results.push({
        issueNumber,
        expectedTag,
        status: 'reopened-plan-control',
        outcome: 'issue_processed',
      });
      outcomeByNumber.set(issueNumber, 'issue_processed');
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
      outcome: 'issue_processed',
    });
    outcomeByNumber.set(issueNumber, 'issue_processed');
    console.log(
      `Issue #${issueNumber}: reopened, status ${boardStatus}, expected UAT tag ${expectedTag}`,
    );
  }

  for (const { issueNumber } of candidates) {
    logReferenceOutcome({ source: 'merge', prNumber, number: issueNumber, outcome: 'issue_processed', reason: 'reopened for UAT tracking' });
  }

  if (!queueResult.skipped) {
    console.log(
      `UAT queue: enqueued PR #${prNumber} merge ${mergeSha} on issue #${queueResult.issueNumber}`,
    );
  }

  return {
    outcome: 'issue_processed',
    results,
    references: referenceReport(references, outcomeByNumber),
    queueSync: queueResult,
  };
}


function referenceReport(references, outcomeByNumber) {
  return references.map((ref) => ({
    number: ref.number,
    kind: ref.kind,
    outcome: outcomeByNumber.get(ref.number) || 'reference_not_found',
  }));
}


module.exports = {
  handleMergedPr,
};

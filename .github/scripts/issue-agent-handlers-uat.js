'use strict';

/**
 * Issue-agent handlers: uat
 *
 * Split out of issue-agent-handlers.js (R3 of #2717 S13). Moved verbatim; the entry
 * module re-exports every name, so workflows and tests keep their paths.
 */
const { upsertMarkerComment } = require('./github-project-lib');
const { resolveCoordinationIssue } = require('../../scripts/lib/uat_queue_sync');
const { ASSIGNEE, REFERENCE_KIND, isPlanControlIssue, ownedByV2Engine, acceptsLegacyMergeUatTracking, stageIs, ioOr, parseUatTag, resolveLinkedReferences, deployContainsMergeCommit } = require('./issue-agent-handlers-shared');
const { mergeBinding } = require('./issue-agent-handlers-binding');

async function syncUatQueueDeployResult({
  deployRef,
  conclusion,
  workflowUrl,
  token,
  prNumber,
  gateFailureClass,
  owner,
  repo,
  mergeSha,
}) {
  try {
    const { syncDeployResult } = require('../../scripts/lib/uat_queue_apply');
    const runId = process.env.GITHUB_RUN_ID || '';
    const queueResult = await syncDeployResult({
      deployRef,
      conclusion: conclusion === 'success' ? 'success' : 'failure',
      deployRunId: runId || null,
      gateSummaryRef: workflowUrl,
      gateFailureClass,
      token,
      owner,
      repo,
      mergeSha,
    });
    if (!queueResult.skipped) {
      console.log(
        `UAT queue: updated PR #${prNumber} → ${queueResult.entry.state} on issue #${queueResult.issueNumber}`,
      );
    }
    return queueResult;
  } catch (error) {
    console.warn(`UAT queue deploy sync skipped: ${error.message}`);
    return { skipped: true, reason: error.message };
  }
}


async function postCoordinationIssueUatResult({
  owner,
  repo,
  coordinationIssueNumber,
  deployRef,
  prNumber,
  conclusion,
  workflowUrl,
  gateFailureClass,
  token,
}) {
  if (!coordinationIssueNumber) {
    return { skipped: true, reason: 'coordination_issue_not_configured' };
  }

  const marker = `<!-- agent-uat-result:${deployRef} -->`;

  if (conclusion === 'success') {
    await upsertMarkerComment({
      owner,
      repo,
      issueNumber: coordinationIssueNumber,
      marker,
      body: `${marker}
## UAT deployment succeeded (PR-only merge)

Tag \`${deployRef}\` (PR #${prNumber}) deployed successfully. No product issue was linked on the merge PR.

- Workflow: ${workflowUrl}

Validate on UAT before closing related debt or roadmap items.`,
      token,
    });
    return { posted: true, outcome: 'success' };
  }

  const infraNote =
    gateFailureClass === 'infra_only'
      ? '\n\n**Infra-only failure** (WAF/deploy transport) — queue recorded as `infra_failed`. Workflow retries automatically; CI IP whitelist is not available (see `docs/e2e/uat-waf-queue-lessons.md` §17).'
      : '';

  await upsertMarkerComment({
    owner,
    repo,
    issueNumber: coordinationIssueNumber,
    marker,
    body: `${marker}
## UAT deployment failed (PR-only merge)

Tag \`${deployRef}\` (PR #${prNumber}) did not pass all gates. No product issue was linked on the merge PR — tracking on coordination issue.

- Workflow: ${workflowUrl}
- Conclusion: **${conclusion}**${infraNote}

UAT coordinator may dispatch for code failures; infra WAF blocks require operator action on o2switch Tiger Protect.`,
    token,
  });

  return { posted: true, outcome: 'failure' };
}


async function handleUatWorkflowResult({
  owner,
  repo,
  deployRef,
  conclusion,
  workflowUrl,
  token,
  projectsPat,
  projectId,
  statusFieldId,
  gateFailureClass,
  mergeSha,
  io,
}) {
  const api = ioOr(io);
  const parsed = parseUatTag(deployRef);
  if (!parsed) {
    return { skipped: true, reason: 'deploy ref not UAT tag format' };
  }

  const queueSync = await syncUatQueueDeployResult({
    deployRef,
    conclusion,
    workflowUrl,
    token,
    prNumber: parsed.prNumber,
    gateFailureClass,
    owner,
    repo,
    mergeSha,
  });

  const pr = await api.fetchPullRequest(owner, repo, parsed.prNumber, token);
  // The binding is the PR's own merge commit (#3088 review). The workflow head SHA is never delivery
  // identity: it is only checked below, as the deploy revision that must contain that merge.
  const prMergeSha = pr?.merge_commit_sha || null;
  const binding = await mergeBinding({
    api,
    owner,
    repo,
    mergeSha: prMergeSha,
    prNumber: parsed.prNumber,
    token,
    bodyText: pr?.body || '',
  });
  // GH-03c: only resolved issues are notified. A PR-only reference set takes the same coordination
  // path as a PR with no references, so the UAT result is still reported.
  const references = binding.reason
    ? []
    : await resolveLinkedReferences({
        api,
        owner,
        repo,
        numbers: binding.refs,
        token,
        source: 'uat',
        prNumber: parsed.prNumber,
      });
  const referencedIssues = references.filter((ref) => ref.kind === REFERENCE_KIND.ISSUE).map((ref) => ref.number);
  // The primary is the merge-time title's `(#n)`, so a later title or body edit or a replay cannot move it.
  // Contextual references get no UAT write. Without a title binding, several referenced issues write nothing.
  const primaryUat = binding.primary != null && referencedIssues.includes(binding.primary) ? binding.primary : null;
  // No title binding and at least one referenced issue: nothing is written (fail closed, #3088).
  let issueNumbers = primaryUat == null ? [] : [primaryUat];
  const delivering = issueNumbers;
  let provenanceNote = null;
  const provenanceResults = [];
  if (delivering.length > 0) {
    // Deployment provenance (existing UAT contract): the deployed UAT tag must contain the PR merge commit.
    const deployCommit = await api.resolveDeployCommit(owner, repo, deployRef, token).catch(() => null);
    const deployed =
      prMergeSha && deployCommit
        ? await deployContainsMergeCommit(owner, repo, prMergeSha, deployCommit, token, (a, b, c, d, t) =>
            api.compareCommits(a, b, c, d, t),
          )
        : false;
    if (!deployed) {
      provenanceNote = `deploy ${deployRef} does not contain the PR merge commit`;
      for (const issueNumber of delivering) {
        provenanceResults.push({ issueNumber, status: 'skipped-not-in-deploy' });
      }
      issueNumbers = [];
    }
  }
  const contextualResults = [
    ...provenanceResults,
    ...referencedIssues
      .filter((number) => !delivering.includes(number))
      .map((issueNumber) => ({
        issueNumber,
        status: primaryUat == null && referencedIssues.length > 1 ? 'skipped-ambiguous' : 'skipped-contextual',
      })),
  ];

  if (issueNumbers.length === 0) {
    const coordinationIssueNumber = resolveCoordinationIssue(
      process.env.UAT_COORDINATION_ISSUE,
    );
    const coordinationNote = await postCoordinationIssueUatResult({
      owner,
      repo,
      coordinationIssueNumber,
      deployRef,
      prNumber: parsed.prNumber,
      conclusion,
      workflowUrl,
      gateFailureClass,
      token,
    });
    return {
      skipped: true,
      reason: binding.reason || provenanceNote || (references.length === 0 ? 'no linked issues' : 'no eligible linked issues'),
      prNumber: parsed.prNumber,
      queueSync,
      coordinationNote,
      results: contextualResults,
    };
  }

  const results = [...contextualResults];
  const candidates = [];
  for (const issueNumber of issueNumbers) {
    const issue = await api.fetchIssue(owner, repo, issueNumber, token);
    if (ownedByV2Engine(issue)) {
      results.push({ issueNumber, status: 'skipped-v2-owned' });
      console.log(`Issue #${issueNumber}: owned by the v2 engine, UAT notify leaves it alone`);
      continue;
    }
    if (!acceptsLegacyMergeUatTracking(issue)) {
      results.push({ issueNumber, status: 'skipped-deferred-debt' });
      console.log(`Issue #${issueNumber}: deferred debt without Delivery plan — UAT notify leaves it alone`);
      continue;
    }
    if (isPlanControlIssue(issue)) {
      results.push({ issueNumber, status: 'skipped-plan-control' });
      console.log(
        `Issue #${issueNumber}: plan control issue left unchanged (UAT notify does not reopen it)`,
      );
      continue;
    }
    candidates.push({ issueNumber, issue });
  }

  if (candidates.length === 0) {
    const coordinationIssueNumber = resolveCoordinationIssue(process.env.UAT_COORDINATION_ISSUE);
    const coordinationNote = await postCoordinationIssueUatResult({
      owner,
      repo,
      coordinationIssueNumber,
      deployRef,
      prNumber: parsed.prNumber,
      conclusion,
      workflowUrl,
      gateFailureClass,
      token,
    });
    return {
      skipped: true,
      reason: 'no eligible linked issues',
      prNumber: parsed.prNumber,
      queueSync,
      coordinationNote,
      results,
    };
  }

  for (const { issueNumber } of candidates) {
    await api.reopenIssue(owner, repo, issueNumber, token);

    if (conclusion === 'success') {
      // In Main → In UAT only when the issue already reached In Main (#2394 AAT).
      const { stage: stageNow } = projectsPat
        ? await api.readIssueOrgStage({ owner, repo, issueNumber, projectsPat })
        : { stage: '' };
      if (stageNow && !stageIs(stageNow, 'In Main') && !stageIs(stageNow, 'In UAT')) {
        results.push({ issueNumber, status: 'skipped-not-in-main' });
        console.log(`Issue #${issueNumber}: Stage is ${stageNow}, not In Main; UAT notify leaves it alone`);
        continue;
      }
      // PIPE-UMB-D-001: an umbrella moves to In UAT only when every sub-issue is at In Main or later.
      if (projectsPat && !(await api.umbrellaClear({ owner, repo, issueNumber, projectsPat }))) {
        results.push({ issueNumber, status: 'skipped-umbrella-waiting' });
        continue;
      }
      if (projectsPat) {
        await api.setIssueStage({ owner, repo, issueNumber, stageName: 'In UAT', projectsPat });
      }

      await api.upsertMarkerComment({
        owner,
        repo,
        issueNumber,
        marker: '<!-- agent-uat-result -->',
        body: `<!-- agent-uat-result -->
## UAT deployment succeeded

Tag \`${deployRef}\` (PR #${parsed.prNumber}) deployed successfully.

- Workflow: ${workflowUrl}
- Stage: **In UAT**

Validate on UAT, then move the issue to **Done** and close when complete.`,
        token,
      });

      results.push({ issueNumber, status: 'In UAT' });
      continue;
    }

    await api.setLabels(owner, repo, issueNumber, ['question'], ['human-reviewed'], token);
    await api.assignIssue(owner, repo, issueNumber, ASSIGNEE, token);

    const infraNote =
      gateFailureClass === 'infra_only'
        ? '\n\n**Infra-only failure** (WAF/deploy transport) — queue not frozen; later merges may still promote.'
        : '';

    await api.upsertMarkerComment({
      owner,
      repo,
      issueNumber,
      marker: '<!-- agent-uat-result -->',
      body: `<!-- agent-uat-result -->
## UAT deployment failed

Tag \`${deployRef}\` (PR #${parsed.prNumber}) deployment did not pass all gates.

- Workflow: ${workflowUrl}
- Conclusion: **${conclusion}**${infraNote}

Assigned @${ASSIGNEE} for investigation. The \`question\` label was added and \`human-reviewed\` was removed to pause the workflow until resolved.`,
      token,
    });

    results.push({ issueNumber, status: 'failed', assigned: ASSIGNEE });
  }

  return { prNumber: parsed.prNumber, results, queueSync };
}


module.exports = {
  syncUatQueueDeployResult,
  postCoordinationIssueUatResult,
  handleUatWorkflowResult,
};

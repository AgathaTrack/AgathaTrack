'use strict';

/**
 * Issue-agent handlers: prod
 *
 * Split out of issue-agent-handlers.js (R3 of #2717 S13). Moved verbatim; the entry
 * module re-exports every name, so workflows and tests keep their paths.
 */
const { isLightPlanTrackingIssue, lightPlanHasOpenChecklistItems, parseTrustedMergeCommitFromComments, deployContainsMergeCommit, parseLinkedIssues, isPlanControlIssue, ownedByV2Engine, stageIs, ioOr, REFERENCE_KIND, resolveLinkedReferences } = require('./issue-agent-handlers-shared');

/**
 * After a real production deploy + smoke (never stub/skip). Closes linked product issues.
 */
async function closeIssueAfterProd({
  api,
  owner,
  repo,
  issueNumber,
  issue,
  commitSha,
  prodTag,
  workflowUrl,
  token,
  projectsPat,
  projectId,
  statusFieldId,
  mergeSha,
}) {
  if (projectsPat && projectId && statusFieldId) {
    await api.setIssueStage({ owner, repo, issueNumber, stageName: 'Done', projectsPat });
  }

  await api.setLabels(owner, repo, issueNumber, [], ['busy'], token);
  await api.closeIssue(owner, repo, issueNumber, token);

  await api.upsertMarkerComment({
    owner,
    repo,
    issueNumber,
    marker: '<!-- agent-prod-result -->',
    body: `<!-- agent-prod-result -->
## Production deployment completed

Deploy commit \`${commitSha}\` includes delivery merge \`${mergeSha}\`.

- Prod tag: \`${prodTag || 'n/a'}\`
- Workflow: ${workflowUrl}
- Stage: **Done**
- Issue closed; \`busy\` removed.`,
    token,
  });

  return { issueNumber, mergeSha, status: 'closed' };
}


async function handleProdDeployResult({
  owner,
  repo,
  commitSha,
  prodTag,
  workflowUrl,
  token,
  projectsPat,
  projectId,
  statusFieldId,
  io,
}) {
  const api = ioOr(io);
  const results = [];

  if (projectsPat && projectId && statusFieldId) {
    const orgFields = await api.loadOrgFields({ org: owner, token: projectsPat });
    const board = await api.listProjectIssues({ projectId, statusFieldId, projectsPat, owner, repo });
    for (const entry of board) {
    const issueNumber = entry.issue?.number;
    if (!issueNumber) {
      continue;
    }
    const { stage } = await api.readIssueOrgStage({
      owner,
      repo,
      issueNumber,
      projectsPat,
      fields: orgFields,
    });
    if (!stageIs(stage, 'In UAT')) {
      continue;
    }
    const issue = await api.fetchIssue(owner, repo, issueNumber, token);
    if (ownedByV2Engine(issue)) {
      results.push({ issueNumber, status: 'skipped-v2-owned' });
      continue;
    }
    if (isPlanControlIssue(issue)) {
      results.push({ issueNumber, status: 'skipped-plan-control' });
      continue;
    }

    const comments = await api.fetchAllIssueComments(owner, repo, issueNumber, token);
    const mergeSha = parseTrustedMergeCommitFromComments(comments);
    if (!mergeSha) {
      results.push({ issueNumber, status: 'skipped-no-merge-comment' });
      continue;
    }

    const contained = await deployContainsMergeCommit(
      owner,
      repo,
      mergeSha,
      commitSha,
      token,
      (a, b, c, d, t) => api.compareCommits(a, b, c, d, t),
    );
    if (!contained) {
      results.push({ issueNumber, status: 'skipped-not-in-deploy' });
      continue;
    }

    if (isLightPlanTrackingIssue(issue) && lightPlanHasOpenChecklistItems(issue.body)) {
      await api.upsertMarkerComment({
        owner,
        repo,
        issueNumber,
        marker: '<!-- agent-prod-result -->',
        body: `<!-- agent-prod-result -->
## Production deploy — tracking issue left open

Deploy commit \`${commitSha}\` contains merge \`${mergeSha}\`, but the programme checklist still has open items.`,
        token,
      });
      results.push({ issueNumber, status: 'skipped-open-checklist' });
      continue;
    }

    results.push(
      await closeIssueAfterProd({
        api,
        owner,
        repo,
        issueNumber,
        issue,
        commitSha,
        prodTag,
        workflowUrl,
        token,
        projectsPat,
        projectId,
        statusFieldId,
        mergeSha,
      }),
    );
      console.log(`Issue #${issueNumber}: Done + closed (merge ${mergeSha} in deploy ${commitSha})`);
    }

    if (results.length === 0) {
      return { skipped: true, reason: 'no in-uat issues processed' };
    }
    return { commitSha, prodTag, results };
  }

  const pulls = await api.fetchPullsForCommit(owner, repo, commitSha, token);
  const prList = Array.isArray(pulls) ? pulls : [];
  if (prList.length === 0) {
    return { skipped: true, reason: 'no project config and no pull requests for commit' };
  }

  // GH-03c: resolve every PR's closing references before the first close, so an invalid reference
  // cannot fail the run after earlier issues were already closed.
  const resolvedPrs = [];
  for (const pr of prList) {
    // #2363 §5.1: `Refs #n` is a reference, not a delivery; never close on it.
    const references = await resolveLinkedReferences({
      api,
      owner,
      repo,
      numbers: parseLinkedIssues(pr.body || '', { includeRefs: false }),
      token,
      source: 'prod',
      prNumber: pr.number,
    });
    resolvedPrs.push(references.filter((ref) => ref.kind === REFERENCE_KIND.ISSUE).map((ref) => ref.number));
  }

  const seen = new Set();
  for (const issueNumbers of resolvedPrs) {
    for (const issueNumber of issueNumbers) {
      if (seen.has(issueNumber)) {
        continue;
      }
      seen.add(issueNumber);
      const issue = await api.fetchIssue(owner, repo, issueNumber, token);
      if (ownedByV2Engine(issue)) {
        results.push({ issueNumber, status: 'skipped-v2-owned' });
        continue;
      }
      if (isPlanControlIssue(issue)) {
        results.push({ issueNumber, status: 'skipped-plan-control' });
        continue;
      }
      if (isLightPlanTrackingIssue(issue) && lightPlanHasOpenChecklistItems(issue.body)) {
        results.push({ issueNumber, status: 'skipped-open-checklist' });
        continue;
      }
      results.push(
        await closeIssueAfterProd({
          api,
          owner,
          repo,
          issueNumber,
          issue,
          commitSha,
          prodTag,
          workflowUrl,
          token,
          projectsPat,
          projectId,
          statusFieldId,
          mergeSha: commitSha,
        }),
      );
    }
  }

  if (results.length === 0) {
    return { skipped: true, reason: 'no linked product issues' };
  }
  return { commitSha, prodTag, results };
}


module.exports = {
  handleProdDeployResult,
};

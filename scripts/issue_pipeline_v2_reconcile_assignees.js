#!/usr/bin/env node
'use strict';

/**
 * Reconcile stale pool assignees on open Pawpet-board pipeline issues (#2696, #2727).
 * A row is stale when its pool assignee is not the holder `expectedHolder` derives from the issue's
 * facts (the same predicate the tick's apply uses). Default is dry-run (stdout JSON lines). Pass
 * `--live` to set the assignees to that holder on stale rows.
 *
 * Doorbell stages (To do, In analysis, In Main) are skipped: the spec, review and intent holders need
 * the tick's facts, and the tick syncs those issues on every run.
 */

const { listProjectIssues, rest, parseRepo } = require('../.github/scripts/github-project-lib');
const { exitOnGraphqlSkip } = require('./issue_pipeline_v2_graphql');
const { loadConfig, applyOwnerAssigneeOverride } = require('./issue_pipeline_v2_config');
const { loadOrgFields, parseIssueFields } = require('./issue_pipeline_v2_fields');
const { poolAssigneesOnly, targetAssignees } = require('./issue_pipeline_v2_apply');
const { deriveLaunchFacts } = require('./issue_pipeline_v2_launch');
const { deriveAatState } = require('./issue_pipeline_v2_acceptance');
const { listIssueComments } = require('./issue_pipeline_v2_comments');
const { expectedHolder } = require('./issue_pipeline_v2_holder');
const { canonicalStage } = require('./issue_pipeline_v2_decide');
const { agentLogins } = require('./issue_pipeline_v2_config');

const DOORBELL_STAGES = new Set(['To do', 'In analysis', 'In Main']);

/** The holder from the facts reconcile can read: the delivery run and the AAT. */
function holderFromComments({ comments, labels, stage, blocked, config, now }) {
  return expectedHolder(
    {
      now,
      labels,
      stage,
      blocked,
      launch: deriveLaunchFacts({ comments, engineLogins: config.engine.logins, labels, attempts: 0 }),
      aat: deriveAatState({ comments, engineLogins: config.engine.logins, agentLogins: agentLogins(config) }),
    },
    config,
  );
}

async function run({ owner, repo, projectsPat, projectId, statusFieldId, live, io = {} }) {
  const config = applyOwnerAssigneeOverride(io.config || loadConfig(), process.env.AGENT_ASSIGNEE);
  const fields = io.fields || (await loadOrgFields({ org: owner, token: projectsPat }));
  const rows = await (io.listProjectIssues || listProjectIssues)({
    projectId,
    statusFieldId,
    projectsPat,
    owner,
    repo,
  });
  const getIssue = io.getIssue || ((n) => rest('GET', `/repos/${owner}/${repo}/issues/${n}`, projectsPat));
  const listComments =
    io.listComments ||
    ((n) => listIssueComments({ owner, repo, issueNumber: n, token: projectsPat, restFn: rest }));
  const now = io.now ?? Date.now();
  const report = [];
  for (const row of rows) {
    const ref = row.issue;
    if (!ref || ref.state !== 'OPEN') {
      continue;
    }
    const issue = await getIssue(ref.number);
    const parsed = parseIssueFields(issue, fields);
    const labels = (issue.labels || []).map((label) => label.name || label);
    const assignees = (issue.assignees || []).map((user) => user.login);
    const pool = poolAssigneesOnly(assignees, config);
    if (pool.length === 0) {
      continue;
    }
    const stage = canonicalStage(parsed.stage);
    if (DOORBELL_STAGES.has(stage)) {
      continue;
    }
    const comments = await listComments(ref.number);
    const expected = holderFromComments({ comments, labels, stage: parsed.stage, blocked: parsed.blocked, config, now });
    // `undefined`: busy with no known agent, so the run is in flight and nothing is stale.
    if (expected === undefined || pool.every((login) => login === expected)) {
      continue;
    }
    const entry = {
      issue: ref.number,
      stage: parsed.stage || 'Backlog',
      assignees,
      busy: labels.includes('busy'),
      reason: 'stale-pool-assignee',
      pool,
      expected,
    };
    if (live) {
      const next = targetAssignees(assignees, expected, config);
      await (io.patchAssignees || ((n, body) => rest('PATCH', `/repos/${owner}/${repo}/issues/${n}`, projectsPat, body)))(
        ref.number,
        { assignees: next },
      );
      entry.cleared = true;
      entry.assigneesAfter = next;
    }
    report.push(entry);
  }
  return report;
}

async function main() {
  const { owner, repo } = parseRepo(process.env.GITHUB_REPOSITORY || 'AgathaTrack/AgathaTrack');
  const live = process.argv.includes('--live');
  const report = await run({
    owner,
    repo,
    projectsPat: process.env.GH_PROJECTS_PAT,
    projectId: process.env.GH_PROJECT_ID,
    statusFieldId: process.env.GH_STATUS_FIELD_ID,
    live,
  });
  for (const entry of report) {
    console.log(JSON.stringify({ event: 'pipeline_v2_reconcile_assignees', live, ...entry }));
  }
  console.log(
    JSON.stringify({
      event: 'pipeline_v2_reconcile_assignees_summary',
      live,
      stale: report.length,
      cleared: report.filter((entry) => entry.cleared).length,
    }),
  );
}

if (require.main === module) {
  main().catch((error) => {
    if (exitOnGraphqlSkip(error)) return; // Claude Code session: the board needs GraphQL (#3109)
    console.error(error);
    process.exit(1);
  });
}

module.exports = { holderFromComments, run };
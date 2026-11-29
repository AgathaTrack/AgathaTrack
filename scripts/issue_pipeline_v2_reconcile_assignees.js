#!/usr/bin/env node
'use strict';

/**
 * Reconcile stale pool assignees on open Pawpet-board pipeline issues (#2696).
 * Default is dry-run (stdout JSON lines). Pass `--live` to PATCH assignees on stale rows.
 */

const { listProjectIssues, rest, parseRepo } = require('../.github/scripts/github-project-lib');
const { loadConfig, applyOwnerAssigneeOverride } = require('./issue_pipeline_v2_config');
const { loadOrgFields, parseIssueFields } = require('./issue_pipeline_v2_fields');
const { poolAssigneesOnly, unassignPoolAgents } = require('./issue_pipeline_v2_apply');
const { listLaunchRecords } = require('./issue_pipeline_v2_launch');

const MIN = 60 * 1000;

function launchInFlight({ comments, engineLogins, labels, now, ackWindowMs }) {
  if ((labels || []).includes('busy')) {
    return true;
  }
  const records = listLaunchRecords({ comments, engineLogins }).filter((record) => now - record.at < ackWindowMs);
  const latest = records.at(-1);
  if (!latest) {
    return false;
  }
  if (latest.kind === 'launch-failed' || latest.kind === 'launch-acked') {
    return false;
  }
  return latest.kind === 'launch' || latest.kind === 'launch-pending';
}

async function run({ owner, repo, projectsPat, projectId, statusFieldId, live, io = {} }) {
  const config = applyOwnerAssigneeOverride(io.config || loadConfig(), process.env.AGENT_ASSIGNEE);
  const ackWindowMs = config.limits.ackWindowMin * MIN;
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
    ((n) => rest('GET', `/repos/${owner}/${repo}/issues/${n}/comments?per_page=100`, projectsPat));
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
    const rawComments = await listComments(ref.number);
    const comments = Array.isArray(rawComments) ? rawComments : [];
    const inFlight = launchInFlight({
      comments,
      engineLogins: config.engine.logins,
      labels,
      now,
      ackWindowMs,
    });
    if (inFlight) {
      continue;
    }
    const entry = {
      issue: ref.number,
      stage: parsed.stage || 'Backlog',
      assignees,
      busy: labels.includes('busy'),
      reason: 'stale-pool-assignee',
      pool,
    };
    if (live) {
      const next = unassignPoolAgents(assignees, config);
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
    console.error(error);
    process.exit(1);
  });
}

module.exports = { launchInFlight, run };
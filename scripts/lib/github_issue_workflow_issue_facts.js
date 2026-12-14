'use strict';

const { resolveRepository } = require('./execute_plan_project');
const { resolveToken } = require('./execute_plan_github');
const { loadOrgFields, parseIssueFields } = require('../issue_pipeline_v2_fields');

const HUMAN_HOLDS = new Set(['paused', 'sensitive']);

function normalizeLabels(issue) {
  return (issue?.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
}

function isManualOnly(labels) {
  return labels.includes('manual-only');
}

function isHumanHold(blocked) {
  const key = String(blocked || '').trim().toLowerCase();
  return HUMAN_HOLDS.has(key);
}

/**
 * Load issue REST payload plus org Stage / Blocked / labels for workflow gates.
 */
async function loadIssueWorkflowFacts({
  client,
  issueNumber,
  config,
  loadFields = loadOrgFields,
  parseFields = parseIssueFields,
  resolveRepo = resolveRepository,
  resolveTok = resolveToken,
}) {
  const { owner } = resolveRepo();
  const token = resolveTok();
  const fields = await loadFields({ org: owner, token });
  const issue = await client.getIssue(issueNumber);
  const parsed = parseFields(issue, fields);
  const labels = normalizeLabels(issue);
  const stage = String(parsed.stage || '').trim();
  const blocked = String(parsed.blocked || '').trim();
  return {
    issue,
    fields,
    parsed,
    labels,
    stage,
    blocked,
    manualOnly: isManualOnly(labels),
    humanHold: isHumanHold(blocked),
    busy: labels.includes('busy'),
    body: issue.body || '',
    state: issue.state,
    stateReason: issue.state_reason || null,
    assignees: (issue.assignees || []).map((user) => user.login),
  };
}

module.exports = {
  HUMAN_HOLDS,
  normalizeLabels,
  isManualOnly,
  isHumanHold,
  loadIssueWorkflowFacts,
};
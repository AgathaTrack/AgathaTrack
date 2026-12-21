'use strict';

const { resolveRepository } = require('./execute_plan_project');
const { parseIssueFieldsByName } = require('../issue_pipeline_v2_fields');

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
 * Load issue REST payload and parse Stage / Blocked / Attempts from `issue_field_values`
 * by name (bot token path; no org issue-fields definition fetch). Includes labels for gates.
 */
async function loadIssueWorkflowFacts({
  client,
  issueNumber,
  config,
  parseFields = parseIssueFieldsByName,
  resolveRepo = resolveRepository,
}) {
  resolveRepo();
  const issue = await client.getIssue(issueNumber);
  const parsed = parseFields(issue);
  const labels = normalizeLabels(issue);
  const stage = String(parsed.stage || '').trim();
  const blocked = String(parsed.blocked || '').trim();
  return {
    issue,
    fields: null,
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
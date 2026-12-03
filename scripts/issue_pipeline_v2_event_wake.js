'use strict';

/**
 * Decide whether an Actions event should start a board-wide issue-pipeline-v2 tick (#2560 P3).
 * PIPE-V2-HT-R-002 in docs/agent-efficiency/changes/pipeline-v2-holds-and-ticks.md.
 *
 * Merged PRs wake the board through the completion of the Agent PR merge handler (PIPE-V2-D-WAKE-001).
 * The pipeline no longer subscribes to `pull_request` directly: a PR-close run of this workflow is
 * environment-rejected (`automation` allows `main` only), so it never reached a runner (GH-03b).
 */

const fs = require('node:fs');
const path = require('node:path');

const TRUSTED_COMMENT_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

const DEPLOY_WORKFLOW_NAMES = new Set([
  'Deploy UAT (uat.agathatrack.com)',
  'Deploy Production (agathatrack.com)',
]);

const RUNNER_WORKFLOW_NAMES = new Set(['Pipeline Claude run']);

const MERGE_HANDLER_WORKFLOW_NAME = 'Agent PR merge handler';
const MERGE_HANDLER_WORKFLOW_PATH = '.github/workflows/issue-agent-pr-merge.yml';
const MERGE_HANDLER_WORKFLOW_NAMES = new Set([MERGE_HANDLER_WORKFLOW_NAME]);

/**
 * Merge-handler conclusions that reconcile the board (PIPE-V2-D-WAKE-001). Any other conclusion
 * (cancelled, skipped, neutral, action_required, stale, startup_failure, missing) does not wake; the
 * scheduled sweeper recovers the missed reconciliation (PIPE-V2-HT-R-003).
 */
const MERGE_HANDLER_RECONCILE_CONCLUSIONS = new Set(['success', 'failure', 'timed_out']);

const ALWAYS_WAKE_EVENTS = new Set(['schedule', 'workflow_dispatch']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Classify a completed Agent PR merge handler run. The run must come from the trusted main
 * workflow file, dispatched on main, in this repository. A successful or failed handler is not
 * proof of completed delivery: the tick reconciles repository and issue facts itself.
 * @returns {{proceed: boolean, reason: string}}
 */
function classifyMergeHandlerRun({ run, payload, repository }) {
  if (!repository) {
    return { proceed: false, reason: 'repository-unknown' };
  }
  if (!isPlainObject(payload.repository) || payload.repository.full_name !== repository) {
    return { proceed: false, reason: 'untrusted-event-repository' };
  }
  if (payload.action !== undefined && payload.action !== 'completed') {
    return { proceed: false, reason: 'unexpected-action' };
  }
  if (run.path !== MERGE_HANDLER_WORKFLOW_PATH) {
    return { proceed: false, reason: 'untrusted-workflow-path' };
  }
  if (run.repository?.full_name !== repository) {
    return { proceed: false, reason: 'untrusted-run-repository' };
  }
  if (run.head_repository?.full_name !== repository) {
    return { proceed: false, reason: 'untrusted-head-repository' };
  }
  if (run.event !== 'workflow_dispatch') {
    return { proceed: false, reason: 'untrusted-event' };
  }
  if (run.head_branch !== 'main') {
    return { proceed: false, reason: 'untrusted-ref' };
  }
  const conclusion = run.conclusion;
  if (conclusion === 'success') {
    return { proceed: true, reason: 'merge-handler-success' };
  }
  if (MERGE_HANDLER_RECONCILE_CONCLUSIONS.has(conclusion)) {
    return { proceed: true, reason: `merge-handler-${conclusion}-reconcile` };
  }
  if (conclusion === 'cancelled') {
    return { proceed: false, reason: 'merge-handler-cancelled' };
  }
  if (conclusion === 'skipped') {
    return { proceed: false, reason: 'merge-handler-skipped' };
  }
  return { proceed: false, reason: 'merge-handler-conclusion-unknown' };
}

/**
 * @param {object} opts
 * @param {string} opts.eventName
 * @param {object} opts.payload
 * @param {string[]} opts.engineLogins
 * @param {string[]} opts.agentActsAs
 * @param {string} [opts.repository] expected `owner/name`; required for merge-handler wakes
 */
function shouldWakeFromEvent({ eventName, payload, engineLogins, agentActsAs, repository }) {
  const engine = new Set((engineLogins || []).map((login) => String(login).toLowerCase()));
  const agents = new Set((agentActsAs || []).map((login) => String(login).toLowerCase()));
  const body = isPlainObject(payload) ? payload : {};

  if (ALWAYS_WAKE_EVENTS.has(eventName)) {
    return { proceed: true, reason: 'always' };
  }

  if (eventName === 'workflow_run') {
    const run = isPlainObject(body.workflow_run) ? body.workflow_run : {};
    if (MERGE_HANDLER_WORKFLOW_NAMES.has(run.name || '')) {
      return classifyMergeHandlerRun({ run, payload: body, repository });
    }
    if (run.conclusion !== 'success') {
      return { proceed: false, reason: 'workflow_run-not-success' };
    }
    if (DEPLOY_WORKFLOW_NAMES.has(run.name || '') || RUNNER_WORKFLOW_NAMES.has(run.name || '')) {
      return { proceed: true, reason: 'workflow_run-completion' };
    }
    return { proceed: false, reason: 'workflow_run-ignored' };
  }

  // Retired (PIPE-V2-D-WAKE-001): merged PRs wake through the merge handler's workflow_run.
  if (eventName === 'pull_request') {
    return { proceed: false, reason: 'pr-event-retired' };
  }

  if (eventName === 'issues') {
    const login = String(body.sender?.login || '').toLowerCase();
    if (login && engine.has(login)) {
      return { proceed: false, reason: 'engine-sender' };
    }
    return { proceed: true, reason: 'issue-activity' };
  }

  if (eventName === 'issue_comment') {
    const comment = body.comment || {};
    const login = String(comment.user?.login || '').toLowerCase();
    if (login && engine.has(login)) {
      return { proceed: false, reason: 'engine-comment' };
    }
    const assoc = String(comment.author_association || '').toUpperCase();
    if (TRUSTED_COMMENT_ASSOCIATIONS.has(assoc)) {
      return { proceed: true, reason: 'trusted-association' };
    }
    if (login && agents.has(login)) {
      return { proceed: true, reason: 'agent-comment' };
    }
    return { proceed: false, reason: 'untrusted-comment' };
  }

  return { proceed: false, reason: 'unknown-event' };
}

function loadAgentConfig(repoRoot = path.join(__dirname, '..')) {
  const configPath = path.join(repoRoot, '.github/pipeline-agents.json');
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const engineLogins = raw.engine?.logins || [];
  const agentActsAs = (raw.agents || [])
    .map((agent) => agent.actsAs || agent.login)
    .filter(Boolean);
  return { engineLogins, agentActsAs };
}

function readEventPayload() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath || !fs.existsSync(eventPath)) {
    return {};
  }
  return JSON.parse(fs.readFileSync(eventPath, 'utf8'));
}

/** CLI for the workflow gate job: prints proceed=true|false for GITHUB_OUTPUT */
function main() {
  const eventName = process.env.GITHUB_EVENT_NAME || 'workflow_dispatch';
  const payload = readEventPayload();
  const { engineLogins, agentActsAs } = loadAgentConfig();
  const repository = process.env.GITHUB_REPOSITORY || '';
  const result = shouldWakeFromEvent({ eventName, payload, engineLogins, agentActsAs, repository });
  const out = process.env.GITHUB_OUTPUT;
  if (out) {
    fs.appendFileSync(out, `proceed=${result.proceed}\n`);
    fs.appendFileSync(out, `wake_reason=${result.reason}\n`);
  }
  console.log(JSON.stringify({ event: 'pipeline_v2_wake_gate', eventName, ...result }));
  process.exit(0);
}

module.exports = {
  shouldWakeFromEvent,
  loadAgentConfig,
  DEPLOY_WORKFLOW_NAMES,
  RUNNER_WORKFLOW_NAMES,
  MERGE_HANDLER_WORKFLOW_NAME,
  MERGE_HANDLER_WORKFLOW_PATH,
  MERGE_HANDLER_RECONCILE_CONCLUSIONS,
};

if (require.main === module) {
  main();
}
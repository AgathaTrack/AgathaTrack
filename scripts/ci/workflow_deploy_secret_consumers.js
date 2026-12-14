'use strict';

/**
 * Workflows in scope for #2478 Phase 1b (R6): deploy paths and jobs that consume
 * repository/environment secrets (automation, UAT, PROD).
 */

const path = require('path');

const WORKFLOW_BASENAMES = [
  'deploy-prod.yml',
  'deploy-uat.yml',
  'promote-uat.yml',
  'pre-uat-e2e.yml',
  'uat-live-e2e.yml',
  'uat-r11-verify.yml',
  'uat-reset-demo-data.yml',
  '_reusable-build-web.yml',
  '_reusable-e2e-local.yml',
  'execute-plan-driver.yml',
  'execute-plan-approve.yml',
  'issue-agent-pr-merge.yml',
  'auto-babysit.yml',
  'dependabot-batch-dispatch.yml',
  'issue-pipeline-v2.yml',
  'issue-pipeline-v2-migrate.yml',
  'pipeline-claude-run.yml',
  'pr-review-request.yml',
  'secondary-review-request.yml',
  'secondary-review-claude.yml',
  'secondary-review-waiver.yml',
  'wp11-owner-probe.yml',
];

const WORKFLOWS_DIR = path.join(__dirname, '..', '..', '.github', 'workflows');

function consumerWorkflowPaths() {
  return WORKFLOW_BASENAMES.map((name) => path.join(WORKFLOWS_DIR, name));
}

module.exports = {
  WORKFLOW_BASENAMES,
  consumerWorkflowPaths,
};
#!/usr/bin/env node
'use strict';

/**
 * Trusted `main` helper for pull-request-relay.yml → execute-plan-driver.yml.
 * Skips dispatch when the kill switch is off or the workflow is UI-disabled;
 * fails the step on unexpected API errors (auth, permissions, etc.).
 */

const fs = require('fs');
const path = require('path');
const { normalizeKillSwitch } = require('../../scripts/lib/execute_plan_driver_actions');
const { createGitHubClient, GitHubError } = require('../../scripts/lib/execute_plan_github');

const DRIVER_WORKFLOW = 'execute-plan-driver.yml';
const DISPATCH_REF = 'main';

/**
 * @param {{ killSwitch?: string, workflowState?: string }} opts
 * @returns {'kill-switch-off'|'workflow-disabled'|null}
 */
function relaySkipReason({ killSwitch, workflowState }) {
  if (normalizeKillSwitch(killSwitch) === 'off') return 'kill-switch-off';
  if (workflowState === 'disabled') return 'workflow-disabled';
  return null;
}

/** @param {GitHubError} err */
function isUiDisabledDispatchError(err) {
  return (
    err instanceof GitHubError
    && err.status === 422
    && /cannot trigger a ['"]workflow_dispatch['"] on a disabled workflow/i.test(err.message)
  );
}

/**
 * @param {object} client GitHub client with getWorkflow + dispatchWorkflow
 * @param {{ killSwitch: string, headRef: string, baseRef: string, log: (line: string) => void }} opts
 */
async function runDriverRelayDispatch(client, { killSwitch, headRef, baseRef, log }) {
  let workflowState = 'active';
  try {
    const meta = await client.getWorkflow(DRIVER_WORKFLOW);
    workflowState = meta?.state || 'active';
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) {
      log(`- ${DRIVER_WORKFLOW} not found on repository; treating as disabled.`);
      workflowState = 'disabled';
    } else {
      throw e;
    }
  }

  const skip = relaySkipReason({ killSwitch, workflowState });
  if (skip === 'kill-switch-off') {
    log('- EXECUTE_PLAN_DRIVER=off (kill switch); dispatch not attempted.');
    return { dispatched: false, skip };
  }
  if (skip === 'workflow-disabled') {
    log('- execute-plan-driver workflow is disabled in GitHub UI; dispatch not attempted.');
    log('- Prefer EXECUTE_PLAN_DRIVER=off with the workflow enabled (runbooks §7.4 Driver suspension).');
    return { dispatched: false, skip };
  }

  const inputs = {};
  if (headRef) inputs.head_ref = headRef;
  if (baseRef) inputs.base_ref = baseRef;

  try {
    await client.dispatchWorkflow(DRIVER_WORKFLOW, DISPATCH_REF, inputs);
  } catch (e) {
    if (isUiDisabledDispatchError(e)) {
      log('- dispatch refused: workflow disabled in GitHub UI (HTTP 422); treated as controlled skip.');
      return { dispatched: false, skip: 'workflow-disabled' };
    }
    throw e;
  }

  log(`- Dispatched ${DRIVER_WORKFLOW} on ${DISPATCH_REF} (head_ref=${headRef || '(empty)'}, base_ref=${baseRef || '(empty)'}).`);
  return { dispatched: true, skip: null };
}

async function main(env = process.env) {
  const lines = ['### execute-plan-driver relay'];
  const log = (line) => {
    console.log(line);
    lines.push(`- ${line}`);
  };
  const flushSummary = () => {
    if (env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
    }
  };

  try {
    const killSwitch = env.EXECUTE_PLAN_DRIVER ?? '';
    const headRef = (env.HEAD_REF || '').trim();
    const baseRef = (env.BASE_REF || '').trim();
    const repo = env.GITHUB_REPOSITORY;
    if (!repo) throw new Error('GITHUB_REPOSITORY is required');

    const [owner, name] = repo.split('/');
    const client = createGitHubClient({ token: env.GITHUB_TOKEN, owner, repo: name });

    const result = await runDriverRelayDispatch(client, { killSwitch, headRef, baseRef, log });
    if (result.skip) {
      log(`Relay skip: ${result.skip}.`);
    }
    flushSummary();
    if (result.dispatched || result.skip) return;
    throw new Error('unexpected relay dispatch result');
  } catch (e) {
    flushSummary();
    console.error(e);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = {
  DRIVER_WORKFLOW,
  relaySkipReason,
  isUiDisabledDispatchError,
  runDriverRelayDispatch,
};
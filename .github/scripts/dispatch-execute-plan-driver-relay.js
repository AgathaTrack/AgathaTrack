#!/usr/bin/env node
'use strict';

/**
 * Trusted `main` helper for pull-request-relay.yml → execute-plan-driver.yml.
 */

const fs = require('fs');
const { createGitHubClient } = require('../../scripts/lib/execute_plan_github');
const { dispatchExecutePlanDriver } = require('../../scripts/lib/execute_plan_driver_dispatch');

async function main(env = process.env) {
  const lines = ['### execute-plan-driver relay'];
  const log = (line) => {
    console.log(line);
    lines.push(`- ${line}`);
  };
  const flushSummary = () => {
    if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  };

  try {
    const repo = env.GITHUB_REPOSITORY;
    if (!repo) throw new Error('GITHUB_REPOSITORY is required');
    const client = createGitHubClient({ repo, token: env.GITHUB_TOKEN });
    const result = await dispatchExecutePlanDriver(client, {
      head_ref: env.HEAD_REF || '',
      base_ref: env.BASE_REF || '',
      killSwitch: env.EXECUTE_PLAN_DRIVER ?? '',
      log,
    });
    if (result.skipped) log(`Relay skip: ${result.reason}.`);
    else log('Relay: dispatched execute-plan-driver.yml');
    flushSummary();
  } catch (e) {
    flushSummary();
    console.error(`dispatch-execute-plan-driver-relay: ${e.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
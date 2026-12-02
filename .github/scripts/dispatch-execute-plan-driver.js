#!/usr/bin/env node
'use strict';

/**
 * pull-request-relay.yml driver job: filter refs, respect kill switch, dispatch without 422 on disabled workflow.
 */

const { createGitHubClient } = require('../../scripts/lib/execute_plan_github');
const { dispatchExecutePlanDriver } = require('../../scripts/lib/execute_plan_driver_dispatch');
const { normalizeKillSwitch } = require('../../scripts/lib/execute_plan_driver_actions');

async function main(env = process.env) {
  const killSwitch = normalizeKillSwitch(env.EXECUTE_PLAN_DRIVER);
  const client = createGitHubClient({ repo: env.GITHUB_REPOSITORY, token: env.GITHUB_TOKEN });
  const log = (line) => console.log(line);
  const res = await dispatchExecutePlanDriver(client, {
    head_ref: env.HEAD_REF || '',
    base_ref: env.BASE_REF || '',
    killSwitch,
    log,
  });
  if (res.skipped) {
    log(`Result: skip (${res.reason})`);
    return;
  }
  log('Result: dispatched execute-plan-driver.yml');
}

if (require.main === module) {
  main().catch((e) => {
    console.error(`dispatch-execute-plan-driver: ${e.message}`);
    process.exit(1);
  });
}

module.exports = { main };
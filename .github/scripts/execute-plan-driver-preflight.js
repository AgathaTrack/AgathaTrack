#!/usr/bin/env node
'use strict';

/**
 * Sets GITHUB_OUTPUT proceed=true|false before the automation drive job runs.
 * GH-02: skip the heavy drive job when the event cannot concern execute-plan.
 */

const fs = require('fs');
const { eventAllocatesDriver } = require('../../scripts/lib/execute_plan_driver_trigger');

function writeProceed(proceed) {
  const out = process.env.GITHUB_OUTPUT;
  if (out) fs.appendFileSync(out, `proceed=${proceed ? 'true' : 'false'}\n`);
  console.log(`execute-plan-driver preflight: proceed=${proceed}`);
}

function main(env = process.env) {
  const payload = env.EVENT_PATH ? JSON.parse(fs.readFileSync(env.EVENT_PATH, 'utf8')) : {};
  const proceed = eventAllocatesDriver({
    eventName: env.EVENT_NAME,
    payload,
    inputPlanId: env.INPUT_PLAN_ID || '',
    inputHeadRef: env.INPUT_HEAD_REF || '',
    inputBaseRef: env.INPUT_BASE_REF || '',
  });
  writeProceed(proceed);
}

if (require.main === module) {
  main();
}

module.exports = { main };
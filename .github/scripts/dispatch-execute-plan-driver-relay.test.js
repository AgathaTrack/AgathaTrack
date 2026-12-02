'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('relay sparse-checkout module graph loads without execute_plan_driver_actions', () => {
  assert.doesNotThrow(() => {
    require('../../scripts/lib/execute_plan_kill_switch');
    require('../../scripts/lib/execute_plan_plans');
    require('../../scripts/lib/execute_plan_driver_trigger');
    require('../../scripts/lib/execute_plan_driver_dispatch');
    require('./dispatch-execute-plan-driver-relay');
  });
});
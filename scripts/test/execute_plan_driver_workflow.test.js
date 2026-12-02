'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WORKFLOW = path.join(__dirname, '../../.github/workflows/execute-plan-driver.yml');

test('execute-plan-driver drive job uses one global concurrency group (issue #2005)', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  const driveBlock = text.split('  drive:')[1] || '';
  assert.match(driveBlock, /concurrency:\s*\n\s+group:\s*execute-plan-driver\s*\n/m);
  assert.doesNotMatch(driveBlock, /group:\s*execute-plan-driver-\$\{\{/);
});

test('execute-plan-driver drive job skips runner when kill switch is off (GH-02)', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  const driveBlock = text.split('  drive:')[1].split('jobs:')[0] || text.split('  drive:')[1] || '';
  assert.match(driveBlock, /vars\.EXECUTE_PLAN_DRIVER == 'on' \|\| vars\.EXECUTE_PLAN_DRIVER == 'dry-run'/);
});

test('execute-plan-driver workflow_dispatch exposes head_ref and base_ref via env (#2823)', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  assert.match(text, /head_ref:\s*\{/);
  assert.match(text, /base_ref:\s*\{/);
  assert.match(text, /INPUT_HEAD_REF:\s*\$\{\{\s*inputs\.head_ref\s*\}\}/);
  assert.match(text, /INPUT_BASE_REF:\s*\$\{\{\s*inputs\.base_ref\s*\}\}/);
  const driveStep = text.split('      - name: Drive active plans')[1] || '';
  assert.doesNotMatch(driveStep, /run:.*inputs\.head_ref/s);
  assert.doesNotMatch(driveStep, /run:.*inputs\.base_ref/s);
});

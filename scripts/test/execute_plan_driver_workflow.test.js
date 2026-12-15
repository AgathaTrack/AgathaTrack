'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WORKFLOW = path.join(__dirname, '../../.github/workflows/execute-plan-driver.yml');
const RELAY = path.join(__dirname, '../../.github/workflows/pull-request-relay.yml');

test('execute-plan-driver drive job uses one global concurrency group (issue #2005)', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  const driveBlock = text.split('  drive:')[1] || '';
  assert.match(driveBlock, /concurrency:\s*\n\s+group:\s*execute-plan-driver\s*\n/m);
  assert.doesNotMatch(driveBlock, /group:\s*execute-plan-driver-\$\{\{/);
});

test('execute-plan-driver preflight and drive split (GH-02)', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  assert.match(text, /preflight:/);
  assert.match(text, /execute-plan-driver-preflight\.js/);
  assert.match(text, /needs: preflight/);
  assert.match(text, /needs\.preflight\.outputs\.proceed == 'true'/);
  assert.match(text, /vars\.EXECUTE_PLAN_DRIVER == 'on' \|\| vars\.EXECUTE_PLAN_DRIVER == 'dry-run'/);
});

test('pull-request-relay driver job kill switch and bootstrap', () => {
  const text = fs.readFileSync(RELAY, 'utf8');
  const driverBlock = text.split('  driver:')[1].split('  pr-review-request:')[0];
  assert.match(driverBlock, /vars\.EXECUTE_PLAN_DRIVER == 'on' \|\| vars\.EXECUTE_PLAN_DRIVER == 'dry-run'/);
  assert.match(driverBlock, /dispatch-execute-plan-driver-relay\.js/);
  assert.match(driverBlock, /not on main yet; using legacy gh workflow run/);
});

test('pr-review-request relay listens for synchronize, edited base change, and ignores moved-head skip', () => {
  const text = fs.readFileSync(RELAY, 'utf8');
  const block = text.split('  pr-review-request:')[1].split('  auto-babysit:')[0];
  assert.match(block, /synchronize/);
  assert.match(block, /github\.event\.action == 'edited'/);
  assert.match(block, /github\.event\.changes\.base/);
});

test('execute-plan-driver workflow_dispatch exposes head_ref and base_ref via env (#2823)', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  assert.match(text, /head_ref:\s*\{/);
  assert.match(text, /base_ref:\s*\{/);
  const driveStep = text.split('      - name: Drive active plans')[1] || '';
  assert.match(driveStep, /INPUT_HEAD_REF:\s*\$\{\{\s*inputs\.head_ref\s*\}\}/);
  assert.match(driveStep, /INPUT_BASE_REF:\s*\$\{\{\s*inputs\.base_ref\s*\}\}/);
  assert.doesNotMatch(driveStep, /run:.*inputs\.head_ref/s);
});
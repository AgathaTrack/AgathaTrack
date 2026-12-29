'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeFixture, outcomes, pr } = require('../test/helpers/merge_coordination_fixture.js');
const { driverSkipsDeliveryGuard } = require('./babysit_pipeline_delivery_guard_lib');

test('merge skills skip the guard only outside the pipeline', () => {
  for (const driver of ['babysit-plus', 'babysit-uat']) {
    assert.equal(driverSkipsDeliveryGuard(driver, {}), true, driver);
    assert.equal(driverSkipsDeliveryGuard(driver, { PIPELINE_AGENT_ID: 'cursor-a' }), false, 'engine-launched');
    assert.equal(driverSkipsDeliveryGuard(driver, { PIPELINE_DELIVERY_ROLE: 'ship-orchestrator' }), false, 'role');
  }
  for (const driver of [null, undefined, '', 'babysit', 'ship-issue']) {
    assert.equal(driverSkipsDeliveryGuard(driver, {}), false, String(driver));
  }
});

test('the preflight refuses an unknown --driver', () => {
  const script = path.join(__dirname, '..', 'babysit_merge_preflight.mjs');
  const r = spawnSync(process.execPath, [script, '--pr', '1', '--recheck', '--driver', 'babysit'], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--driver must be one of: babysit-plus, babysit-uat/);
});

test('--driver carries through the runner to the claim and recheck; every other merge gate still applies', () => {
  const linked = (over = {}) => pr(900, { title: 'Fix (#3200)', body: 'Refs #3200', ...over });
  const run = (over, flags, env = {}) => {
    const f = makeFixture({ behind: 0, prs: { 900: linked(over) } });
    try {
      const r = f.runUniversal(['--merge', ...flags], { GH_FAKE_GUARD_REFUSES: '1', ...env });
      return { outcome: outcomes(r.stdout).at(-1)?.outcome, merged: f.readState().prs['900'].merged === true };
    } finally {
      f.cleanup();
    }
  };
  const driver = ['--driver', 'babysit-plus'];
  assert.deepEqual(run({}, driver), { outcome: 'merge_completed', merged: true });
  assert.equal(run({}, []).merged, false, 'no driver: the guard refuses');
  assert.equal(run({}, driver, { PIPELINE_AGENT_ID: 'cursor-a' }).merged, false, 'engine-launched');
  assert.equal(run({ labels: ['do-not-merge'] }, driver).merged, false, 'do-not-merge');
  assert.equal(run({ title: 'Fix' }, driver).merged, false, 'delivery title rule');
});

test('the runner refuses --driver without --merge, before it touches the PR', () => {
  const f = makeFixture({ behind: 1 });
  try {
    const before = f.head();
    const r = f.runUniversal(['--driver', 'babysit-plus']);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /--driver requires --merge/);
    assert.equal(f.head(), before);
    assert.deepEqual(f.calls(), []);
  } finally {
    f.cleanup();
  }
});

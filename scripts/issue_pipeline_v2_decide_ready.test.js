'use strict';

// #3096 P3: decideReady promotes only on confirmed engine delivery launch handoff.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { decide } = require('./issue_pipeline_v2_decide');
const { deriveLaunchFacts, buildLaunchRecord } = require('./issue_pipeline_v2_launch');

const config = loadConfig();
const MIN = 60 * 1000;
const NOW = Date.parse('2026-11-23T12:00:00Z');

const facts = (overrides) => ({
  mode: 'on',
  onBoard: true,
  now: NOW,
  labels: [],
  stage: 'Ready',
  deliveryMethod: 'PR',
  wip: 0,
  ...overrides,
});

const rowOf = (overrides) => decide(facts(overrides), config);

test('Ready: confirmed delivery launch with busy promotes; busy alone does not', () => {
  const ready = { deliveryMethod: 'PR' };
  assert.equal(
    rowOf({
      ...ready,
      launch: { runId: 'r1', startedAt: NOW - 5 * MIN, busy: true, confirmedDeliveryLaunch: true },
    }).to,
    'In progress',
  );
  assert.equal(
    rowOf({ ...ready, launch: { busy: true, confirmedDeliveryLaunch: false } }).reason,
    'ready.busy-without-confirmed-launch',
  );
});

test('decideReady: busy without launch record does not promote', () => {
  const ready = {
    wip: 0,
    deliveryMethod: 'PR',
    launch: { busy: true, failures: 0, confirmedDeliveryLaunch: false },
  };
  assert.equal(decide(facts(ready), config).reason, 'ready.busy-without-confirmed-launch');
});

test('deriveLaunchFacts: busy alone without an engine delivery record is not confirmed', () => {
  const engineLogins = ['pawpet-bot'];
  const factsBusy = deriveLaunchFacts({ comments: [], engineLogins, labels: ['busy'], attempts: 0 });
  assert.equal(factsBusy.busy, true);
  assert.equal(factsBusy.confirmedDeliveryLaunch, false);

  const pending = {
    body: '<!-- v2:launch-pending agent=pawpet-bot purpose=delivery -->\nLaunching',
    user: { login: 'pawpet-bot' },
    created_at: '2026-11-18T10:00:00Z',
  };
  const handoff = deriveLaunchFacts({ comments: [pending], engineLogins, labels: ['busy'], attempts: 0 });
  assert.equal(handoff.confirmedDeliveryLaunch, true);

  const started = {
    body: buildLaunchRecord({ runId: 'r1', agent: 'cursor-a', purpose: 'delivery' }),
    user: { login: engineLogins[0] },
    created_at: '2026-11-18T10:00:00Z',
  };
  const launched = deriveLaunchFacts({ comments: [started], engineLogins, labels: ['busy'], attempts: 0 });
  assert.equal(launched.confirmedDeliveryLaunch, true);
});

test('deriveLaunchFacts: delivery launch before v2:delivered does not confirm a new busy handoff', () => {
  const engineLogins = ['pawpet-bot'];
  const started = {
    body: buildLaunchRecord({ runId: 'r-old', agent: 'cursor-a', purpose: 'delivery' }),
    user: { login: 'pawpet-bot' },
    created_at: '2026-11-18T10:00:00Z',
  };
  const delivered = {
    body: '<!-- v2:delivered pr=42 -->\nShipped.',
    user: { login: 'pawpet-bot' },
    created_at: '2026-11-19T10:00:00Z',
  };
  const facts = deriveLaunchFacts({
    comments: [started, delivered],
    engineLogins,
    labels: ['busy'],
    attempts: 0,
  });
  assert.equal(facts.confirmedDeliveryLaunch, false);
});
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decide } = require('../issue_pipeline_v2_decide');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { buildLaunchAcked, buildLaunchRecord } = require('../issue_pipeline_v2_launch');
const { launchEndedWithoutDelivery } = require('./pipeline_launch_runner_status');

const config = loadConfig();
const IN_PROGRESS = ['In', ' progress'].join('');
const engine = ['pawpet-engine'];

test('launch-acked facts expose runId for runner status', () => {
  const { deriveLaunchFacts } = require('../issue_pipeline_v2_launch');
  const at = '2026-12-21T00:48:00Z';
  const ack = {
    user: { login: 'pawpet-engine' },
    created_at: at,
    body: buildLaunchAcked({ runId: 'claude:abc' }),
  };
  const facts = deriveLaunchFacts({ comments: [ack], engineLogins: engine, labels: ['busy'], attempts: 0 });
  assert.equal(facts.runId, 'claude:abc');
  assert.equal(facts.startedAt, Date.parse(at));
});

test('launchEndedWithoutDelivery when runner failed and no done verdict', () => {
  const comments = [
    {
      user: { login: 'pawpet-engine' },
      created_at: '2026-12-21T00:24:00Z',
      body: buildLaunchRecord({
        runId: 'claude:dead',
        agent: 'claude-a',
        purpose: 'delivery',
        stage: IN_PROGRESS,
        nonce: 'aa'.repeat(16),
      }),
    },
    {
      user: { login: 'pawpet-engine' },
      created_at: '2026-12-21T00:25:00Z',
      body: buildLaunchAcked({ runId: 'claude:dead' }),
    },
  ];
  const facts = {
    delivery: { busy: true, engineLaunched: true },
    launch: {
      busy: true,
      confirmedDeliveryLaunch: true,
      runId: 'claude:dead',
      runnerState: 'failed',
      doneVerdictSinceLaunch: false,
    },
  };
  assert.equal(launchEndedWithoutDelivery(facts), true);
  const action = decide(
    {
      mode: 'on',
      onBoard: true,
      stage: IN_PROGRESS,
      now: Date.parse('2026-12-21T01:00:00Z'),
      deliveryMethod: 'PR',
      ...facts,
      delivery: { ...facts.delivery, resumed: false, lastActivityAt: Date.parse('2026-12-21T00:30:00Z') },
    },
    config,
  );
  assert.equal(action.type, 'resume');
  assert.equal(action.row, 'progress.run-failed');
});
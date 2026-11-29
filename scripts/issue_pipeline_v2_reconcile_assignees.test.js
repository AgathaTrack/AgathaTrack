'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launchInFlight, run } = require('./issue_pipeline_v2_reconcile_assignees');
const { loadConfig } = require('./issue_pipeline_v2_config');

const config = loadConfig();
const MIN = 60 * 1000;
const NOW = Date.parse('2026-11-28T12:00:00Z');
const ack = config.limits.ackWindowMin * MIN;

test('launchInFlight treats busy as in flight', () => {
  assert.equal(launchInFlight({ labels: ['busy'], comments: [], engineLogins: [], now: NOW, ackWindowMs: ack }), true);
});

test('launchInFlight sees recent delivery launch inside ack window', () => {
  const comments = [
    {
      user: { login: 'pawpet-engine' },
      body: '<!-- v2:launch run=r1 agent=pawpet-bot purpose=delivery -->',
      created_at: new Date(NOW - 2 * MIN).toISOString(),
    },
  ];
  assert.equal(
    launchInFlight({ labels: [], comments, engineLogins: config.engine.logins, now: NOW, ackWindowMs: ack }),
    true,
  );
});

test('run dry-run lists stale pool assignees', async () => {
  const report = await run({
    owner: 'o',
    repo: 'r',
    projectsPat: 'pat',
    projectId: '1',
    statusFieldId: '2',
    live: false,
    io: {
      config,
      fields: {
        stage: { id: 1, name: 'Stage', options: ['Ready'] },
        blocked: { id: 2, name: 'Blocked', options: [] },
        attempts: { id: 3, name: 'Attempts', options: [] },
      },
      listProjectIssues: async () => [
        { issue: { number: 9, state: 'OPEN' }, status: 'Ready' },
      ],
      getIssue: async () => ({
        number: 9,
        state: 'open',
        labels: [],
        assignees: [{ login: 'pawpet-bot' }],
        issue_field_values: [],
      }),
      listComments: async () => [],
      now: NOW,
    },
  });
  assert.equal(report.length, 1);
  assert.equal(report[0].reason, 'stale-pool-assignee');
  assert.equal(report[0].cleared, undefined);
});
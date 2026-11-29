'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { holderFromComments, run } = require('./issue_pipeline_v2_reconcile_assignees');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { buildAatLaunch } = require('./issue_pipeline_v2_acceptance');

const config = loadConfig();
const MIN = 60 * 1000;
const NOW = Date.parse('2026-11-28T12:00:00Z');
const engineComment = (body, minutesAgo) => ({
  user: { login: config.engine.logins[0] },
  body,
  created_at: new Date(NOW - minutesAgo * MIN).toISOString(),
});
const launchOf = (agent, minutesAgo) =>
  engineComment(`<!-- v2:launch run=r1 agent=${agent} purpose=delivery -->`, minutesAgo);

test('reconcile: busy with a launch in the ack window holds the launching agent', () => {
  const comments = [launchOf('pawpet-bot', 2)];
  const holder = holderFromComments({ comments, labels: ['busy'], stage: 'In progress', blocked: '', config, now: NOW });
  assert.equal(holder, 'pawpet-bot');
});

test('reconcile: busy with no known agent is unknown, so nothing is stale', () => {
  const holder = holderFromComments({ comments: [], labels: ['busy'], stage: 'In progress', blocked: '', config, now: NOW });
  assert.equal(holder, undefined);
});

test('reconcile: a pending AAT (launch with no result) is not reported stale', () => {
  const comments = [engineComment(buildAatLaunch({ mergeSha: 'abc123', runId: 'r7', agent: 'pawpet-bot' }), 5)];
  const holder = holderFromComments({ comments, labels: [], stage: 'In Main', blocked: '', config, now: NOW });
  assert.equal(holder, 'pawpet-bot');
});

test('reconcile: a settled AAT names nobody', () => {
  const comments = [
    engineComment(buildAatLaunch({ mergeSha: 'abc123', runId: 'r7', agent: 'pawpet-bot' }), 5),
    {
      user: { login: 'pawpet-bot' },
      body: '<!-- v2:aat merge=abc123 verdict=pass -->',
      created_at: new Date(NOW - 4 * MIN).toISOString(),
    },
  ];
  assert.equal(holderFromComments({ comments, labels: [], stage: 'In Main', blocked: '', config, now: NOW }), null);
});

test('reconcile: a delivery run that ended names nobody', () => {
  const comments = [launchOf('pawpet-bot', 60 * 24)];
  assert.equal(holderFromComments({ comments, labels: [], stage: 'In UAT', blocked: '', config, now: NOW }), null);
});

test('run dry-run: a pending AAT pool assignee is not reported stale', async () => {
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
        stage: { id: 1, name: 'Stage', options: ['In UAT'] },
        blocked: { id: 2, name: 'Blocked', options: [] },
        attempts: { id: 3, name: 'Attempts', options: [] },
      },
      listProjectIssues: async () => [{ issue: { number: 9, state: 'OPEN' }, status: 'Ready' }],
      getIssue: async () => ({
        number: 9,
        state: 'open',
        labels: [],
        assignees: [{ login: 'pawpet-bot' }],
        issue_field_values: [],
      }),
      listComments: async () => [engineComment(buildAatLaunch({ mergeSha: 'abc123', runId: 'r7', agent: 'pawpet-bot' }), 5)],
      now: NOW,
    },
  });
  assert.deepEqual(report, []);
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
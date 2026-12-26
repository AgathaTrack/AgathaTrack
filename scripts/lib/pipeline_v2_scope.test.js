'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  launchAllowedByGoLabel,
  shouldDryRunAction,
} = require('./pipeline_v2_scope');

describe('pipeline_v2_scope', () => {
  const env = { ISSUE_PIPELINE_V2: 'on', ISSUE_PIPELINE_V2_LABEL: 'go' };

  test('without go: finishing writes apply', () => {
    const action = { type: 'set-stage', to: 'In Main' };
    assert.equal(shouldDryRunAction({ action, labels: [], env, live: true }), false);
  });

  test('without go: launches dry-run', () => {
    const action = { type: 'launch', agent: 'worker' };
    assert.equal(shouldDryRunAction({ action, labels: [], env, live: true }), true);
    assert.equal(launchAllowedByGoLabel({ labels: [], env }), false);
  });

  test('with go: launches allowed', () => {
    const action = { type: 'launch', agent: 'worker' };
    assert.equal(shouldDryRunAction({ action, labels: ['go'], env, live: true }), false);
  });

  test('decide dry-run facts gate launches on scope without env on', () => {
    assert.equal(launchAllowedByGoLabel({ labels: [], mode: 'dry-run' }), true);
    assert.equal(launchAllowedByGoLabel({ labels: [], env, mode: 'dry-run' }), false);
  });

  test('go label limits WIP launches only', async () => {
    const { tick } = require('../issue_pipeline_v2');
    const config = require('../issue_pipeline_v2_config').loadConfig();
    const field = (name) => [{ field_id: 1, single_select_option: { name } }];
    const issues = {
      1: { number: 1, body: '', labels: [], issue_field_values: field('In progress') },
      10: { number: 10, body: '', labels: [], issue_field_values: field('Ready') },
      11: { number: 11, body: '', labels: [{ name: 'pipeline-beta' }], issue_field_values: field('Ready') },
    };
    const board = [1, 10, 11].map((number) => ({ issue: { number, state: 'OPEN', repository: { name: 'AgathaTrack', owner: { login: 'AgathaTrack' } } } }));
    const prior = process.env.ISSUE_PIPELINE_V2;
    process.env.ISSUE_PIPELINE_V2 = 'on';
    try {
      const result = await tick({
        owner: 'AgathaTrack',
        repo: 'AgathaTrack',
        token: 't',
        projectsPat: 'p',
        projectId: 'P',
        statusFieldId: 'S',
        io: {
          config,
          scopeLabel: 'pipeline-beta',
          checkEngineIdentity: async () => ({ ok: true, login: 'pawpet-engine' }),
          fields: { stage: { id: 1, name: 'Stage', options: [] }, blocked: { id: 2, name: 'Blocked', options: [] }, attempts: { id: 3, name: 'Attempts', options: [] } },
          listProjectIssues: async () => board,
          getIssue: async (n) => issues[n],
          listIssueComments: async () => [],
          listLinkedPrs: async () => [],
          applyAction: async ({ action, ctx }) => ({
            applied: action.type === 'launch' && !ctx.dryRun ? [`launch:${action.agent}`] : [],
            calls: [],
          }),
        },
      });
      assert.ok(!result.actions.find((a) => a.issue === 10)?.applied?.length);
      assert.ok(result.actions.find((a) => a.issue === 11)?.applied?.length);
    } finally {
      if (prior === undefined) delete process.env.ISSUE_PIPELINE_V2;
      else process.env.ISSUE_PIPELINE_V2 = prior;
    }
  });
});
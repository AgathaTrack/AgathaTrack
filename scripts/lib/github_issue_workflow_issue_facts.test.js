'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakeFetch } = require('../test/helpers/execute_plan_fake_fetch');
const { createGitHubClient } = require('./execute_plan_github');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { loadIssueWorkflowFacts } = require('./github_issue_workflow_issue_facts');

const ORG_FIELDS_PATH = 'GET /orgs/AgathaTrack/issue-fields';
const ISSUE_NUMBER = 3000 + 137;

function botReadRoutes(issueBody) {
  const R = '/repos/AgathaTrack/AgathaTrack';
  return {
    [ORG_FIELDS_PATH]: { status: 404, body: { message: 'Not Found' } },
    [`GET ${R}/issues/${ISSUE_NUMBER}`]: { body: issueBody },
  };
}

describe('loadIssueWorkflowFacts (bot token read path)', () => {
  test('reads stage, blocked and attempts from issue_field_values by name; never calls org issue-fields', async (t) => {
    const fake = createFakeFetch(
      botReadRoutes({
        state: 'open',
        body: 'Method: PR',
        labels: [{ name: 'busy' }, { name: 'task' }],
        assignees: [{ login: 'pawpet-bot' }],
        issue_field_values: [
          { issue_field_name: 'Stage', single_select_option: { name: 'Ready' } },
          { issue_field_name: 'Blocked', single_select_option: { name: 'question' } },
          { issue_field_name: 'Attempts', value: 2 },
        ],
      }),
    );
    t.mock.method(globalThis, 'fetch', fake);
    const client = createGitHubClient({
      repo: 'AgathaTrack/AgathaTrack',
      token: 't',
      fetchImpl: fake,
    });
    const facts = await loadIssueWorkflowFacts({
      client,
      issueNumber: ISSUE_NUMBER,
      config: loadConfig(),
    });
    assert.equal(facts.stage, 'Ready');
    assert.equal(facts.blocked, 'question');
    assert.equal(facts.parsed.attempts, 2);
    assert.equal(facts.busy, true);
    assert.equal(facts.fields, null);
    assert.equal(
      fake.calls.some((call) => call.key === ORG_FIELDS_PATH),
      false,
    );
  });

  test('unset pipeline fields read as empty defaults', async (t) => {
    const fake = createFakeFetch(
      botReadRoutes({
        state: 'open',
        body: '',
        labels: [],
        issue_field_values: [],
      }),
    );
    t.mock.method(globalThis, 'fetch', fake);
    const client = createGitHubClient({
      repo: 'AgathaTrack/AgathaTrack',
      token: 't',
      fetchImpl: fake,
    });
    const facts = await loadIssueWorkflowFacts({
      client,
      issueNumber: ISSUE_NUMBER,
      config: loadConfig(),
    });
    assert.equal(facts.stage, '');
    assert.equal(facts.blocked, '');
    assert.equal(facts.parsed.attempts, 0);
    assert.equal(fake.calls.some((call) => call.key === ORG_FIELDS_PATH), false);
  });
});
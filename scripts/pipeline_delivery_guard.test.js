'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyOwnerAssigneeOverride, loadConfig } = require('./issue_pipeline_v2_config');
const { buildEvalInput } = require('./pipeline_delivery_guard');
const { evaluateDeliveryEligibility, EXIT } = require('./lib/pipeline_delivery_eligibility');
const { classifyMergeCloseoutEligibility } = require('./lib/pipeline_delivery_closeout_evidence');
const { createFakeFetch } = require('./test/helpers/execute_plan_fake_fetch');
const { createGitHubClient } = require('./lib/execute_plan_github');
const { loadIssueWorkflowFacts } = require('./lib/github_issue_workflow_issue_facts');

const ENGINE = ['pawpet-engine'];
const iso = (ms) => new Date(ms).toISOString();
const comment = (id, login, ms, body) => ({
  id,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(ms),
  body,
});

test('buildEvalInput passes configured ownerAssignee into closeout eligibility (#3134)', () => {
  const mergedAt = '2026-12-14T20:22:00Z';
  const mergedMs = Date.parse(mergedAt);
  const owner = 'KanopeeKa';
  const flags = { operation: 'closeout', role: 'delivery-worker' };
  const ctx = {
    issueNumber: 3134,
    facts: {
      stage: 'In Main',
      labels: ['ship-issue', 'delivery-issue'],
      blocked: '',
      manualOnly: false,
    },
    comments: [
      comment(
        1,
        owner,
        mergedMs - 3600000,
        'Option 1 for closure :\n(1) engine adoption comment + tick to post v2:delivered / move In Main;',
      ),
    ],
    config: { engine: { logins: ENGINE }, limits: { ownerAssignee: owner } },
    auth: {
      authoritativeMode: 'on',
      authoritativeModeReadable: true,
      scopeLabel: '',
      scopeReadable: true,
    },
    caller: { pipelineAgentId: 'cursor-a' },
    pull: { number: 3100, merged_at: mergedAt, body: 'Refs #3134', title: 'Fix' },
    mergedAt,
  };

  const input = buildEvalInput(ctx, flags);
  assert.equal(input.ownerAssignee, owner);
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: input.comments,
      engineLogins: input.engineLogins,
      mergedAt,
      pullNumber: 3100,
      issueNumber: 3134,
      labels: input.labels,
      ownerAssignee: input.ownerAssignee,
    }),
    'confirmed-eligible',
  );

  const decision = evaluateDeliveryEligibility(input);
  assert.equal(decision.allowed, true);
  assert.equal(decision.exitCode, EXIT.allowed);
});

test('buildEvalInput uses AGENT_ASSIGNEE override via loadContext config path (#3134)', () => {
  const mergedAt = '2026-12-14T20:22:00Z';
  const flags = { operation: 'closeout', role: 'delivery-worker' };
  const prev = process.env.AGENT_ASSIGNEE;
  process.env.AGENT_ASSIGNEE = 'EnvOwnerLogin';
  try {
    const config = applyOwnerAssigneeOverride(loadConfig(), process.env.AGENT_ASSIGNEE);
    const input = buildEvalInput(
      {
        issueNumber: 3134,
        facts: { stage: 'In Main', labels: [], blocked: '', manualOnly: false },
        comments: [],
        config,
        auth: {
          authoritativeMode: 'on',
          authoritativeModeReadable: true,
          scopeLabel: '',
          scopeReadable: true,
        },
        caller: {},
        pull: { number: 1, merged_at: mergedAt, body: 'Refs #3134', title: 'Fix' },
        mergedAt,
      },
      flags,
    );
    assert.equal(input.ownerAssignee, 'EnvOwnerLogin');
  } finally {
    if (prev === undefined) delete process.env.AGENT_ASSIGNEE;
    else process.env.AGENT_ASSIGNEE = prev;
  }
});

test('buildEvalInput without ownerAssignee leaves ship-issue owner adoption ineligible', () => {
  const mergedAt = '2026-12-14T20:22:00Z';
  const mergedMs = Date.parse(mergedAt);
  const flags = { operation: 'closeout', role: 'delivery-worker' };
  const ctx = {
    issueNumber: 3134,
    facts: {
      stage: 'In Main',
      labels: ['ship-issue', 'delivery-issue'],
      blocked: '',
      manualOnly: false,
    },
    comments: [
      comment(
        1,
        'KanopeeKa',
        mergedMs - 3600000,
        'Option 1 for closure :\n(1) engine adoption comment + tick to post v2:delivered / move In Main;',
      ),
    ],
    config: { engine: { logins: ENGINE }, limits: {} },
    auth: {
      authoritativeMode: 'on',
      authoritativeModeReadable: true,
      scopeLabel: '',
      scopeReadable: true,
    },
    caller: { pipelineAgentId: 'cursor-a' },
    pull: { number: 3100, merged_at: mergedAt, body: 'Refs #3134', title: 'Fix' },
    mergedAt,
  };

  const input = buildEvalInput(ctx, flags);
  assert.equal(input.ownerAssignee, undefined);
  assert.equal(
    classifyMergeCloseoutEligibility({
      comments: input.comments,
      engineLogins: input.engineLogins,
      mergedAt,
      pullNumber: 3100,
      issueNumber: 3134,
      labels: input.labels,
      ownerAssignee: input.ownerAssignee,
    }),
    'confirmed-premature',
  );
});

test('buildEvalInput uses loadIssueWorkflowFacts stage when org issue-fields is unavailable (name-based field reads)', async () => {
  const issueNumber = 3000 + 137;
  const R = '/repos/AgathaTrack/AgathaTrack';
  const ORG_FIELDS = 'GET /orgs/AgathaTrack/issue-fields';
  const fake = createFakeFetch({
    [ORG_FIELDS]: { status: 404, body: { message: 'Not Found' } },
    [`GET ${R}/issues/${issueNumber}`]: {
      body: {
        state: 'open',
        body: 'Method: PR',
        labels: [{ name: 'busy' }],
        issue_field_values: [
          { issue_field_name: 'Stage', single_select_option: { name: 'Ready' } },
          { issue_field_name: 'Blocked', value: '' },
          { issue_field_name: 'Attempts', value: 0 },
        ],
      },
    },
  });
  const client = createGitHubClient({ repo: 'AgathaTrack/AgathaTrack', token: 't', fetchImpl: fake });
  const facts = await loadIssueWorkflowFacts({ client, issueNumber, config: loadConfig() });
  const flags = { operation: 'implement', role: '[REDACTED]-worker' };
  const input = buildEvalInput(
    {
      issueNumber,
      facts,
      comments: [],
      config: loadConfig(),
      auth: {
        authoritativeMode: 'on',
        authoritativeModeReadable: true,
        scopeLabel: '',
        scopeReadable: true,
      },
      caller: { pipelineAgentId: '[REDACTED]-worker' },
      pull: null,
      mergedAt: null,
    },
    flags,
  );
  assert.equal(input.stage, 'Ready');
  assert.equal(fake.calls.some((call) => call.key === ORG_FIELDS), false);
});

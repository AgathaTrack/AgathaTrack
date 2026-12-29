'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildEvalInput, loadContext } = require('./pipeline_delivery_guard');
const { evaluateDeliveryEligibility, EXIT } = require('./lib/pipeline_delivery_eligibility');
const { createFakeFetch } = require('./test/helpers/execute_plan_fake_fetch');

const ENGINE = ['pawpet-engine'];
const iso = (ms) => new Date(ms).toISOString();
const comment = (id, login, ms, body) => ({
  id,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(ms),
  body,
});

test('the guard loads stage and Blocked from the issue payload; the org issue-fields route is never called', async (t) => {
  const issueNumber = 3000 + 137;
  const R = '/repos/AgathaTrack/AgathaTrack';
  const ORG_FIELDS = 'GET /orgs/AgathaTrack/issue-fields';
  const variable = (name, value) => ({ [`GET ${R}/actions/variables/${name}`]: { body: { name, value } } });
  const fake = createFakeFetch({
    [ORG_FIELDS]: { status: 404, body: { message: 'Not Found' } },
    ...variable('ISSUE_PIPELINE_V2', 'on'),
    ...variable('ISSUE_PIPELINE_V2_LABEL', ''),
    [`GET ${R}/issues/${issueNumber}/comments?page=1&per_page=100`]: { body: [] },
    [`GET ${R}/issues/${issueNumber}`]: {
      body: {
        state: 'open',
        body: 'Method: PR',
        labels: [{ name: 'busy' }],
        issue_field_values: [
          { issue_field_name: 'Stage', single_select_option: { name: 'In progress' } },
          { issue_field_name: 'Blocked', single_select_option: { name: 'paused' } },
          { issue_field_name: 'Attempts', value: 0 },
        ],
      },
    },
  });
  // Replace the global fetch, not one client: `loadOrgFields` does its own requests, so an injected client would miss it.
  t.mock.method(globalThis, 'fetch', fake);
  const env = { GH_TOKEN: 'test-token', GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack' };
  const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const flags = { operation: 'implement', role: 'delivery-worker', issue: String(issueNumber) };
  const input = buildEvalInput(await loadContext(flags), flags);

  assert.equal(input.stage, 'In progress');
  assert.equal(input.blocked, 'paused');
  assert.equal(fake.calls.some((call) => call.key === `GET ${R}/issues/${issueNumber}`), true);
  assert.equal(fake.calls.some((call) => call.key === ORG_FIELDS), false);
});

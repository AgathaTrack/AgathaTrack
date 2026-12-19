'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { launch } = require('./cursor');

const issue = {
  number: 7,
  html_url: 'https://github.com/AgathaTrack/AgathaTrack/issues/7',
  title: 'Sample issue',
  body: '',
  labels: [],
};

/**
 * Runs the Cursor runner launch with stubs and records the options handed to
 * `buildAgentPrompt`, so the compact predicate is asserted at the runner boundary.
 */
async function promptOptionsFor({ method, purpose }) {
  const promptCalls = [];
  const launcherCalls = [];
  await launch({
    agent: { id: 'cursor-a' },
    issue,
    owner: 'AgathaTrack',
    repo: 'AgathaTrack',
    stage: 'In progress',
    method,
    nonce: 'nonce1',
    purpose,
    apiKey: 'key',
    config: {},
    deps: {
      payload: {
        buildAgentPayload: () => ({ issue: { number: issue.number, type: 'task' } }),
        buildAgentPrompt: (payload, opts) => {
          promptCalls.push(opts);
          return 'PROMPT';
        },
      },
      launcher: async (args) => {
        launcherCalls.push(args);
        return { run: { id: 'run-1' }, agent: { url: null, id: null } };
      },
    },
  });
  assert.equal(promptCalls.length, 1, 'buildAgentPrompt is called exactly once per launch');
  assert.equal(launcherCalls.length, 1, 'the launcher is called exactly once per launch');
  return promptCalls[0];
}

test('PR delivery launches request the compact agent prompt', async () => {
  const opts = await promptOptionsFor({ method: 'PR', purpose: 'delivery' });
  assert.deepEqual(opts, { compact: true });
});

test('PR resume launches request the compact agent prompt', async () => {
  const opts = await promptOptionsFor({ method: 'PR', purpose: 'resume' });
  assert.deepEqual(opts, { compact: true });
});

test('PR launches for other purposes keep the full agent prompt', async () => {
  for (const purpose of ['doorbell', 'babysit', 'closeout', 'spec']) {
    const opts = await promptOptionsFor({ method: 'PR', purpose });
    assert.deepEqual(opts, { compact: false }, `purpose ${purpose} must not be compact`);
  }
});

test('non-PR methods keep the full agent prompt even for delivery and resume', async () => {
  for (const purpose of ['delivery', 'resume']) {
    const opts = await promptOptionsFor({ method: 'Issue', purpose });
    assert.deepEqual(opts, { compact: false }, `method Issue ${purpose} must not be compact`);
  }
});

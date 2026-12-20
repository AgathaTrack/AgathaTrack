'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');

test('pr-review-request relay proceeds when event head was superseded', async () => {
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const { pathname } = new URL(url);
    const method = init.method || 'GET';
    if (method === 'GET' && pathname === '/repos/o/r/pulls/42') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          number: 42,
          state: 'open',
          merged_at: null,
          head: { sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
        }),
        text: async () => '',
      };
    }
    throw new Error(`unexpected fetch ${method} ${pathname}`);
  };

  const originalExec = cp.execFileSync;
  cp.execFileSync = (...args) => {
    calls.push(args);
    return Buffer.from('');
  };

  let main;
  try {
    delete require.cache[require.resolve('../../.github/scripts/dispatch-pr-handler-relay.js')];
    ({ main } = require('../../.github/scripts/dispatch-pr-handler-relay'));
    await main({
      WORKFLOW_FILE: 'pr-review-request.yml',
      PR_NUMBER: '42',
      EVENT_HEAD_SHA: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 't',
    });
  } finally {
    global.fetch = originalFetch;
    cp.execFileSync = originalExec;
    delete require.cache[require.resolve('../../.github/scripts/dispatch-pr-handler-relay.js')];
  }

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1].slice(0, 6), ['workflow', 'run', 'pr-review-request.yml', '--repo', 'o/r', '--ref']);
});

test('secondary-review-request relay skips when workflow is absent on default branch', async (t) => {
  const config = require('../lib/secondary_review_config');
  t.mock.method(config, 'resolveEffectiveMode', () => 'main-only');
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const { pathname } = new URL(url);
    const method = init.method || 'GET';
    if (method === 'GET' && pathname === '/repos/o/r/pulls/7') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          number: 7,
          state: 'open',
          merged_at: null,
          head: { sha: 'c'.repeat(40) },
        }),
        text: async () => '',
      };
    }
    throw new Error(`unexpected fetch ${method} ${pathname}`);
  };

  const originalExec = cp.execFileSync;
  cp.execFileSync = (...args) => {
    calls.push(args);
    if (args[1]?.[0] === 'workflow' && args[1]?.[1] === 'view') {
      throw new Error('HTTP 404: not found');
    }
    return Buffer.from('');
  };

  let main;
  try {
    delete require.cache[require.resolve('../../.github/scripts/dispatch-pr-handler-relay.js')];
    ({ main } = require('../../.github/scripts/dispatch-pr-handler-relay'));
    await main({
      WORKFLOW_FILE: 'secondary-review-request.yml',
      PR_NUMBER: '7',
      EVENT_HEAD_SHA: 'c'.repeat(40),
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 't',
    });
  } finally {
    global.fetch = originalFetch;
    cp.execFileSync = originalExec;
    delete require.cache[require.resolve('../../.github/scripts/dispatch-pr-handler-relay.js')];
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0][1][1], 'view');
});

test('secondary-review-request relay skips before fetching the PR when rolled back to off', async (t) => {
  const fetch = t.mock.method(global, 'fetch', () => {
    throw new Error('secondary review is off');
  });
  const { main } = require('../../.github/scripts/dispatch-pr-handler-relay');
  await main({
    WORKFLOW_FILE: 'secondary-review-request.yml',
    PR_NUMBER: '7',
    GITHUB_REPOSITORY: 'o/r',
    SECONDARY_REVIEW_MODE: 'off',
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test('auto-babysit relay logs a notice and does not dispatch when the live scope check fails', async () => {
  const calls = [];
  const logs = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const { pathname } = new URL(url);
    const method = init.method || 'GET';
    if (method === 'GET' && pathname === '/repos/o/r/pulls/9') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          number: 9,
          state: 'open',
          merged_at: null,
          draft: false,
          labels: [],
          head: { sha: 'd'.repeat(40), repo: { full_name: 'o/r' } },
          base: { ref: 'main', repo: { full_name: 'o/r' } },
        }),
        text: async () => '',
      };
    }
    throw new Error(`unexpected fetch ${method} ${pathname}`);
  };

  const originalExec = cp.execFileSync;
  cp.execFileSync = (...args) => {
    calls.push(args);
    return Buffer.from('');
  };
  const originalLog = console.log;
  console.log = (...args) => {
    logs.push(args.join(' '));
  };

  let main;
  try {
    delete require.cache[require.resolve('../../.github/scripts/dispatch-pr-handler-relay.js')];
    ({ main } = require('../../.github/scripts/dispatch-pr-handler-relay'));
    await main({
      WORKFLOW_FILE: 'auto-babysit.yml',
      PR_NUMBER: '9',
      EVENT_HEAD_SHA: 'd'.repeat(40),
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 't',
    });
  } finally {
    global.fetch = originalFetch;
    cp.execFileSync = originalExec;
    console.log = originalLog;
    delete require.cache[require.resolve('../../.github/scripts/dispatch-pr-handler-relay.js')];
  }

  assert.equal(calls.length, 0, 'no workflow dispatch when the live scope check fails');
  assert.ok(
    logs.some((line) => line.includes('::notice title=Relay dispatch skipped::auto-babysit.yml for PR #9')),
    `expected a skip notice, got: ${JSON.stringify(logs)}`,
  );
});

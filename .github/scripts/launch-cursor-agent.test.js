#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const SCRIPT_DIR = __dirname;

function clearLaunchModule() {
  const target = path.join(SCRIPT_DIR, 'launch-cursor-agent.js');
  if (require.cache[target]) {
    delete require.cache[target];
  }
}

async function withAuditEnv(fn) {
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    return await fn();
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
}

function jsonResponse(payload, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(payload) };
}

test('launchAgent POST pins composer-2.5 with fast=false and returns ids when GET lacks originalModelName', async () => {
  clearLaunchModule();
  const { launchAgent } = require('./launch-cursor-agent');
  const calls = [];

  await withAuditEnv(async () => {
    const fetchFn = async (url, options = {}) => {
      const method = options.method || 'GET';
      calls.push({ url, method, body: options.body });
      if (method === 'POST' && url.endsWith('/v1/agents')) {
        return jsonResponse({
          agent: { id: 'bc-launch-ok' },
          run: { id: 'run-launch-ok' },
        });
      }
      if (method === 'GET' && url.includes('/runs/')) {
        return jsonResponse({ status: 'RUNNING' });
      }
      if (method === 'GET' && url.endsWith('/v1/agents/bc-launch-ok')) {
        return jsonResponse({ id: 'bc-launch-ok', status: 'RUNNING' });
      }
      throw new Error(`unexpected fetch ${method} ${url}`);
    };

    const launched = await launchAgent({
      apiKey: 'test-api-key',
      repoUrl: 'https://github.com/AgathaTrack/AgathaTrack',
      promptText: 'pipeline contract probe',
      envVars: {},
      fetchFn,
    });

    assert.deepEqual(launched, {
      agent: { id: 'bc-launch-ok' },
      run: { id: 'run-launch-ok' },
    });

    const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/v1/agents'));
    assert.ok(post?.body, 'expected POST /v1/agents body');
    const body = JSON.parse(post.body);
    assert.equal(body.model.id, 'composer-2.5');
    assert.deepEqual(body.model.params, [{ id: 'fast', value: 'false' }]);
  });
});

test('launchAgent rejects late composer-2.5-fast metadata: cancel and delete, no success return', async () => {
  clearLaunchModule();
  const { launchAgent } = require('./launch-cursor-agent');
  let agentGets = 0;
  const sideEffects = [];

  await withAuditEnv(async () => {
    const fetchFn = async (url, options = {}) => {
      const method = options.method || 'GET';
      if (method === 'POST' && url.endsWith('/v1/agents')) {
        return jsonResponse({ agent: { id: 'bc-fast' }, run: { id: 'run-fast' } });
      }
      if (method === 'POST' && url.includes('/cancel')) {
        sideEffects.push('cancel');
        return jsonResponse({});
      }
      if (method === 'DELETE') {
        sideEffects.push('delete');
        return jsonResponse({});
      }
      if (method === 'GET' && url.includes('/runs/')) {
        return jsonResponse({ status: 'RUNNING' });
      }
      if (method === 'GET' && url.endsWith('/v1/agents/bc-fast')) {
        agentGets += 1;
        if (agentGets < 2) {
          return jsonResponse({ id: 'bc-fast', status: 'CREATING' });
        }
        return jsonResponse({ id: 'bc-fast', originalModelName: 'composer-2.5-fast' });
      }
      throw new Error(`unexpected fetch ${method} ${url}`);
    };

    await assert.rejects(
      () =>
        launchAgent({
          apiKey: 'test-api-key',
          repoUrl: 'https://github.com/AgathaTrack/AgathaTrack',
          promptText: 'must abort',
          envVars: {},
          fetchFn,
        }),
      /composer-2\.5-fast/,
    );

    assert.ok(sideEffects.includes('cancel'), 'expected cancel after fast metadata');
    assert.ok(sideEffects.includes('delete'), 'expected delete after fast metadata');
    assert.equal(agentGets, 2);
  });
});
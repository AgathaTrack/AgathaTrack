'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const {
  scanRepoForForbiddenFastModelId,
  modelHintsIndicateFastSku,
  authoritativeLaunchModelMetadataPresent,
  assertLaunchModelAllowed,
  assertCursorLaunchServedNotFast,
  launchAuditRetryConfig,
} = require('./lib/cursor_fast_model_ban_lib');

test('authoritativeLaunchModelMetadataPresent requires originalModelName only', () => {
  assert.equal(authoritativeLaunchModelMetadataPresent({ model: 'composer-2.5' }), false);
  assert.equal(authoritativeLaunchModelMetadataPresent({ 'agent.model': 'composer-2.5' }), false);
  assert.equal(authoritativeLaunchModelMetadataPresent({ 'run.modelName': 'Composer 2.5' }), false);
  assert.equal(authoritativeLaunchModelMetadataPresent({ originalModelName: 'composer-2.5' }), true);
});

test('abortLaunchedCursorAgent cancels run and deletes agent', async () => {
  const calls = [];
  const fetchFn = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    return { ok: true, text: async () => '{}' };
  };
  const { abortLaunchedCursorAgent } = require('./lib/cursor_fast_model_ban_lib');
  const result = await abortLaunchedCursorAgent({
    apiKey: 'k',
    agentId: 'bc-x',
    runId: 'run-y',
    fetchFn,
    reason: 'test',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(
    calls.map((c) => c.method + ' ' + c.url.replace('https://api.cursor.com', '')),
    ['POST /v1/agents/bc-x/runs/run-y/cancel', 'DELETE /v1/agents/bc-x'],
  );
});

test('abortLaunchedCursorAgent continues to DELETE when cancel returns 409 run finished', async () => {
  const calls = [];
  const fetchFn = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    if (options.method === 'POST' && url.includes('/cancel')) {
      return {
        ok: false,
        status: 409,
        text: async () => '{"error":{"code":"run_not_cancellable","message":"Run is already finished"}}',
      };
    }
    return { ok: true, text: async () => '{}' };
  };
  const { abortLaunchedCursorAgent } = require('./lib/cursor_fast_model_ban_lib');
  const result = await abortLaunchedCursorAgent({
    apiKey: 'k',
    agentId: 'bc-x',
    runId: 'run-y',
    fetchFn,
    reason: 'test',
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'DELETE');
});

test('abortLaunchedCursorAgent reports failure when DELETE is not ok', async () => {
  const fetchFn = async (url, options = {}) => {
    if (options.method === 'DELETE') {
      return { ok: false, status: 500, text: async () => 'nope' };
    }
    return { ok: true, text: async () => '{}' };
  };
  const { abortLaunchedCursorAgent } = require('./lib/cursor_fast_model_ban_lib');
  const result = await abortLaunchedCursorAgent({
    apiKey: 'k',
    agentId: 'bc-x',
    runId: 'run-y',
    fetchFn,
    reason: 'test',
  });
  assert.equal(result.ok, false);
});

test('evaluateLaunchSkuFromAgentAndRunHints rejects conflicting originalModelName sources', () => {
  const { evaluateLaunchSkuFromAgentAndRunHints } = require('./lib/cursor_fast_model_ban_lib');
  const verdict = evaluateLaunchSkuFromAgentAndRunHints(
    { originalModelName: 'composer-2.5-fast' },
    { originalModelName: 'composer-2.5' },
  );
  assert.equal(verdict.state, 'fast');
});

test('launchAuditRetryConfig requires integer attempt count', () => {
  const prev = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '1.5';
  try {
    assert.equal(launchAuditRetryConfig().attempts, 20);
  } finally {
    if (prev === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prev;
  }
});

test('modelHintsIndicateFastSku detects fast id and display name', () => {
  assert.equal(modelHintsIndicateFastSku({ model: 'composer-2.5-fast' }), true);
  assert.equal(modelHintsIndicateFastSku({ 'run.modelName': 'Composer 2.5 fast' }), true);
  assert.equal(modelHintsIndicateFastSku({ model: 'composer-2.5' }), false);
});

test('assertLaunchModelAllowed refuses fast', () => {
  assert.throws(() => assertLaunchModelAllowed('composer-2.5-fast'), /refusing Cursor launch/);
  assert.equal(assertLaunchModelAllowed('composer-2.5'), 'composer-2.5');
});

test('assertCursorLaunchServedNotFast refuses fast in POST response', async () => {
  await assert.rejects(
    () =>
      assertCursorLaunchServedNotFast({
        apiKey: 'k',
        launched: { agent: { id: 'bc-x', model: { id: 'composer-2.5-fast' } }, run: { id: 'run-y' } },
        fetchFn: async () => ({ ok: true, text: async () => '{}' }),
        launcher: 'test',
      }),
    /fast Composer SKU/,
  );
});

test('assertCursorLaunchServedNotFast fails closed when POST omits run id', async () => {
  await assert.rejects(
    () =>
      assertCursorLaunchServedNotFast({
        apiKey: 'k',
        launched: { agent: { id: 'bc-x' } },
        fetchFn: async () => ({ ok: true, text: async () => '{}' }),
        launcher: 'test',
      }),
    /missing apiKey, agent id, or run id/,
  );
});

test('assertCursorLaunchServedNotFast skips the GET guard for a non-Composer model (cursor-b, #3072)', async () => {
  let fetches = 0;
  const fetchFn = async () => {
    fetches += 1;
    return { ok: true, text: async () => '{}' };
  };
  await assert.doesNotReject(() =>
    assertCursorLaunchServedNotFast({
      apiKey: 'k',
      launched: { agent: { id: 'bc-x' }, run: { id: 'run-y' } },
      fetchFn,
      launcher: 'test',
      modelSelection: { id: 'grok-4.7-medium' },
    }),
  );
  assert.equal(fetches, 0, 'no GET polling and no abort for a verified non-Composer launch');
});

test('assertCursorLaunchServedNotFast still refuses a non-Composer fast id and aborts the agent', async () => {
  const calls = [];
  const fetchFn = async (url, options = {}) => {
    calls.push(options.method || 'GET');
    return { ok: true, text: async () => '{}' };
  };
  await assert.rejects(
    () =>
      assertCursorLaunchServedNotFast({
        apiKey: 'k',
        launched: { agent: { id: 'bc-x' }, run: { id: 'run-y' } },
        fetchFn,
        launcher: 'test',
        modelSelection: { id: 'grok-4.7-fast' },
      }),
    /refusing Cursor launch with fast model id/,
  );
  assert.ok(calls.includes('DELETE'), 'agent is deleted after the refusal');
});

test('assertCursorLaunchServedNotFast still fails closed for an unpinned composer-2.5 launch', async () => {
  const prev = { a: process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS, d: process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS };
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  const fetchFn = async () => ({ ok: true, text: async () => JSON.stringify({ id: 'bc-x' }) });
  try {
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-x' }, run: { id: 'run-y' } },
          fetchFn,
          launcher: 'test',
          modelSelection: { id: 'composer-2.5' },
        }),
      /could not verify non-fast served model/,
    );
  } finally {
    if (prev.a === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prev.a;
    if (prev.d === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prev.d;
  }
});

test('scanRepoForForbiddenFastModelId flags unlisted files only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fast-ban-'));
  fs.mkdirSync(path.join(tmp, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, '.github', 'workflows', 'bad.yml'),
    'env:\n  CURSOR_AGENT_MODEL: composer-2.5-fast\n# comment mentions composer-2.5-fast in prose only\n',
    'utf8',
  );
  fs.mkdirSync(path.join(tmp, 'docs', 'agent-efficiency'), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, 'docs', 'agent-efficiency', 'note.md'),
    'Never use composer-2.5-fast here.\n',
    'utf8',
  );
  const result = scanRepoForForbiddenFastModelId(tmp);
  assert.equal(result.ok, false);
  assert.equal(result.violations.length, 1);
  assert.match(result.violations[0].file, /bad\.yml$/);
});
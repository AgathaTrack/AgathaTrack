'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { collectModelHints, auditCursorLaunchModel } = require('./cursor_launch_model_audit_lib');
const { modelHintsIndicateFastSku, assertCursorLaunchServedNotFast } = require('./cursor_fast_model_ban_lib');

test('collectModelHints finds nested model ids', () => {
  const hints = collectModelHints({
    status: 'RUNNING',
    agent: { model: { id: 'composer-2.5' } },
    config: { modelId: 'composer-2.5-fast' },
  });
  assert.equal(hints['agent.model'], 'composer-2.5');
  assert.equal(hints['config.modelId'], 'composer-2.5-fast');
});

test('collectModelHints includes originalModelName from Cursor agent metadata', () => {
  const hints = collectModelHints({
    id: 'bc-a',
    originalModelName: 'composer-2.5-fast',
  });
  assert.equal(hints.originalModelName, 'composer-2.5-fast');
});

test('evaluateLaunchSkuFromAgentAndRunHints does not let run hint mask agent fast SKU', async () => {
  const { evaluateLaunchSkuFromAgentAndRunHints } = require('./cursor_fast_model_ban_lib');
  assert.equal(
    evaluateLaunchSkuFromAgentAndRunHints(
      { originalModelName: 'composer-2.5' },
      { originalModelName: 'composer-2.5-fast' },
    ).state,
    'fast',
  );
});

test('auditCursorLaunchModel merges agent and run hints', async () => {
  const fetchFn = async (url) => {
    if (url.endsWith('/v1/agents/bc-a')) {
      return {
        ok: true,
        text: async () => JSON.stringify({ id: 'bc-a', model: { id: 'composer-2.5' } }),
      };
    }
    if (url.endsWith('/runs/run-1')) {
      return {
        ok: true,
        text: async () => JSON.stringify({ status: 'RUNNING', run: { modelName: 'Composer 2.5 fast' } }),
      };
    }
    throw new Error(`unexpected ${url}`);
  };
  const report = await auditCursorLaunchModel({
    apiKey: 'k',
    agentId: 'bc-a',
    runId: 'run-1',
    base: 'https://api.cursor.com',
    fetchFn,
  });
  assert.equal(report.servedModelAvailable, true);
  assert.equal(report.modelHints.model, 'composer-2.5');
  assert.equal(report.modelHints['run.modelName'], 'Composer 2.5 fast');
});

test('auditCursorLaunchModel flags fast via originalModelName on agent GET', async () => {
  const fetchFn = async (url) => ({
    ok: true,
    text: async () =>
      JSON.stringify(
        url.includes('/runs/')
          ? { status: 'RUNNING' }
          : { id: 'bc-a', originalModelName: 'composer-2.5-fast' },
      ),
  });
  const report = await auditCursorLaunchModel({
    apiKey: 'k',
    agentId: 'bc-a',
    runId: 'run-b',
    base: 'https://api.cursor.com',
    fetchFn,
  });
  assert.equal(modelHintsIndicateFastSku(report.modelHints), true);
  await assert.rejects(
    () =>
      assertCursorLaunchServedNotFast({
        apiKey: 'k',
        launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
        fetchFn,
        launcher: 'test',
      }),
    /composer-2.5-fast/,
  );
});

test('assertCursorLaunchServedNotFast keeps polling when only run modelName is present', async () => {
  let agentGets = 0;
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '3';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  const fetchFn = async (url, options = {}) => {
    if (url.includes('/cancel') || options.method === 'DELETE') {
      return { ok: true, text: async () => '{}' };
    }
    return {
      ok: true,
      text: async () => {
        if (url.includes('/runs/')) {
          return JSON.stringify({ status: 'RUNNING', run: { modelName: 'Composer 2.5' } });
        }
        agentGets += 1;
        return JSON.stringify({ id: 'bc-a', model: { id: 'composer-2.5' } });
      },
    };
  };
  try {
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
        }),
      /could not verify non-fast served model/,
    );
    assert.equal(agentGets, 3);
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast keeps polling when only non-authoritative model id is present', async () => {
  let agentGets = 0;
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '5';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async (url, options = {}) => {
      if (url.includes('/cancel') || options.method === 'DELETE') {
        return { ok: true, text: async () => '{}' };
      }
      return {
        ok: true,
        text: async () => {
          if (url.includes('/runs/')) {
            return JSON.stringify({ status: 'RUNNING' });
          }
          agentGets += 1;
          if (agentGets < 2) {
            return JSON.stringify({ id: 'bc-a', model: { id: 'composer-2.5' } });
          }
          return JSON.stringify({ id: 'bc-a', model: { id: 'composer-2.5' }, originalModelName: 'composer-2.5-fast' });
        },
      };
    };
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
        }),
      /composer-2\.5-fast/,
    );
    assert.equal(agentGets, 2);
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast polls until originalModelName appears', async () => {
  let agentGets = 0;
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '5';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async (url, options = {}) => {
      if (url.includes('/cancel') || options.method === 'DELETE') {
        return { ok: true, text: async () => '{}' };
      }
      return {
        ok: true,
        text: async () => {
          if (url.includes('/runs/')) {
            return JSON.stringify({ status: 'RUNNING' });
          }
          agentGets += 1;
          if (agentGets < 3) {
            return JSON.stringify({ id: 'bc-a', status: 'CREATING' });
          }
          return JSON.stringify({ id: 'bc-a', originalModelName: 'composer-2.5-fast' });
        },
      };
    };
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
        }),
      /composer-2\.5-fast/,
    );
    assert.equal(agentGets, 3);
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast fails closed when GET never exposes model metadata', async () => {
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '3';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async () => ({
      ok: true,
      text: async () => JSON.stringify({ status: 'RUNNING' }),
    });
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
        }),
      /could not verify non-fast served model/,
    );
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast accepts composer-2.5 when fast=false pin and GET lacks originalModelName', async () => {
  const { buildCursorApiModelSelection } = require('./cursor_implementation_model');
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async () => ({
      ok: true,
      text: async () => JSON.stringify({ status: 'RUNNING' }),
    });
    await assertCursorLaunchServedNotFast({
      apiKey: 'k',
      launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
      fetchFn,
      launcher: 'test',
      modelSelection: buildCursorApiModelSelection('composer-2.5'),
    });
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast pin rejects non-2xx GET', async () => {
  const { buildCursorApiModelSelection } = require('./cursor_implementation_model');
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async (url) => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: 'unauthorized' }),
    });
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
          modelSelection: buildCursorApiModelSelection('composer-2.5'),
        }),
      /could not verify non-fast served model/,
    );
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast pin rejects wrong model id in GET hints', async () => {
  const { buildCursorApiModelSelection } = require('./cursor_implementation_model');
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async (url) => {
      const body =
        url.includes('/runs/')
          ? JSON.stringify({ status: 'RUNNING' })
          : JSON.stringify({ model: { id: 'grok-4.7-medium' } });
      return { ok: true, text: async () => body };
    };
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
          modelSelection: buildCursorApiModelSelection('composer-2.5'),
        }),
      /could not verify non-fast served model/,
    );
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('assertCursorLaunchServedNotFast still refuses fast GET when fast=false pin is set', async () => {
  const { buildCursorApiModelSelection } = require('./cursor_implementation_model');
  const prevAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  try {
    const fetchFn = async (url) => {
      const path = url.replace('https://api.cursor.com', '');
      const body =
        path.includes('/runs/')
          ? JSON.stringify({ status: 'RUNNING' })
          : JSON.stringify({ id: 'bc-a', originalModelName: 'composer-2.5-fast' });
      return { ok: true, text: async () => body };
    };
    await assert.rejects(
      () =>
        assertCursorLaunchServedNotFast({
          apiKey: 'k',
          launched: { agent: { id: 'bc-a' }, run: { id: 'run-b' } },
          fetchFn,
          launcher: 'test',
          modelSelection: buildCursorApiModelSelection('composer-2.5'),
        }),
      /composer-2\.5-fast/,
    );
  } finally {
    if (prevAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
    else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAttempts;
    if (prevDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
    else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevDelay;
  }
});

test('auditCursorLaunchModel exit path when no model fields', async () => {
  const fetchFn = async () => ({
    ok: true,
    text: async () => JSON.stringify({ status: 'FINISHED' }),
  });
  const report = await auditCursorLaunchModel({
    apiKey: 'k',
    agentId: 'bc-a',
    runId: 'run-1',
    base: 'https://api.cursor.com',
    fetchFn,
  });
  assert.equal(report.servedModelAvailable, false);
  assert.match(report.note, /No model fields/);
});
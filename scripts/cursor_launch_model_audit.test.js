'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const auditPath = require.resolve('./cursor_launch_model_audit');
const libPath = require.resolve('./lib/cursor_launch_model_audit_lib');

test('--fail-on-fast exits 3 when audit reports fast SKU', async () => {
  const priorAudit = require.cache[libPath];
  const priorCli = require.cache[auditPath];
  delete require.cache[libPath];
  delete require.cache[auditPath];

  require.cache[libPath] = {
    id: libPath,
    filename: libPath,
    loaded: true,
    exports: {
      auditCursorLaunchModel: async () => ({
        servedModelAvailable: true,
        modelHints: { model: 'composer-2.5-fast' },
        requests: { agent: { ok: true }, run: { ok: true } },
      }),
    },
  };

  process.env.cursor_api_key = 'test-key';
  const priorArgv = process.argv;
  process.argv = ['node', auditPath, '--agent', 'bc-a', '--run', 'run-b', '--fail-on-fast'];

  let exitCode = 0;
  const priorExit = process.exit;
  process.exit = (code) => {
    exitCode = code;
    throw new Error(`exit:${code}`);
  };

  try {
    await require(auditPath).main();
  } catch (err) {
    if (!String(err.message).startsWith('exit:')) {
      throw err;
    }
  } finally {
    process.exit = priorExit;
    process.argv = priorArgv;
    delete require.cache[auditPath];
    delete require.cache[auditPath];
    delete require.cache[libPath];
    if (priorCli) require.cache[auditPath] = priorCli;
    if (priorAudit) require.cache[libPath] = priorAudit;
  }

  assert.equal(exitCode, 3);
});
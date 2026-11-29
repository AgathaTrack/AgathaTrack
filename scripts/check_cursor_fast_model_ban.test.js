'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const {
  scanRepoForForbiddenFastModelId,
  modelHintsIndicateFastSku,
  assertLaunchModelAllowed,
  assertCursorLaunchServedNotFast,
} = require('./lib/cursor_fast_model_ban_lib');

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
        launcher: 'test',
      }),
    /fast Composer SKU/,
  );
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
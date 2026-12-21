'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveEffectiveMode, COMMITTED_MODE } = require('./lib/secondary_review_config');

test('rejects inherited Object property names as SECONDARY_REVIEW_MODE', () => {
  for (const bad of ['constructor', 'toString', '__proto__']) {
    assert.throws(() => resolveEffectiveMode({ SECONDARY_REVIEW_MODE: bad }), /invalid/i);
  }
});

test('accepts only off, main-only, all', () => {
  assert.equal(COMMITTED_MODE, 'main-only');
  assert.equal(resolveEffectiveMode({}), 'main-only');
  assert.equal(resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'off' }), 'off');
  assert.throws(() => resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'bogus' }), /invalid/i);
});
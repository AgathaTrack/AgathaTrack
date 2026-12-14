#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  dodComplete,
  untickedDeliveryDoDRows,
  isDeferredPostMergeDoDLine,
  isDeferredSoakDoDLine,
} = require('./lib/delivery_dod');

test('dodComplete: unticked row blocks', () => {
  const body = '## Definition of Done\n\n- [ ] Ship tests\n';
  assert.equal(dodComplete(body), false);
  assert.deepEqual(untickedDeliveryDoDRows(body), ['- [ ] Ship tests']);
});

test('dodComplete: post-merge and soak-defer exemptions', () => {
  const body = [
    '## Definition of Done',
    '',
    '- [ ] <!-- dod:post-merge --> Pre-UAT green',
    '- [ ] <!-- soak-dod:defer --> Live soak',
    '- [x] Real delivery row',
  ].join('\n');
  assert.equal(dodComplete(body), true);
  assert.equal(isDeferredPostMergeDoDLine('- [ ] <!-- dod:post-merge --> x'), true);
  assert.equal(isDeferredSoakDoDLine('- [ ] <!-- soak-dod:defer --> x'), true);
});
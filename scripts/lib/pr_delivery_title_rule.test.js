'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluatePrDeliveryTitle,
  formatFailureMessage,
} = require('./pr_delivery_title_rule');

describe('evaluatePrDeliveryTitle', () => {
  test('#3162 regression: body Refs only fails without title issue', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'main',
      title: 'Pipeline: resume run binding',
      body: 'Refs #3162',
      prNumber: 3164,
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'delivery_title_missing');
    assert.match(r.fix, /\(#3162\)/);
  });

  test('title (#n) satisfies single Refs', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'main',
      title: 'Pipeline: resume run binding (#3162)',
      body: 'Refs #3162',
      prNumber: 3164,
    });
    assert.equal(r.ok, true);
    assert.equal(r.delivered, 3162);
  });

  test('Delivery: partial allows missing title issue', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'main',
      title: 'Chore: docs only',
      body: 'Refs #3162\nDelivery: partial',
      prNumber: 99,
    });
    assert.equal(r.ok, true);
    assert.equal(r.partial, true);
  });

  test('multiple refs: title names delivered issue', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'main',
      title: 'Roll out compact Care-first (#2981)',
      body: 'Refs #2981\nRefs #3083',
      prNumber: 3084,
    });
    assert.equal(r.ok, true);
    assert.equal(r.delivered, 2981);
  });

  test('integration base exempt', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'cursor/foo-integration-ab12',
      title: 'P1 phase',
      body: 'Refs #3207',
      prNumber: 1,
    });
    assert.equal(r.ok, true);
    assert.equal(r.skipped, 'exempt_base');
  });

  test('dependabot exempt', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'main',
      title: 'Bump lodash',
      body: 'Refs #1',
      prNumber: 2,
      authorLogin: 'dependabot[bot]',
    });
    assert.equal(r.ok, true);
    assert.equal(r.skipped, 'dependabot');
  });

  test('failure message is actionable', () => {
    const r = evaluatePrDeliveryTitle({
      baseRefName: 'main',
      title: 'Fix',
      body: 'Refs #5',
      prNumber: 6,
    });
    const msg = formatFailureMessage(r);
    assert.match(msg, /PR delivery title rule/);
    assert.match(msg, /\(#5\)/);
  });
});
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { decide } = require('./issue_pipeline_v2_decide');

const loaded = loadConfig();
const SHA = 'a'.repeat(40);
const NOW = Date.parse('2026-11-16T12:00:00Z');
const AGENT = 'pawpet-bot';

test('scope label set, issue without go: In Main finishes to In UAT instead of a dry-run intent request', () => {
  const prior = process.env.ISSUE_PIPELINE_V2_LABEL;
  process.env.ISSUE_PIPELINE_V2_LABEL = 'go';
  try {
    const off = { ...loaded, aat: { ...loaded.aat, enabled: false } };
    const action = decide({
      mode: 'dry-run', now: NOW, onBoard: true, labels: [], stage: 'In Main', blocked: '',
      delivery: { lastMergeSha: SHA }, intentReview: { requested: false }, prAuthors: [AGENT],
      uatContainsLatestMerge: true,
    }, off);
    assert.notEqual(action.type, 'request-intent-review');
    assert.equal(action.row, 'main.uat');
  } finally {
    if (prior === undefined) delete process.env.ISSUE_PIPELINE_V2_LABEL;
    else process.env.ISSUE_PIPELINE_V2_LABEL = prior;
  }
});

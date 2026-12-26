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
      mode: 'dry-run', now: NOW, onBoard: true, aatFieldsPresent: true, labels: [], stage: 'In Main', blocked: '',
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

const { deriveAatState } = require('./issue_pipeline_v2_acceptance');

const ENGINE = 'pawpet-engine';
const comment = (login, body, minutesAgo) => {
  const created_at = new Date(NOW - minutesAgo * 60 * 1000).toISOString();
  return { id: minutesAgo + body.length, user: { login }, created_at, updated_at: created_at, body };
};

test('scope label set, issue without go: acceptance that needs a launch holds In Main instead of finishing', () => {
  const prior = process.env.ISSUE_PIPELINE_V2_LABEL;
  process.env.ISSUE_PIPELINE_V2_LABEL = 'go';
  try {
    const action = decide({
      mode: 'dry-run', now: NOW, onBoard: true, aatFieldsPresent: true, labels: [], stage: 'In Main', blocked: '',
      delivery: { lastMergeSha: SHA }, intentReview: { requested: false }, prAuthors: [AGENT],
      uatContainsLatestMerge: true, aat: deriveAatState({ comments: [], engineLogins: [ENGINE], agentLogins: [AGENT] }),
    }, { ...loaded, aat: { enabled: true, timeoutMin: 120, maxInconclusive: 2 }, launchRunners: ['cursor', 'claude'] });
    assert.notEqual(action.type, 'set-stage');
    assert.equal(action.type, 'none');
    assert.equal(action.reason, 'main.acceptance-waits-go');
  } finally {
    if (prior === undefined) delete process.env.ISSUE_PIPELINE_V2_LABEL;
    else process.env.ISSUE_PIPELINE_V2_LABEL = prior;
  }
});

test('scope label set, issue without go: a failed acceptance verdict still moves In Main back to In progress', () => {
  const prior = process.env.ISSUE_PIPELINE_V2_LABEL;
  process.env.ISSUE_PIPELINE_V2_LABEL = 'go';
  try {
    const comments = [
      comment(ENGINE, `<!-- v2:aat-launch merge=${SHA} run=r1 -->`, 2),
      comment(AGENT, `<!-- v2:aat verdict=fail reason=implementation merge=${SHA} -->`, 1),
    ];
    const action = decide({
      mode: 'dry-run', now: NOW, onBoard: true, aatFieldsPresent: true, labels: [], stage: 'In Main', blocked: '',
      delivery: { lastMergeSha: SHA }, intentReview: { requested: false }, prAuthors: [AGENT],
      uatContainsLatestMerge: true, aat: deriveAatState({ comments, engineLogins: [ENGINE], agentLogins: [AGENT] }),
    }, { ...loaded, aat: { enabled: true, timeoutMin: 120, maxInconclusive: 2 }, launchRunners: ['cursor', 'claude'] });
    assert.equal(action.type, 'set-stage');
    assert.equal(action.to, 'In progress');
  } finally {
    if (prior === undefined) delete process.env.ISSUE_PIPELINE_V2_LABEL;
    else process.env.ISSUE_PIPELINE_V2_LABEL = prior;
  }
});

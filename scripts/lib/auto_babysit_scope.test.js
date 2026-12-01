'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseLinkedIssueNumbers,
  inAutoBabysitR1Scope,
  buildDryRunVisibilityBody,
} = require('./auto_babysit_scope');

test('parseLinkedIssueNumbers reads Refs and synonyms', () => {
  assert.deepEqual(parseLinkedIssueNumbers('Refs #12 and fixes #34'), [12, 34]);
  assert.deepEqual(parseLinkedIssueNumbers('no link'), []);
});

test('inAutoBabysitR1Scope matches pipeline logins and prAuthors', () => {
  assert.equal(inAutoBabysitR1Scope({ author: 'pawpet-bot' }), true);
  assert.equal(inAutoBabysitR1Scope({ author: 'human', prAuthors: ['human'] }), true);
  assert.equal(inAutoBabysitR1Scope({ author: 'human' }), false);
});

test('buildDryRunVisibilityBody includes marker', () => {
  const body = buildDryRunVisibilityBody({
    prNumber: 9,
    inScope: true,
    liveEnabled: false,
    reasons: ['off'],
    summaryLines: ['line1'],
  });
  assert.match(body, /auto-babysit:dry-run/);
  assert.match(body, /PR #9/);
});

test('buildDryRunVisibilityBody caps huge dry-run output', () => {
  const body = buildDryRunVisibilityBody({
    prNumber: 9,
    inScope: true,
    liveEnabled: true,
    reasons: [],
    summaryLines: Array.from({ length: 50 }, (_, i) => 'x'.repeat(5000) + i),
  });
  assert.ok(body.length <= 62_000);
  assert.match(body, /auto-babysit:dry-run/);
  assert.match(body, /progress\.babysit-\*/);
});

test('buildDryRunVisibilityBody total cap preserves footer and truncation notice', () => {
  const reasons = Array.from({ length: 130 }, (_, i) => `Issue ref #${1000 + i}: ${'z'.repeat(4000)}`);
  const body = buildDryRunVisibilityBody({
    prNumber: 9,
    inScope: true,
    liveEnabled: true,
    reasons,
    summaryLines: ['tail'],
  });
  assert.ok(body.length <= 62_000);
  assert.match(body, /Dry-run log truncated/);
  assert.match(body, /progress\.babysit-\*/);
  assert.match(body, /more reason line\(s\) omitted/);
});
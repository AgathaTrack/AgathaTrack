'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveCoordinationIssue } = require('./uat_coordination_issue');

test('resolveCoordinationIssue returns null when unset', () => {
  const prev = process.env.UAT_COORDINATION_ISSUE;
  delete process.env.UAT_COORDINATION_ISSUE;
  try {
    assert.equal(resolveCoordinationIssue(undefined), null);
    assert.equal(resolveCoordinationIssue(''), null);
    assert.equal(resolveCoordinationIssue('0'), null);
  } finally {
    if (prev === undefined) {
      delete process.env.UAT_COORDINATION_ISSUE;
    } else {
      process.env.UAT_COORDINATION_ISSUE = prev;
    }
  }
});

test('resolveCoordinationIssue parses override and env', () => {
  assert.equal(resolveCoordinationIssue('313'), 313);
  const prev = process.env.UAT_COORDINATION_ISSUE;
  process.env.UAT_COORDINATION_ISSUE = '42';
  try {
    assert.equal(resolveCoordinationIssue(undefined), 42);
    assert.equal(resolveCoordinationIssue('99'), 99);
  } finally {
    if (prev === undefined) {
      delete process.env.UAT_COORDINATION_ISSUE;
    } else {
      process.env.UAT_COORDINATION_ISSUE = prev;
    }
  }
});
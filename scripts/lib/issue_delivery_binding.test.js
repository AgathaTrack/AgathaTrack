'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { parseLinkedIssues, subjectDeliveryNumber } = require('./issue_delivery_binding');

test('parseLinkedIssues includes refs', () => {
  assert.deepEqual(parseLinkedIssues('Refs #1\nRefs #2'), [1, 2]);
});

test('subjectDeliveryNumber excludes PR number and requires single (#n)', () => {
  assert.equal(subjectDeliveryNumber('Ship (#42)', 99), 42);
  assert.equal(subjectDeliveryNumber('Ship (#42) (#43)', 99), null);
});
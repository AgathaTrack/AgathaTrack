'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { parseIssueFieldsByName } = require('./issue_pipeline_v2_fields');

describe('parseIssueFieldsByName (bot read path)', () => {
  test('reads Stage from issue_field_name; missing Stage throws', () => {
    const parsed = parseIssueFieldsByName({
      issue_field_values: [
        { issue_field_name: 'Stage', single_select_option: { name: 'Ready' } },
        { issue_field_name: 'Blocked', single_select_option: { name: 'question' } },
        { issue_field_name: 'Attempts', value: 1 },
      ],
    });
    assert.deepEqual(parsed, { stage: 'Ready', blocked: 'question', attempts: 1 });
    assert.throws(
      () =>
        parseIssueFieldsByName({
          issue_field_values: [{ issue_field_name: 'Blocked', single_select_option: { name: 'paused' } }],
        }),
      /Stage" missing/,
    );
  });
});
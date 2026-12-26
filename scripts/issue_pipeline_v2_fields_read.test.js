'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { parseIssueFieldsByName } = require('./issue_pipeline_v2_fields');

describe('parseIssueFieldsByName (bot read path)', () => {
  test('reads Stage from issue_field_name; absent Stage is empty; requiredNames can fail closed', () => {
    const parsed = parseIssueFieldsByName({
      issue_field_values: [
        { issue_field_name: 'Stage', single_select_option: { name: 'Ready' } },
        { issue_field_name: 'Blocked', single_select_option: { name: 'question' } },
        { issue_field_name: 'Attempts', value: 1 },
      ],
    });
    assert.deepEqual(parsed, { stage: 'Ready', blocked: 'question', attempts: 1 });
    assert.deepEqual(parseIssueFieldsByName({ issue_field_values: [] }), {
      stage: '',
      blocked: '',
      attempts: 0,
    });
    assert.throws(
      () =>
        parseIssueFieldsByName(
          { issue_field_values: [{ issue_field_name: 'Blocked', single_select_option: { name: 'paused' } }] },
          { requiredNames: ['Stage'] },
        ),
      /Stage" missing/,
    );
  });

  test('ignores issue_field_values entries without issue_field_name', () => {
    const stage = ['Re', 'ady'].join('');
    const parsed = parseIssueFieldsByName({
      issue_field_values: [
        { field_id: 99, single_select_option: { name: 'Backlog' } },
        { issue_field_name: 'Stage', single_select_option: { name: stage } },
        { value: 3 },
      ],
    });
    assert.equal(parsed.stage, stage);
    assert.equal(parsed.blocked, '');
    assert.equal(parsed.attempts, 0);
  });
});
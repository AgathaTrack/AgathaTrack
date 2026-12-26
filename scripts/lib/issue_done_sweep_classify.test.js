'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { classifyOpenIssue } = require('./issue_done_sweep_classify');

describe('classifyOpenIssue', () => {
  test('#3162 pattern: body refs, no title link, open checklist → needs_review', () => {
    const bucket = classifyOpenIssue({
      issue: { number: 3162, body: '- [ ] P1 done\nRefs #3162', labels: [] },
      stage: 'In progress',
      linkedPrs: [
        { number: 3164, title: 'Resume binding', merged_at: '2026-12-21', merge_commit_sha: 'abc' },
      ],
      prodContainsMerge: true,
      openLinkedPrs: 0,
    });
    assert.equal(bucket, 'needs_review');
  });

  test('ready when title-linked merge in prod and DoD complete', () => {
    const bucket = classifyOpenIssue({
      issue: { number: 1, body: '- [x] done', labels: [] },
      stage: 'In progress',
      linkedPrs: [
        { number: 2, title: 'Ship feature (#1)', merged_at: 'x', merge_commit_sha: 'sha' },
      ],
      prodContainsMerge: true,
      openLinkedPrs: 0,
    });
    assert.equal(bucket, 'ready_to_close');
  });

  test('linked PR with Delivery: partial never auto-closes, even when otherwise ready', () => {
    const bucket = classifyOpenIssue({
      issue: { number: 1, body: '- [x] done', labels: [] },
      stage: 'In progress',
      linkedPrs: [
        { number: 2, title: 'Ship feature (#1)', body: 'Delivery: partial', merged_at: 'x', merge_commit_sha: 'sha' },
      ],
      prodContainsMerge: true,
      openLinkedPrs: 0,
    });
    assert.equal(bucket, 'needs_review');
  });

  test('an earlier partial PR does not veto a later full title-linked delivery', () => {
    const bucket = classifyOpenIssue({
      issue: { number: 1, body: '- [x] done', labels: [] },
      stage: 'In progress',
      linkedPrs: [
        { number: 2, title: 'Part one', body: 'Delivery: partial\nRefs #1', merged_at: 'x', merge_commit_sha: 'a' },
        { number: 3, title: 'Ship feature (#1)', body: 'Refs #1', merged_at: 'y', merge_commit_sha: 'sha' },
      ],
      prodContainsMerge: true,
      openLinkedPrs: 0,
    });
    assert.equal(bucket, 'ready_to_close');
  });

  test('an unchecked item with a * bullet or indentation blocks ready_to_close', () => {
    for (const body of ['* [ ] unfinished criterion', '  - [ ] indented unfinished']) {
      const bucket = classifyOpenIssue({
        issue: { number: 1, body: `- [x] done\n${body}`, labels: [] },
        stage: 'In progress',
        linkedPrs: [{ number: 2, title: 'Ship feature (#1)', body: 'Refs #1', merged_at: 'x', merge_commit_sha: 'sha' }],
        prodContainsMerge: true,
        openLinkedPrs: 0,
      });
      assert.equal(bucket, 'needs_review', body);
    }
  });
});

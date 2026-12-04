'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { inheritParentShipIssueOnFollowupTodo } = require('./issue_pipeline_v2_intent');

test('inheritParentShipIssueOnFollowupTodo copies ship-issue at depth 1 only', async () => {
  let added = false;
  const parent = async () => ({ labels: [{ name: 'ship-issue' }] });
  const add = async () => { added = true; };
  assert.equal(
    await inheritParentShipIssueOnFollowupTodo({ followUp: { depth: 2, parent: 1 }, childLabels: [], getParent: parent, addLabel: add }),
    false,
  );
  assert.equal(
    await inheritParentShipIssueOnFollowupTodo({ followUp: { depth: 1, parent: 1 }, childLabels: [], getParent: parent, addLabel: add }),
    true,
  );
  assert.ok(added);
});
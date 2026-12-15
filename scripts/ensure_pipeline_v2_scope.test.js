'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  planEnsurePipelineV2Scope,
  resolveConfiguredScopeLabel,
} = require('./lib/ensure_pipeline_v2_scope');

test('plan: whole-board cutover skips when no scope label is configured', () => {
  assert.deepEqual(planEnsurePipelineV2Scope({ labels: [], env: { ISSUE_PIPELINE_V2: 'on' } }), {
    action: 'skip',
    reason: 'no_scope_label_configured',
  });
});

test('plan: noop when the issue already carries the scope label', () => {
  const env = { ISSUE_PIPELINE_V2: 'on', ISSUE_PIPELINE_V2_LABEL: 'pipeline-beta' };
  assert.deepEqual(planEnsurePipelineV2Scope({ labels: ['pipeline-beta', 'task'], env }), {
    action: 'noop',
    scopeLabel: 'pipeline-beta',
    reason: 'already_labeled',
  });
});

test('plan: add when scoped on and label missing', () => {
  const env = { ISSUE_PIPELINE_V2: 'on', ISSUE_PIPELINE_V2_LABEL: 'soak4' };
  assert.deepEqual(planEnsurePipelineV2Scope({ labels: ['busy'], env }), {
    action: 'add',
    scopeLabel: 'soak4',
  });
});

test('resolveConfiguredScopeLabel prefers env over fetch when not repoAuthoritative', async () => {
  let fetched = false;
  const value = await resolveConfiguredScopeLabel({
    env: { ISSUE_PIPELINE_V2_LABEL: ' pipeline-beta ' },
    fetchVariable: async () => {
      fetched = true;
      return 'soak4';
    },
  });
  assert.equal(value, 'pipeline-beta');
  assert.equal(fetched, false);
});

test('resolveConfiguredScopeLabel uses repo when repoAuthoritative', async () => {
  const value = await resolveConfiguredScopeLabel({
    env: { ISSUE_PIPELINE_V2_LABEL: 'pipeline-beta' },
    repoAuthoritative: true,
    fetchVariable: async () => 'soak4',
  });
  assert.equal(value, 'soak4');
});

test('resolveConfiguredScopeLabel reads the repo variable when env is empty', async () => {
  const value = await resolveConfiguredScopeLabel({
    env: {},
    fetchVariable: async (name) => {
      assert.equal(name, 'ISSUE_PIPELINE_V2_LABEL');
      return 'soak4';
    },
  });
  assert.equal(value, 'soak4');
});
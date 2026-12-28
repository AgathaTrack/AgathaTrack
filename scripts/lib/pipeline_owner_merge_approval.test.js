'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hasOwnerMergeApproval } = require('./pipeline_owner_merge_approval');
const { evaluateDeliveryEligibility, EXIT } = require('./pipeline_delivery_eligibility');
const { mapGuardExitToMergeBlock } = require('./babysit_pipeline_delivery_guard_lib');
const { buildLaunchPending } = require('../issue_pipeline_v2_launch');

const OWNER = 'KanopeeKa';
const PR = 3300;
const AT = '2026-12-28T10:00:00Z';
const approval = (over = {}) => ({
  user: { login: OWNER },
  body: `Approve merge of #${PR}`,
  created_at: AT,
  updated_at: AT,
  performed_via_github_app: null,
  ...over,
});
const approved = (comment, over = {}) =>
  hasOwnerMergeApproval({ pullComments: [comment], owner: OWNER, pullNumber: PR, ...over });

/** The usual hand-started session: babysit role, no engine launch, live pipeline. */
const evaluate = (over = {}) =>
  evaluateDeliveryEligibility({
    operation: 'merge',
    role: 'babysit-worker',
    stage: 'In progress',
    labels: [],
    comments: [],
    engineLogins: ['pawpet-engine'],
    pipelineAgentId: null,
    issueNumber: 3200,
    pull: { number: PR, title: 'Fix (#3200)', body: 'Refs #3200', base: { ref: 'main' } },
    pullComments: [approval()],
    approvalOwner: OWNER,
    authoritativeMode: 'on',
    authoritativeModeReadable: true,
    scopeLabel: '',
    scopeReadable: true,
    env: {},
    ...over,
  });
const UNREADABLE = { authoritativeMode: null, authoritativeModeReadable: false, scopeReadable: false };

test('only an untouched owner comment naming this PR is an approval', () => {
  assert.equal(approved(approval()), true);
  assert.equal(approved(approval({ body: `  approve merge of #${PR}\n` })), true);
  assert.equal(approved(approval({ body: `Approve merge of #${PR}.` })), false, 'extra punctuation');
  assert.equal(approved(approval({ user: { login: 'pawpet-claude' } })), false, 'agent login');
  assert.equal(approved(approval({ performed_via_github_app: { slug: 'claude' } })), false, 'app for the owner');
  assert.equal(approved(approval({ updated_at: '2026-12-28T11:00:00Z' })), false, 'edited');
  assert.equal(approved(approval({ body: 'Approve merge of #3301' })), false, 'another PR');
  assert.equal(approved(approval({ body: `Do not approve merge of #${PR}` })), false, 'negated');
  assert.equal(approved(approval({ body: `> Approve merge of #${PR}\n\nNot yet` })), false, 'quoted');
  assert.equal(approved(approval(), { owner: '' }), false, 'owner unset');
  assert.equal(approved(approval(), { pullNumber: undefined }), false, 'PR unknown');
});

test('owner approval allows the merge with the pipeline on or its mode unreadable', () => {
  assert.equal(evaluate().allowed, true);
  assert.equal(evaluate(UNREADABLE).allowed, true);
});

test('without approval both cases stay refused, each with its own reason', () => {
  assert.equal(evaluate({ pullComments: [] }).reason, 'no-worker-authority');
  assert.equal(evaluate({ ...UNREADABLE, pullComments: [] }).reason, 'config-unreadable');
  assert.equal(evaluate({ ...UNREADABLE, pullComments: [], issueReadable: false }).reason, 'issue-unreadable');
});

test('approval never overrides holds, Stage, a pending launch or an unreadable issue', () => {
  for (const mode of [{}, UNREADABLE]) {
    assert.equal(evaluate({ ...mode, blocked: 'paused' }).reason, 'blocked-paused');
    assert.equal(evaluate({ ...mode, labels: ['manual-only'] }).reason, 'manual-only');
    assert.equal(evaluate({ ...mode, stage: 'In analysis' }).reason, 'stage-ineligible');
    assert.equal(evaluate({ ...mode, stage: 'In Main' }).reason, 'in-main-without-remediation');
    assert.equal(evaluate({ ...mode, role: 'ship-orchestrator' }).reason, 'orchestrator-forbidden');
    assert.equal(evaluate({ ...mode, issueReadable: false }).allowed, false);
    for (const purpose of ['delivery', 'babysit', 'closeout']) {
      for (const labels of [[], ['light-plan']]) {
        const body = buildLaunchPending({ agent: 'cursor-a', purpose });
        const comments = [{ id: 1, user: { login: 'pawpet-engine' }, created_at: AT, updated_at: AT, body }];
        const pending = evaluate({ ...mode, labels, comments });
        assert.equal(pending.exitCode, EXIT.launch_pending, `${purpose} ${labels}`);
      }
    }
  }
});

test('approval covers an issue with no Stage, not one whose Stage is set to Backlog or could not be read', () => {
  assert.equal(evaluate({ stage: '', stageUnset: true }).allowed, true);
  assert.equal(evaluate({ ...UNREADABLE, stage: '', stageUnset: true }).allowed, true);
  assert.equal(evaluate({ stage: '', stageUnset: true, blocked: 'paused' }).allowed, false);
  assert.equal(evaluate({ stage: 'Backlog', stageUnset: false }).reason, 'stage-ineligible');
  assert.equal(evaluate({ stage: '', stageUnset: false }).reason, 'stage-ineligible');
  assert.equal(evaluate({ stage: '', stageUnset: true, pullComments: [] }).allowed, false);
});

test('approval covers merge only', () => {
  for (const operation of ['implement', 'maintain-pr']) {
    assert.equal(evaluate({ operation }).allowed, false, operation);
    assert.equal(evaluate({ ...UNREADABLE, operation }).allowed, false, operation);
  }
});

test('the merge block reports the guard reason', () => {
  const out = 'refused: config-unreadable (delivery.guard.config-unreadable) issue=#1 stage=Backlog op=merge\n';
  assert.equal(mapGuardExitToMergeBlock(2, out).detail, 'config-unreadable');
  assert.equal(mapGuardExitToMergeBlock(2).detail, undefined);
});

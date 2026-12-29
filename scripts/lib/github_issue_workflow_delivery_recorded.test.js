'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { decide } = require('../issue_pipeline_v2_decide');
const { evaluateDeliveryEligibility } = require('./pipeline_delivery_eligibility');
const { applyAction } = require('../issue_pipeline_v2_apply');
const { buildCommentFacts } = require('../issue_pipeline_v2');
const { finishWork } = require('./github_issue_workflow_closeout');
const { newestTrustedDeliveredPr, DELIVERY_RECORDED_LABEL } = require('./github_issue_workflow_delivery_recorded');

const config = loadConfig();
const engine = config.engine.logins[0];
const comment = (login, body) => ({ user: { login }, body });

test('only an engine, agent or owner delivery record counts', () => {
  const marker = '<!-- v2:delivered pr=12 -->';
  assert.equal(newestTrustedDeliveredPr([comment(engine, marker)], config), 12);
  assert.equal(newestTrustedDeliveredPr([comment(config.limits.ownerAssignee, marker)], config), 12);
  assert.equal(newestTrustedDeliveredPr([comment('stranger', marker)], config), null);
  assert.equal(newestTrustedDeliveredPr([comment(engine, 'no marker')], config), null);
});

test('recorded delivery moves every pre-Main Stage to In Main; later Stages are untouched', () => {
  const facts = { mode: 'on', onBoard: true, now: Date.now(), labels: [DELIVERY_RECORDED_LABEL], deliveryRecorded: { pr: 12 } };
  for (const stage of ['', 'Backlog', 'To do', 'In analysis', 'Ready', 'In progress']) {
    const action = decide({ ...facts, stage }, config);
    assert.deepEqual([action.type, action.to, action.row], ['set-stage', 'In Main', 'delivered.recorded'], stage);
  }
  for (const stage of ['In Main', 'In UAT', 'Done']) {
    assert.notEqual(decide({ ...facts, stage, linkedPrs: [], delivery: {} }, config).row, 'delivered.recorded', stage);
  }
  const waiting = decide({ ...facts, stage: 'To do', umbrella: { blockers: [1] } }, config);
  assert.equal(waiting.reason, 'delivered.umbrella-waiting');
});

async function run({ stage, blocked = '', noWork = false }) {
  const calls = [];
  const client = {
    getAuthenticatedUser: async () => ({ login: 'pawpet-bot' }),
    getPull: async () => ({ number: 12, merged: true, base: { ref: 'main' }, body: 'Refs #5', title: 't (#5)' }),
    listOpenPullsStrict: async () => [],
    addLabels: async (_n, labels) => calls.push(['add', ...labels]),
    removeLabel: async () => {},
    updateIssue: async () => {},
  };
  const result = await finishWork({
    issueNumber: 5,
    client,
    config,
    prNumber: noWork ? undefined : 12,
    noWork,
    reason: 'r',
    listComments: async () => [],
    postComment: async () => calls.push(['comment']),
    factsLoader: async () => ({
      stage, blocked, labels: [], body: '', assignees: [], busy: false, manualOnly: false, humanHold: false,
    }),
    caller: {},
  });
  return { result, calls };
}

test('finish-work --pr is accepted at every Stage and requests the Stage move before commenting', async () => {
  for (const stage of ['', 'Backlog', 'To do', 'In analysis', 'Ready', 'In progress']) {
    const { result, calls } = await run({ stage });
    assert.equal(result.ok, true, `${stage}: ${result.message}`);
    assert.deepEqual(calls, [['add', DELIVERY_RECORDED_LABEL], ['comment']], stage);
  }
  for (const stage of ['In Main', 'In UAT', 'Done']) {
    const { result, calls } = await run({ stage });
    assert.equal(result.ok, true, `${stage}: ${result.message}`);
    assert.deepEqual(calls, [['comment']], stage);
  }
});

test('finish-work --no-work is refused only at Done', async () => {
  assert.equal((await run({ stage: 'Backlog', noWork: true })).result.ok, true);
  assert.match((await run({ stage: 'Done', noWork: true })).result.message, /--no-work does not apply/);
});

test('the close-out guard keeps the caller-issue mismatch check', () => {
  const base = { operation: 'closeout', role: 'delivery-worker', issueNumber: 10, pull: { body: 'Refs #11', title: 't' } };
  assert.equal(evaluateDeliveryEligibility({ ...base, callerIssueNumber: 11 }).reason, 'caller-issue-mismatch');
  assert.equal(evaluateDeliveryEligibility({ ...base, callerIssueNumber: 10 }).allowed, true);
});

test('a leftover label past In Main is removed on a later tick and keeps the normal stage facts', async () => {
  const removed = async (stage) => {
    const { applied } = await applyAction({
      action: { type: 'none' },
      ctx: {
        owner: 'o', repo: 'r', issueNumber: 5, config, dryRun: true, assignees: [],
        parsed: { stage }, facts: { stage, labels: [DELIVERY_RECORDED_LABEL] },
      },
    });
    return applied.includes('labels:delivery-recorded-removed');
  };
  assert.equal(await removed('In Main'), true);
  assert.equal(await removed('Done'), true);
  assert.equal(await removed('To do'), false);
  const facts = await buildCommentFacts({
    entry: { number: 5, labels: [DELIVERY_RECORDED_LABEL], parsed: { stage: 'Done', blocked: '' } },
    config,
    io: { listIssueComments: async () => assert.fail('Done reads no comments') },
  });
  assert.deepEqual(facts, {});
});

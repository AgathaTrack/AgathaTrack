'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { decide } = require('../issue_pipeline_v2_decide');
const { buildCommentFacts, buildReleaseFacts } = require('../issue_pipeline_v2');
const { startWork } = require('../github_issue_workflow');
const { finishWork } = require('./github_issue_workflow_closeout');
const { buildDeliveredMarker, DELIVERY_RECORDED_LABEL } = require('./github_issue_workflow_markers');
const { linksIssue, mergedReleasePr } = require('./list_linked_prs');
const { buildHandStartMarker, unrecordedReleasePr } = require('./pipeline_light_plan_start');

const config = loadConfig();
const agent = config.agents[0].actsAs || config.agents[0].login;
const BODY = '## Delivery plan\nMethod: light-plan\n\n## Definition of Done\n- [x] Shipped\n';
const release = { number: 12, merged: true, mergedAt: '2026-12-29T00:00:00Z', base: 'main', head: 'cursor/x-integration-ab12', state: 'closed' };
const marker = (login) => ({ user: { login }, body: `${buildHandStartMarker()}\nstarted`, created_at: '2026-12-29T00:00:00Z' });

async function action({ stage = '', labels = ['light-plan'], body = BODY, comments = [], prs = [], mission }) {
  const facts = await buildCommentFacts({
    owner: 'o',
    repo: 'r',
    entry: { number: 5, labels, parsed: { stage, blocked: '' }, issue: { body, labels } },
    config,
    io: { listIssueComments: async () => comments, listLinkedPrs: async () => ({ prs }) },
  });
  return decide({ mode: 'on', onBoard: true, now: Date.now(), stage, labels, mission, ...facts }, config);
}

test('a light-plan started by hand moves from Backlog to In progress', async () => {
  const labels = ['light-plan', 'busy'];
  for (const stage of ['', 'Backlog']) {
    const moved = await action({ stage, labels, comments: [marker(agent)] });
    assert.deepEqual([moved.type, moved.to, moved.row], ['set-stage', 'In progress', 'backlog.light-plan-hand-started']);
  }
});

test('Backlog stays without trusted evidence that a light-plan started', async () => {
  const labels = ['light-plan', 'busy'];
  const comments = [marker(agent)];
  for (const [name, input] of Object.entries({
    'busy alone': { labels },
    'marker without busy': { comments },
    'marker by a stranger': { labels, comments: [marker('stranger')] },
    'no light-plan label': { labels: ['busy'], comments },
    'another method': { labels, comments, body: '## Delivery plan\nMethod: PR\n' },
    'analysis only': { labels: [...labels, 'analyse-only'], comments },
  })) {
    assert.equal((await action(input)).reason, 'stage-backlog', name);
  }
  const analysed = await action({ labels, comments, mission: 'analyse' });
  assert.equal(analysed.row, 'analyse.intake');
});

test('a merged release moves an unset Stage, never one set to Backlog', async () => {
  assert.equal((await action({ prs: [release] })).row, 'backlog.light-plan-release-merged');
  assert.equal((await action({ prs: [release], stage: 'Backlog' })).reason, 'stage-backlog');
  assert.equal((await action({ prs: [{ ...release, head: 'claude/docs' }] })).reason, 'stage-backlog');
});

test('only a merge from an integration branch into main is a release', () => {
  assert.equal(mergedReleasePr([release, { ...release, number: 13, mergedAt: '2026-12-30T00:00:00Z' }]), 13);
  assert.equal(mergedReleasePr([{ ...release, merged: false }]), null);
  assert.equal(mergedReleasePr([{ ...release, base: 'cursor/x-integration-ab12', head: 'cursor/x-dev' }]), null);
});

test('a release counts as unrecorded until v2:delivered names it', () => {
  const read = (comments) => unrecordedReleasePr({ prs: [release], comments, config });
  assert.equal(read([]), 12);
  const record = { body: buildDeliveredMarker(12), created_at: '2026-12-29T01:00:00Z' };
  assert.equal(read([{ ...record, user: { login: 'stranger' } }]), 12);
  assert.equal(read([{ ...record, user: { login: agent } }]), null);
});

test('busy does not hide a merged release that was never recorded', async () => {
  const now = Date.parse(release.mergedAt) + 24 * 60 * 60 * 1000;
  const issue = { body: BODY, labels: ['light-plan', 'busy'] };
  const read = async (comments) => {
    const facts = await buildReleaseFacts({
      owner: 'o',
      repo: 'r',
      entry: { number: 5, labels: issue.labels, parsed: { stage: 'In progress', blocked: '' }, issue },
      canonical: 'In progress',
      comments,
      config,
      now,
      io: {
        listLinkedPrs: async () => ({ prs: [{ ...release, updatedAt: release.mergedAt }] }),
        listUnlinkedOpenPipelinePrs: async () => [],
        umbrellaRollup: async () => null,
      },
    });
    return decide({ mode: 'on', onBoard: true, now, stage: 'In progress', labels: issue.labels, ...facts }, config);
  };
  const held = await read([]);
  assert.deepEqual([held.reason, held.row, held.detail.pr], ['stalled', 'progress.merged-unfinished', 12]);
  const recorded = { user: { login: agent }, body: buildDeliveredMarker(12), created_at: release.mergedAt };
  assert.notEqual((await read([recorded])).row, 'progress.merged-unfinished');
});

test('start-work --method light-plan records the start before busy', async () => {
  const calls = [];
  const run = (flags) => startWork({
    issueNumber: 5,
    body: 'go',
    flags,
    config,
    client: {
      getAuthenticatedUser: async () => ({ login: agent }),
      getIssue: async () => ({ body: BODY, labels: [], assignees: [] }),
      addLabels: async (_n, labels) => calls.push(['add', ...labels]),
      updateIssue: async () => {},
    },
    listComments: async () => [],
    postComment: async (_n, text) => calls.push(['comment', text]),
  });
  await run({ method: 'light-plan' });
  assert.deepEqual(calls, [['comment', `${buildHandStartMarker()}\ngo`], ['add', 'busy']]);
  calls.length = 0;
  await run({});
  assert.deepEqual(calls[0], ['comment', 'go']);
});

async function closeOut({ stage = '', labels = ['light-plan', 'busy'], body = BODY, scope = 'go', comments = [] }) {
  const calls = [];
  const result = await finishWork({
    issueNumber: 5,
    prNumber: 12,
    config,
    caller: {},
    client: {
      getAuthenticatedUser: async () => ({ login: agent }),
      getActionsVariable: async (name) => {
        if (scope instanceof Error) throw scope;
        return { value: name === 'ISSUE_PIPELINE_V2' ? 'on' : scope };
      },
      getPull: async () => ({ number: 12, merged: true, base: { ref: 'main' }, body: 'Refs #5', title: 't (#5)' }),
      listOpenPullsStrict: async () => [],
      addLabels: async (_n, names) => calls.push(`add:${names}`),
      removeLabel: async (_n, name) => calls.push(`remove:${name}`),
      updateIssue: async () => {},
    },
    listComments: async () => comments,
    postComment: async () => calls.push('comment'),
    factsLoader: async () => ({ stage, blocked: '', labels, body, assignees: [], busy: true, manualOnly: false, humanHold: false }),
  });
  return { result, calls };
}

test('finish-work adds the launch label to a light-plan after the delivery record', async () => {
  const { calls } = await closeOut({});
  assert.deepEqual(calls, [`add:${DELIVERY_RECORDED_LABEL}`, 'comment', 'add:go', 'remove:busy', 'remove:queued']);
  const unreadable = await closeOut({ scope: new Error('403') });
  assert.ok(unreadable.calls.includes('add:go'));
  const recorded = { user: { login: agent }, body: buildDeliveredMarker(12), created_at: '2026-12-29T01:00:00Z' };
  assert.deepEqual((await closeOut({ stage: 'In Main', comments: [recorded] })).calls, ['add:go', 'remove:busy', 'remove:queued']);
});

test('finish-work adds no launch label when none is needed or the close-out is refused', async () => {
  const adds = async (input) => (await closeOut(input)).calls.filter((call) => call === 'add:go');
  assert.deepEqual(await adds({ labels: ['light-plan', 'go'] }), []);
  assert.deepEqual(await adds({ scope: '' }), []);
  assert.deepEqual(await adds({ stage: 'Done' }), []);
  assert.deepEqual(await adds({ labels: ['busy'], body: '## Definition of Done\n- [x] Shipped\n' }), []);
  assert.deepEqual(await adds({ body: BODY.replace('light-plan', 'PR') }), []);
  assert.deepEqual(await adds({ labels: ['busy'] }), []);
  const refused = await closeOut({ body: BODY.replace('[x]', '[ ]') });
  assert.equal(refused.result.refused, true);
  assert.deepEqual(refused.calls, []);
});

test('Refs accepts the full form of this repository only', () => {
  assert.equal(linksIssue('Refs acme/app#5', 5, 'Acme/App'), true);
  assert.equal(linksIssue('Refs #5', 5, 'Acme/App'), true);
  assert.equal(linksIssue('Refs other/app#5', 5, 'Acme/App'), false);
  assert.equal(linksIssue('Refs acme/app#51', 5, 'Acme/App'), false);
  assert.equal(linksIssue('Refs acme/app#5', 5, ''), false);
});

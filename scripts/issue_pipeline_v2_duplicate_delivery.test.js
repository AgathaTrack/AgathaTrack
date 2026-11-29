'use strict';

/**
 * PIPE-V2-D-CLOSE-003 (D6): one driver per issue. Two open pipeline PRs on the same base hold an
 * engine-launched issue in In progress; different bases do not.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { decide, duplicateDeliveryGroups } = require('./issue_pipeline_v2_decide');
const { buildDuplicateDelivery } = require('./issue_pipeline_v2_holds');

const config = loadConfig();
const NOW = Date.parse('2026-11-16T12:00:00Z');

const pr = (number, base, over = {}) => ({
  number,
  base,
  author: 'pawpet-claude',
  state: 'open',
  ...over,
});

function inProgress(linkedPrs, over = {}) {
  return {
    mode: 'dry-run',
    now: NOW,
    onBoard: true,
    labels: [],
    stage: 'In progress',
    blocked: '',
    bodyHash: 'h1',
    totalVotes: 0,
    wip: 0,
    deliveryMethod: 'PR',
    linkedPrs,
    pipelineOpenPrs: linkedPrs.filter((p) => p.state === 'open').length,
    delivery: {
      busy: true,
      engineLaunched: true,
      lastActivityAt: NOW - 60 * 1000,
      openLinkedPrs: linkedPrs.filter((p) => p.state === 'open').length,
    },
    launch: {},
    ...over,
  };
}

test('two open pipeline PRs into main on an engine-launched issue set Blocked=question', () => {
  const action = decide(inProgress([pr(101, 'main'), pr(102, 'main')]), config);
  assert.equal(action.type, 'set-blocked');
  assert.equal(action.reason, 'question');
  assert.equal(action.row, 'progress.duplicate-delivery');
  assert.deepEqual(action.detail.duplicates, [{ base: 'main', numbers: [101, 102] }]);
});

test('an integration PR plus a release PR into main does not trigger the hold', () => {
  const action = decide(
    inProgress([pr(201, 'cursor/foo-integration-abcd'), pr(202, 'main')]),
    config,
  );
  assert.notEqual(action.row, 'progress.duplicate-delivery');
  assert.equal(action.reason, 'progress.working');
});

test('a closed or non-pipeline PR does not count as a duplicate', () => {
  assert.deepEqual(
    duplicateDeliveryGroups({
      linkedPrs: [pr(301, 'main'), pr(302, 'main', { state: 'closed' }), pr(303, 'main', { author: 'someone' })],
    }),
    [],
  );
});

test('light-plan with two open PRs on the same base does not set duplicate-delivery', () => {
  const action = decide(
    inProgress([pr(501, 'main'), pr(502, 'main')], { deliveryMethod: 'light-plan' }),
    config,
  );
  assert.notEqual(action.row, 'progress.duplicate-delivery');
});

test('the duplicate hold does not apply to a hand-driven issue', () => {
  const action = decide(
    inProgress([pr(401, 'main'), pr(402, 'main')], {
      delivery: { busy: true, engineLaunched: false, lastActivityAt: NOW - 60 * 1000, openLinkedPrs: 2 },
    }),
    config,
  );
  assert.notEqual(action.row, 'progress.duplicate-delivery');
});

test('two child delivery PRs linked to an umbrella parent do not set duplicate-delivery on the parent', () => {
  const action = decide(
    inProgress(
      [
        pr(501, 'main', { refsChild: 2749 }),
        pr(502, 'main', { refsChild: 2752 }),
      ],
      {
        umbrella: { children: [{ number: 2749, stage: 'In progress' }, { number: 2752, stage: 'In progress' }], blockers: [] },
      },
    ),
    config,
  );
  assert.notEqual(action.row, 'progress.duplicate-delivery');
});

test('two direct parent delivery PRs on an umbrella still set duplicate-delivery', () => {
  const action = decide(
    inProgress(
      [pr(601, 'main', { refsChild: null }), pr(602, 'main', { refsChild: null })],
      {
        umbrella: { children: [{ number: 2749, stage: 'In progress' }], blockers: [] },
      },
    ),
    config,
  );
  assert.equal(action.row, 'progress.duplicate-delivery');
});

test('open child-slice PRs on an umbrella parent block resume when not busy', () => {
  const stalled = Date.parse('2026-11-16T12:00:00Z') - config.limits.stalledInactivityHours * 60 * 60 * 1000 - 1000;
  const action = decide(
    inProgress([pr(701, 'main', { refsChild: 2749 })], {
      umbrella: { children: [{ number: 2749, stage: 'In progress' }], blockers: [] },
      delivery: {
        busy: false,
        engineLaunched: true,
        lastActivityAt: stalled,
        openLinkedPrs: 1,
        resumed: false,
        mergedNotFinished: false,
      },
    }),
    config,
  );
  assert.equal(action.reason, 'progress.umbrella-child-delivery');
});

test('buildDuplicateDelivery lists the PR numbers and base', () => {
  const text = buildDuplicateDelivery({ duplicates: [{ base: 'main', numbers: [101, 102] }] });
  assert.match(text, /<!-- v2:duplicate-delivery row=progress.duplicate-delivery -->/);
  assert.match(text, /base `main`: #101, #102/);
});

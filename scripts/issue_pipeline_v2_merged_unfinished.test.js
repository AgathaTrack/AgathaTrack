'use strict';

/**
 * Spec E: hand-driven merged-not-finished engine stall (`progress.merged-unfinished`).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig, validateConfig } = require('./issue_pipeline_v2_config');
const { decide, STAGES } = require('./issue_pipeline_v2_decide');
const {
  buildHold,
  buildMergedUnfinishedAlert,
  deriveHoldFacts,
  respectMergedUnfinishedOwnerClear,
} = require('./issue_pipeline_v2_holds');
const { applyAction } = require('./issue_pipeline_v2_apply');

const config = loadConfig();
const MIN = 60 * 1000;
const NOW = Date.parse('2026-11-16T12:00:00Z');
const STAGE = STAGES[4];
const closeoutHours = config.limits.closeoutHours ?? 2;

const legacyConfig = validateConfig({
  agents: [
    { login: 'pawpet-bot', runner: 'cursor', methods: ['PR', 'light-plan', 'execute-plan'] },
    { login: 'pawpet-claude', runner: 'claude', methods: ['PR'] },
  ],
  engine: { logins: ['pawpet-engine'] },
  launchRunners: ['cursor'],
  limits: config.limits,
  aat: { enabled: false, timeoutMin: 120, maxInconclusive: 2 },
});

const DOD_BODY = `## Definition of Done
- [ ] Ship on main
- [x] Tests green
`;

function handMerged(over = {}) {
  const { delivery: deliveryOver, holds, mergedUnfinishedAlertPr, ...rest } = over;
  return {
    mode: 'dry-run',
    now: NOW,
    onBoard: true,
    labels: [],
    stage: STAGE,
    blocked: '',
    bodyHash: 'h1',
    body: DOD_BODY,
    wip: 0,
    deliveryMethod: 'PR',
    linkedPrs: [],
    launch: {},
    delivery: {
      engineLaunched: false,
      busy: false,
      dodComplete: false,
      openLinkedPrs: 0,
      mergedIntoMain: 1,
      mergedNotFinished: true,
      mergedPrNumbers: [42],
      lastActivityAt: NOW - (closeoutHours + 1) * 60 * MIN,
      ...deliveryOver,
    },
    shipLeaseFresh: false,
    holds,
    mergedUnfinishedAlertPr,
    ...rest,
  };
}

const cases = [
  {
    name: 'stall after closeout quiet',
    facts: handMerged(),
    want: { type: 'set-blocked', reason: 'stalled', row: 'progress.merged-unfinished' },
  },
  {
    name: 'wait before closeout quiet',
    facts: handMerged({ delivery: { lastActivityAt: NOW - 30 * MIN } }),
    want: { type: 'none', reason: 'progress.closeout-wait' },
  },
  {
    name: 'engine-launched uses close-out path not hand stall',
    facts: handMerged({ delivery: { engineLaunched: true, lastActivityAt: NOW - 30 * MIN } }),
    want: { type: 'none', reason: 'progress.closeout-wait' },
  },
  {
    name: 'busy blocks stall',
    facts: handMerged({ delivery: { busy: true, lastActivityAt: NOW - (closeoutHours + 1) * 60 * MIN } }),
    want: { type: 'none', reason: 'progress.working' },
  },
  {
    name: 'busy does not hide an unrecorded light-plan release',
    facts: handMerged({ deliveryMethod: 'light-plan', delivery: { busy: true, unrecordedReleasePr: 42, mergedPrNumbers: [42, 50] } }),
    want: { type: 'set-blocked', reason: 'stalled', row: 'progress.merged-unfinished', missing: 'busy' },
  },
  {
    name: 'a ticked DoD with busy still set is an unrecorded release too',
    facts: handMerged({
      deliveryMethod: 'light-plan',
      delivery: { busy: true, unrecordedReleasePr: 42, dodComplete: true, mergedNotFinished: false },
    }),
    want: { type: 'set-blocked', reason: 'stalled', row: 'progress.merged-unfinished', missing: 'busy' },
  },
  {
    name: 'a busy light-plan release waits for closeout quiet',
    facts: handMerged({
      deliveryMethod: 'light-plan',
      delivery: { busy: true, unrecordedReleasePr: 42, lastActivityAt: NOW - 30 * MIN },
    }),
    want: { type: 'none', reason: 'progress.closeout-wait' },
  },
  {
    name: 'a busy light-plan with an open linked PR is working',
    facts: handMerged({
      deliveryMethod: 'light-plan',
      delivery: { busy: true, unrecordedReleasePr: 42, openLinkedPrs: 1, mergedNotFinished: false },
    }),
    want: { type: 'none', reason: 'progress.working' },
  },
  {
    name: 'a busy light-plan whose release is recorded is working',
    facts: handMerged({ deliveryMethod: 'light-plan', delivery: { busy: true, unrecordedReleasePr: null } }),
    want: { type: 'none', reason: 'progress.working' },
  },
  {
    name: 'fresh ship lease blocks stall',
    facts: handMerged({ shipLeaseFresh: true }),
    want: { type: 'none', reason: 'progress.hand-driven' },
  },
  {
    name: 'busy grace after release',
    facts: handMerged({
      delivery: {
        busy: false,
        busyReleasedAt: NOW - 10 * MIN,
        lastActivityAt: NOW - (closeoutHours + 1) * 60 * MIN,
      },
    }),
    want: { type: 'none', reason: 'progress.busy-grace' },
  },
  {
    name: 'respect owner clear when alert and matching hold',
    facts: handMerged({
      blocked: '',
      mergedUnfinishedAlertPr: 42,
      holds: {
        hold: { reason: 'stalled', row: 'progress.merged-unfinished', pr: '42', at: NOW - 120000 },
        releasedAt: NOW - 60000,
      },
    }),
    want: { type: 'none', reason: 'progress.merged-unfinished-owner-cleared' },
  },
  {
    name: 'no wake on human comment while stalled on merged-unfinished',
    facts: handMerged({
      blocked: 'stalled',
      humanCommentSinceBlock: true,
      humanCommentId: 9,
      wokenFor: [],
      holds: {
        hold: { reason: 'stalled', row: 'progress.merged-unfinished', pr: '42', at: NOW - 60000 },
        releasedAt: null,
      },
      delivery: {
        lastActivityAt: NOW - (closeoutHours + 1) * 60 * MIN,
      },
    }),
    want: { type: 'none', reason: 'blocked.merged-unfinished' },
  },
];

for (const { name, facts, want } of cases) {
  test(`decide: ${name}`, () => {
    const action = decide(facts, legacyConfig);
    assert.equal(action.type, want.type);
    if (want.reason) assert.equal(action.reason, want.reason);
    if (want.row) assert.equal(action.row, want.row);
    if (want.row === 'progress.merged-unfinished') {
      assert.equal(action.detail?.pr, 42);
      assert.equal(action.detail?.missing, want.missing || 'dod-incomplete');
    }
  });
}

test('deriveHoldFacts reads row and pr on hold markers', () => {
  const body = buildHold({
    reason: 'stalled',
    row: 'progress.merged-unfinished',
    detail: { pr: 42, missing: 'dod-incomplete', delivery: {}, linkedPrs: [] },
  });
  const holds = deriveHoldFacts([{ user: { login: 'pawpet-engine' }, created_at: new Date().toISOString(), body }], [
    'pawpet-engine',
  ]);
  assert.equal(holds.hold.row, 'progress.merged-unfinished');
  assert.equal(holds.hold.pr, '42');
  const legacy = deriveHoldFacts(
    [{ user: { login: 'pawpet-engine' }, created_at: new Date().toISOString(), body: '<!-- v2:hold reason=stalled -->' }],
    ['pawpet-engine'],
  );
  assert.equal(legacy.hold.reason, 'stalled');
  assert.equal(legacy.hold.row, null);
});

test('buildMergedUnfinishedAlert lists unticked DoD rows', () => {
  const text = buildMergedUnfinishedAlert({ pr: 42, issueBody: DOD_BODY });
  assert.match(text, /v2:merged-unfinished\b[^>]*\bpr=42/);
  assert.match(text, /Ship on main/);
  assert.doesNotMatch(text, /Tests green/);
});

test('buildMergedUnfinishedAlert asks for finish-work when every DoD row is ticked', () => {
  const text = buildMergedUnfinishedAlert({ pr: 42, issueBody: '## Definition of Done\n- [x] Tests green\n' });
  assert.match(text, /v2:merged-unfinished\b[^>]*\bpr=42/);
  assert.match(text, /never recorded/);
  assert.doesNotMatch(text, /still incomplete|Unticked rows/);
});

test('respectMergedUnfinishedOwnerClear', () => {
  const base = {
    blocked: '',
    alertPr: 42,
    holds: { hold: { row: 'progress.merged-unfinished', pr: '42' } },
  };
  assert.equal(respectMergedUnfinishedOwnerClear(base), true);
  assert.equal(respectMergedUnfinishedOwnerClear({ ...base, blocked: 'stalled' }), false);
  assert.equal(
    respectMergedUnfinishedOwnerClear({
      ...base,
      holds: { hold: { row: 'progress.stalled', pr: '42' } },
    }),
    false,
  );
});

test('apply: merged-unfinished patches Blocked before hold and alert comments', async () => {
  const fields = {
    stage: { id: 1, name: 'Stage', options: ['In progress'] },
    blocked: { id: 2, name: 'Blocked', options: ['stalled'] },
    attempts: { id: 3, name: 'Attempts', options: [] },
  };
  const sent = [];
  const issuePath = '/repos/o/r/issues/7';
  await applyAction({
    action: {
      type: 'set-blocked',
      reason: 'stalled',
      row: 'progress.merged-unfinished',
      detail: { pr: 42, missing: 'dod-incomplete', issueBody: DOD_BODY, delivery: {}, linkedPrs: [] },
    },
    ctx: {
      owner: 'o',
      repo: 'r',
      issueNumber: 7,
      token: 'p',
      config: legacyConfig,
      fields,
      parsed: { stage: 'In progress', blocked: '', attempts: 0 },
      assignees: [],
      facts: { body: DOD_BODY, mergedUnfinishedAlertPrs: new Set() },
      dryRun: false,
      restFn: async (method, path, token, body) => {
        sent.push({ method, path, body });
        return method === 'GET' ? { issue_field_values: [] } : {};
      },
    },
  });
  const patchIdx = sent.findIndex((c) => c.method === 'PATCH' && c.path === issuePath);
  const holdIdx = sent.findIndex((c) => c.method === 'POST' && /v2:hold/.test(c.body?.body || ''));
  const alertIdx = sent.findIndex((c) => c.method === 'POST' && /v2:merged-unfinished/.test(c.body?.body || ''));
  assert.ok(patchIdx >= 0);
  assert.ok(holdIdx >= 0);
  assert.ok(alertIdx >= 0);
  assert.ok(patchIdx < holdIdx);
  assert.ok(patchIdx < alertIdx);
});

test('apply: dedupes merged-unfinished alert by pr marker', async () => {
  const sent = [];
  await applyAction({
    action: {
      type: 'set-blocked',
      reason: 'stalled',
      row: 'progress.merged-unfinished',
      detail: { pr: 42, issueBody: DOD_BODY, delivery: {}, linkedPrs: [] },
    },
    ctx: {
      owner: 'o',
      repo: 'r',
      issueNumber: 7,
      token: 'p',
      config: legacyConfig,
      fields: {
        stage: { id: 1, name: 'Stage', options: ['In progress'] },
        blocked: { id: 2, name: 'Blocked', options: ['stalled'] },
        attempts: { id: 3, name: 'Attempts', options: [] },
      },
      parsed: {},
      assignees: [],
      facts: { mergedUnfinishedAlertPrs: new Set([42]) },
      dryRun: false,
      restFn: async (method, path, token, body) => {
        sent.push({ method, path, body });
        return method === 'GET' ? { issue_field_values: [] } : {};
      },
    },
  });
  assert.ok(sent.some((c) => /v2:hold/.test(c.body?.body || '')));
  assert.ok(!sent.some((c) => /v2:merged-unfinished/.test(c.body?.body || '')));
});
test('decideCloseout: a handed-off run\'s leftover busy waits closeoutHours, a live busy waits the stalled window (#3136)', () => {
  const { decideCloseout } = require('./issue_pipeline_v2_merged_unfinished_decide');
  const helpers = {
    none: (reason) => ({ type: 'none', reason }),
    setBlocked: (reason, row) => ({ type: 'set-blocked', reason, row }),
    setStage: (to, row) => ({ type: 'set-stage', to, row }),
    noAgent: (row) => ({ type: 'none', row }),
    launchableAgents: () => ['pawpet-bot'],
    pickAgent: (agents) => agents[0],
    umbrellaBlocked: () => false,
    umbrellaWait: (row) => ({ type: 'none', row }),
  };
  const closeout = (over) => ({
    rows: 1, results: [], rowText: ['Ship on main'], mergeSha: 'a'.repeat(40), pr: 1, hash: 'h',
    body: DOD_BODY, workerExited: false, workerHandedOff: false, verificationAttempts: 0, repairAttempts: 0, ...over,
  });
  const at = (quietMs, over) => decideCloseout({
    now: NOW, body: DOD_BODY, closeout: closeout(over), delivery: { busy: true, lastActivityAt: NOW - quietMs },
  }, config, helpers);
  const quiet = closeoutHours * 60 * MIN;
  assert.equal(at(quiet, { workerHandedOff: true }).row, 'progress.closeout');
  assert.equal(at(quiet - MIN, { workerHandedOff: true }).reason, 'progress.closeout-wait');
  assert.equal(at(quiet, {}).reason, 'progress.closeout-wait');
  assert.equal(at(config.limits.stalledInactivityHours * 60 * MIN, {}).row, 'progress.closeout');
});

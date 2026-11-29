'use strict';

/**
 * Table-driven lifecycle: Ready → Done per delivery method (#2717 §S12, PIPE-V2-D-CLOSE-008).
 * Pure `decide(facts, config)` only; sibling scenario rows land with their behaviour PRs.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { roundsFromReview } = require('./issue_pipeline_v2_round_fixtures');
const { loadConfig, validateConfig } = require('./issue_pipeline_v2_config');
const { decide, STAGES } = require('./issue_pipeline_v2_decide');
const { METHOD_PROMPTS } = require('./issue_pipeline_v2_launch');
const { deriveAatState } = require('./issue_pipeline_v2_acceptance');
const { checkDor, findPostMergeDoDRows } = require('./issue_pipeline_v2_dor');
const { dodComplete } = require('./issue_pipeline_v2_release');

const loaded = loadConfig();
const MIN = 60 * 1000;
const NOW = Date.parse('2026-11-16T12:00:00Z');
const SHA = 'a'.repeat(40);
const IN_PROGRESS = STAGES[4];
const ENGINE = (loaded.engine?.logins || [])[0];
const CURSOR_AGENT = loaded.agents.find((agent) => agent.runner === 'cursor' && (agent.tier || 'a') === 'a');
const CLAUDE_AGENT = loaded.agents.find((agent) => agent.runner === 'claude' && (agent.tier || 'a') === 'a');
const AGENT_ACTS_AS = CURSOR_AGENT?.actsAs || loaded.agents[0]?.actsAs;
const AGENT_LOGINS = [...new Set([AGENT_ACTS_AS, CLAUDE_AGENT?.actsAs].filter(Boolean))];

const lifecycleConfig = validateConfig({
  ...loaded,
  agents: loaded.agents.map((agent) =>
    agent.id === CURSOR_AGENT?.id
      ? { ...agent, methods: [...new Set([...(agent.methods || []), 'execute-plan'])] }
      : agent,
  ),
  launchRunners: ['cursor', 'claude'],
  aat: { enabled: true, timeoutMin: 120, maxInconclusive: 2 },
});

function facts(over = {}) {
  const base = {
    mode: 'dry-run',
    now: NOW,
    onBoard: true,
    labels: [],
    stage: 'Backlog',
    blocked: '',
    bodyHash: 'h1',
    totalVotes: 0,
    wip: 0,
    deliveryMethod: 'PR',
    ...over,
  };
  if (base.stage === 'In analysis' && base.rounds === undefined) {
    base.rounds = roundsFromReview(base.review, base.bodyHash);
  }
  if (over.comments) {
    base.aat = deriveAatState({
      comments: over.comments,
      engineLogins: [ENGINE],
      agentLogins: AGENT_LOGINS,
    });
  }
  return base;
}

const rowOf = (over) => decide(facts(over), lifecycleConfig);

function comment(login, body, minutesAgo) {
  const created_at = new Date(NOW - minutesAgo * MIN).toISOString();
  return { id: minutesAgo, user: { login }, created_at, updated_at: created_at, body };
}

const aatLaunch = () => comment(ENGINE, `<!-- v2:aat-launch merge=${SHA} run=r1 -->`, 10);
const aatPass = () => comment(AGENT_ACTS_AS, `<!-- v2:aat verdict=pass merge=${SHA} -->`, 1);

const deliveryDone = () => ({
  engineLaunched: true,
  busy: false,
  dodComplete: true,
  openLinkedPrs: 0,
  mergedIntoMain: 1,
  lastMergeSha: SHA,
  lastActivityAt: NOW,
});

/** Canonical promotion rows shared by all delivery methods (babysit rows are PR-only and omitted). */
const HAPPY_PATH_ROWS = [
  'ready.launch',
  'ready.launched',
  'progress.working',
  'progress.finished',
  'aat.launch',
  'main.uat',
  'uat.prod',
];

const PROMPT_ASSERT = {
  PR: /babysit-plus/,
  'light-plan': /light-plan\/SKILL\.md/,
  'execute-plan': /execute-plan\/SKILL\.md/,
};

function factsForRow(method, row) {
  const delivery = deliveryDone();
  switch (row) {
    case 'ready.launch':
      return { stage: 'Ready', deliveryMethod: method, wip: 0 };
    case 'ready.launched':
      return { stage: 'Ready', deliveryMethod: method, launch: { busy: true, runId: 'r1', startedAt: NOW } };
    case 'progress.working':
      return {
        stage: IN_PROGRESS,
        deliveryMethod: method,
        delivery: { engineLaunched: true, busy: true, lastActivityAt: NOW - MIN },
      };
    case 'progress.finished':
      return { stage: IN_PROGRESS, deliveryMethod: method, delivery: delivery };
    case 'aat.launch':
      return {
        stage: 'In Main',
        deliveryMethod: method,
        delivery,
        aatFieldsPresent: true,
        isFollowUp: false,
        acceptance: '',
        acceptanceFailReason: '',
        comments: [],
      };
    case 'main.uat':
      return {
        stage: 'In Main',
        deliveryMethod: method,
        delivery,
        aatFieldsPresent: true,
        isFollowUp: false,
        acceptance: 'Passed',
        acceptanceFailReason: null,
        uatContainsLatestMerge: true,
        comments: [aatLaunch(), aatPass()],
      };
    case 'uat.prod':
      return {
        stage: 'In UAT',
        deliveryMethod: method,
        delivery,
        aatFieldsPresent: true,
        isFollowUp: false,
        acceptance: 'Passed',
        acceptanceFailReason: null,
        prodContainsLatestMerge: true,
        comments: [aatLaunch(), aatPass()],
      };
    default:
      throw new Error(`unknown lifecycle row ${row}`);
  }
}

function assertDecisionRow(action, expectedRow, label) {
  const actual = action.row ?? action.reason;
  assert.equal(actual, expectedRow, label);
}

function assertReadyLaunchContract(method) {
  assert.match(METHOD_PROMPTS[method], PROMPT_ASSERT[method], `launch prompt names the skill for ${method}`);
  if (method === 'PR') {
    assert.doesNotMatch(METHOD_PROMPTS[method], /\/SKILL\.md.*light-plan|execute-plan\/SKILL/);
  }
  const launch = rowOf({ stage: 'Ready', deliveryMethod: method, wip: 0 });
  if (method === 'execute-plan') {
    // Owner-run at Ready on main (PIPE-V2-D-CLOSE-005); resume still carries the issue method.
    const resume = rowOf({
      stage: IN_PROGRESS,
      deliveryMethod: method,
      delivery: {
        engineLaunched: true,
        busy: false,
        lastActivityAt: NOW - 200 * MIN,
        dodComplete: false,
        openLinkedPrs: 1,
        mergedIntoMain: 0,
      },
    });
    assert.equal(resume.type, 'resume');
    assert.equal(resume.row, 'progress.resume');
    assert.equal(resume.method, method);
    return;
  }
  assert.equal(launch.type, 'launch');
  assert.equal(launch.row, 'ready.launch');
  assert.equal(launch.method, method);
}

for (const method of ['PR', 'light-plan', 'execute-plan']) {
  test(`lifecycle happy path: ${method}`, () => {
    assertReadyLaunchContract(method);
    for (const expectedRow of HAPPY_PATH_ROWS) {
      if (expectedRow === 'ready.launch' && method === 'execute-plan') {
        continue;
      }
      const snap = factsForRow(method, expectedRow);
      const action = rowOf(snap);
      assertDecisionRow(action, expectedRow, `${method} at ${snap.stage}`);
      if (expectedRow === 'uat.prod') {
        assert.equal(action.to, 'Done');
        assert.equal(action.close, true);
      }
    }
  });
}

// #2717 §S5 — post-merge DoD (PIPE-V2-D-CLOSE-002, on main via #2754).
test('S5: DoR rejects bare post-merge DoD; marker and dodComplete exempt unticked post-merge rows', () => {
  const TASK = [
    '### Summary',
    'x',
    '### Objective',
    'y',
    '### Definition of Done',
    '- [ ] ship code',
    '### Affected Area',
    'scripts',
  ].join('\n');
  const bare = TASK.replace('- [ ] ship code', '- [ ] Pre-UAT green on `main`');
  const bad = checkDor(bare, ['task']);
  assert.equal(bad.ok, false);
  assert.equal(bad.missing.some((row) => row.reason === 'dod-post-merge-row'), true);
  const marked = TASK.replace(
    '- [ ] ship code',
    '- [ ] <!-- dod:post-merge --> Pre-UAT green on `main`',
  );
  assert.equal(checkDor(marked, ['task']).ok, true);
  assert.equal(findPostMergeDoDRows('- [ ] Pre-UAT green on `main`').length, 1);
  const body = [
    '### Definition of Done',
    '- [x] ship code',
    '- [ ] <!-- dod:post-merge --> Pre-UAT green on `main`',
  ].join('\n');
  assert.equal(dodComplete(body), true);
  assert.equal(
    dodComplete('### Definition of Done\n- [x] ok\n- [ ] Pre-UAT green on `main`'),
    false,
  );
});
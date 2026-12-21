'use strict';

const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadConfig,
  validateConfig,
  launchableAgents,
  RUNNER_WALL_CLOCK_MIN,
} = require('./issue_pipeline_v2_config');

const COMMITTED_LIMITS = loadConfig().limits;
const COMMITTED_AAT = { enabled: true, timeoutMin: 120, maxInconclusive: 2 };

function fixture(over = {}) {
  return {
    agents: [
      { login: 'pawpet-bot', runner: 'cursor', methods: ['PR', 'light-plan'], tier: 'a' },
      { id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'], tier: 'a' },
    ],
    engine: { logins: ['pawpet-engine'] },
    launchRunners: ['cursor', 'claude'],
    limits: { ...COMMITTED_LIMITS, ...(over.limits || {}) },
    aat: { ...COMMITTED_AAT, ...(over.aat || {}) },
    ...over,
  };
}

test('RUNNER_WALL_CLOCK_MIN.claude matches pipeline-claude-run.yml timeout-minutes', () => {
  const yml = fs.readFileSync(
    path.join(__dirname, '..', '.github', 'workflows', 'pipeline-claude-run.yml'),
    'utf8',
  );
  const match = yml.match(/^\s*timeout-minutes:\s*(\d+)\s*$/m);
  assert.ok(match, 'timeout-minutes in pipeline-claude-run.yml');
  assert.equal(RUNNER_WALL_CLOCK_MIN.claude, Number(match[1]));
});

test('validateConfig: claude agent with light-plan fails when method minimum exceeds runner cap', () => {
  const cfg = fixture({
    agents: [
      { login: 'pawpet-bot', runner: 'cursor', methods: ['PR', 'light-plan'], tier: 'a' },
      { id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR', 'light-plan'], tier: 'a' },
    ],
    limits: {
      ...COMMITTED_LIMITS,
      methodMinRuntimeMin: { 'light-plan': 240 },
    },
  });
  assert.throws(
    () => validateConfig(cfg),
    (error) => {
      const message = String(error.message);
      assert.match(message, /claude-a/);
      assert.match(message, /45 minutes/);
      assert.match(message, /limits\.methodMinRuntimeMin\.light-plan/);
      return true;
    },
  );
});

test('validateConfig: without methodMinRuntimeMin, claude may still list light-plan', () => {
  const { methodMinRuntimeMin, ...limitsWithoutMin } = COMMITTED_LIMITS;
  const cfg = fixture({
    agents: [
      { login: 'pawpet-bot', runner: 'cursor', methods: ['PR', 'light-plan'], tier: 'a' },
      { id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR', 'light-plan'], tier: 'a' },
    ],
    limits: limitsWithoutMin,
  });
  assert.doesNotThrow(() => validateConfig(cfg));
});

test('validateConfig: limits.handoffResumeMin must be a positive number (PIPE-V2-D-HANDOFF-001)', () => {
  const { handoffResumeMin, ...limitsWithoutHandoff } = COMMITTED_LIMITS;
  assert.throws(
    () => validateConfig(fixture({ limits: limitsWithoutHandoff })),
    (error) => {
      assert.match(String(error.message), /limits\.handoffResumeMin/);
      return true;
    },
  );
  assert.equal(COMMITTED_LIMITS.handoffResumeMin, 30);
});

test('validateConfig: limits.closeoutHours must be a positive number (#2770)', () => {
  const { closeoutHours, ...limitsWithoutCloseout } = COMMITTED_LIMITS;
  assert.throws(
    () => validateConfig(fixture({ limits: limitsWithoutCloseout })),
    (error) => {
      assert.match(String(error.message), /limits\.closeoutHours/);
      return true;
    },
  );
});

test('committed config: passes validation and routes light-plan to tier-a cursor only', () => {
  const config = loadConfig();
  const byId = Object.fromEntries(config.agents.map((a) => [a.id, a]));
  assert.deepEqual(byId['claude-a'].methods, ['PR']);
  assert.deepEqual(byId['claude-b'].methods, ['PR']);
  const cursorA = config.agents.find((a) => a.runner === 'cursor' && (a.tier || 'a') === 'a');
  assert.ok(cursorA.methods.includes('light-plan'));
  assert.ok(byId['cursor-b'].methods.includes('light-plan'));
  assert.equal(config.limits.methodMinRuntimeMin['light-plan'], 240);
  assert.deepEqual(launchableAgents(config, 'light-plan'), [cursorA.id]);
});
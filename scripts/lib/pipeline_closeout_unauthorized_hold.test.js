'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { decideCloseout } = require('../issue_pipeline_v2_merged_unfinished_decide');
const { buildWatchdogComment, WATCHDOG_MARKER } = require('../issue_busy_watchdog');

const config = loadConfig();
const MIN = 60000;
const NOW = Date.parse('2026-12-21T12:00:00Z');
const quiet = (config.limits.closeoutHours ?? 2) * 60 * MIN;

const none = (reason) => ({ type: 'none', reason });
const setBlocked = (reason, row, detail) => ({ type: 'set-blocked', reason, row, detail });

test('unauthorized close-out waits quiet then sets a deduped stalled hold', () => {
  const closeout = { authorized: false, pr: 3200 };
  const facts = {
    now: NOW,
    delivery: { lastActivityAt: NOW - quiet - MIN, dodComplete: true },
    closeout,
    closeoutUnauthorizedAlertPrs: new Set(),
    blocked: '',
    holds: {},
  };
  const action = decideCloseout(facts, config, {
    none,
    setBlocked,
    setStage: () => ({}),
    noAgent: none,
    launchableAgents: () => ['cursor-a'],
    pickAgent: () => 'cursor-a',
    umbrellaBlocked: () => false,
    umbrellaWait: none,
  });
  assert.equal(action.type, 'set-blocked');
  assert.equal(action.row, 'progress.closeout-unauthorized');
  const again = decideCloseout(
    {
      ...facts,
      blocked: 'stalled',
      holds: { hold: { row: 'progress.closeout-unauthorized', pr: '3200' } },
      closeoutUnauthorizedAlertPrs: new Set([3200]),
    },
    config,
    {
      none,
      setBlocked,
      setStage: () => ({}),
      noAgent: none,
      launchableAgents: () => ['cursor-a'],
      pickAgent: () => 'cursor-a',
      umbrellaBlocked: () => false,
      umbrellaWait: none,
    },
  );
  assert.equal(again.reason, 'progress.closeout-unauthorized');
});

test('watchdog names merged-awaiting-closeout instead of babysit-plus', () => {
  const body = buildWatchdogComment({ number: 3136, idle_hours: 26, mergedAwaitingCloseout: true }, 24);
  assert.match(body, new RegExp(WATCHDOG_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(body, /already merged/i);
  assert.match(body, /engine tick advance close-out/i);
});
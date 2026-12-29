'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWatchdogComment, WATCHDOG_MARKER } = require('../issue_busy_watchdog');

test('watchdog names merged-awaiting-closeout instead of babysit-plus', () => {
  const body = buildWatchdogComment({ number: 3136, idle_hours: 26, mergedAwaitingCloseout: true }, 24);
  assert.match(body, new RegExp(WATCHDOG_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(body, /already merged/i);
  assert.match(body, /engine tick advance close-out/i);
});
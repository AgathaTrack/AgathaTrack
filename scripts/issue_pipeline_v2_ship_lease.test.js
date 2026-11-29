'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildShipLeaseMarker,
  parseShipLeaseMarker,
  findLatestShipLease,
  isFreshShipLease,
  heartbeatMsForStage,
} = require('./issue_pipeline_v2_ship_lease');

const NOW = Date.parse('2026-11-29T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();

test('build and parse ship lease marker round-trip', () => {
  const hidden = buildShipLeaseMarker({
    lease: 'bc-abc',
    at: iso(NOW),
    next: 'CI-on-2736',
  });
  assert.match(hidden, /v2:ship/);
  const parsed = parseShipLeaseMarker(hidden);
  assert.deepEqual(parsed, { lease: 'bc-abc', at: iso(NOW), next: 'CI-on-2736' });
});

test('findLatestShipLease picks the newest at', () => {
  const comments = [
    {
      id: 1,
      body: buildShipLeaseMarker({ lease: 'a', at: iso(NOW - 3 * 60 * 60 * 1000) }),
      updated_at: iso(NOW - 3 * 60 * 60 * 1000),
    },
    {
      id: 2,
      body: buildShipLeaseMarker({ lease: 'b', at: iso(NOW - 30 * 60 * 1000) }),
      updated_at: iso(NOW - 30 * 60 * 1000),
    },
  ];
  const latest = findLatestShipLease(comments);
  assert.equal(latest.lease, 'b');
  assert.equal(latest.atMs, NOW - 30 * 60 * 1000);
});

test('isFreshShipLease uses two default heartbeats in In progress', () => {
  const comments = [
    {
      id: 1,
      body: buildShipLeaseMarker({ lease: 'x', at: iso(NOW - 90 * 60 * 1000) }),
      updated_at: iso(NOW - 90 * 60 * 1000),
    },
  ];
  assert.equal(isFreshShipLease({ comments, now: NOW, stage: 'In progress' }), true);
  assert.equal(isFreshShipLease({ comments, now: NOW + 31 * 60 * 1000, stage: 'In progress' }), false);
});

test('isFreshShipLease uses monitor heartbeat from In Main', () => {
  const hb = heartbeatMsForStage('In Main');
  assert.equal(hb, 6 * 60 * 60 * 1000);
  const comments = [
    {
      id: 1,
      body: buildShipLeaseMarker({ lease: 'x', at: iso(NOW - 10 * 60 * 60 * 1000) }),
      updated_at: iso(NOW - 10 * 60 * 60 * 1000),
    },
  ];
  assert.equal(isFreshShipLease({ comments, now: NOW, stage: 'In Main' }), true);
  assert.equal(isFreshShipLease({ comments, now: NOW + 3 * 60 * 60 * 1000, stage: 'In Main' }), false);
});
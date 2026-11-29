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

const trustedComment = (fields, updatedAt) => ({
  id: 1,
  user: { login: 'pawpet-bot' },
  body: buildShipLeaseMarker(fields),
  updated_at: updatedAt,
});

test('findLatestShipLease picks the newest at', () => {
  const comments = [
    trustedComment({ lease: 'a', at: iso(NOW - 3 * 60 * 60 * 1000) }, iso(NOW - 3 * 60 * 60 * 1000)),
    trustedComment({ lease: 'b', at: iso(NOW - 30 * 60 * 1000) }, iso(NOW - 30 * 60 * 1000)),
  ];
  comments[1].id = 2;
  const latest = findLatestShipLease(comments);
  assert.equal(latest.lease, 'b');
  assert.equal(latest.atMs, NOW - 30 * 60 * 1000);
});

test('isFreshShipLease uses two default heartbeats in In progress', () => {
  const comments = [
    trustedComment({ lease: 'x', at: iso(NOW - 90 * 60 * 1000) }, iso(NOW - 90 * 60 * 1000)),
  ];
  assert.equal(isFreshShipLease({ comments, now: NOW, stage: 'In progress' }), true);
  assert.equal(isFreshShipLease({ comments, now: NOW + 31 * 60 * 1000, stage: 'In progress' }), false);
});

test('findLatestShipLease ignores lease markers from untrusted authors', () => {
  const comments = [
    {
      id: 1,
      user: { login: 'random-user' },
      body: buildShipLeaseMarker({ lease: 'evil', at: iso(NOW) }),
      updated_at: iso(NOW),
    },
  ];
  assert.equal(findLatestShipLease(comments), null);
  assert.equal(isFreshShipLease({ comments, now: NOW, stage: 'In progress' }), false);
});

test('isFreshShipLease uses monitor heartbeat when ship-issue label and stage unknown', () => {
  const comments = [
    {
      id: 1,
      user: { login: 'pawpet-bot' },
      body: buildShipLeaseMarker({ lease: 'x', at: iso(NOW - 3 * 60 * 60 * 1000) }),
      updated_at: iso(NOW - 3 * 60 * 60 * 1000),
    },
  ];
  assert.equal(isFreshShipLease({ comments, now: NOW, labels: ['ship-issue'] }), true);
});

test('isFreshShipLease uses monitor heartbeat from In Main', () => {
  const hb = heartbeatMsForStage('In Main');
  assert.equal(hb, 6 * 60 * 60 * 1000);
  const comments = [
    trustedComment({ lease: 'x', at: iso(NOW - 10 * 60 * 60 * 1000) }, iso(NOW - 10 * 60 * 60 * 1000)),
  ];
  assert.equal(isFreshShipLease({ comments, now: NOW, stage: 'In Main' }), true);
  assert.equal(isFreshShipLease({ comments, now: NOW + 3 * 60 * 60 * 1000, stage: 'In Main' }), false);
});
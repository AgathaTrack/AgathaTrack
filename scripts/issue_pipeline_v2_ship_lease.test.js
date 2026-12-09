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
const { releaseShipLeaseBody, shipLeaseWakeGuard, RELEASED } = require('./issue_pipeline_v2_ship_lease');
const lease = (id, atMs, next, id2 = 1) => ({
  id: id2,
  user: { login: 'pawpet-bot' },
  created_at: iso(atMs),
  updated_at: iso(atMs),
  body: buildShipLeaseMarker({ lease: id, at: iso(atMs), next }),
});

test('release edits own marker in place, keeps lease and at, and is idempotent', () => {
  const body = buildShipLeaseMarker({ lease: 'bc-a', at: iso(NOW), next: 'CI' }) + '\nParked.';
  const once = releaseShipLeaseBody(body, { lease: 'bc-a', handoff: 'In Main; engine owns' });
  assert.equal(once.changed, true);
  const parsed = parseShipLeaseMarker(once.body);
  assert.deepEqual([parsed.lease, parsed.at, parsed.next], ['bc-a', iso(NOW), RELEASED]);
  assert.match(once.body, /Released: In Main; engine owns/);
  const twice = releaseShipLeaseBody(once.body, { lease: 'bc-a' });
  assert.equal(twice.changed, false);
  assert.equal(twice.body, once.body);
  assert.throws(() => releaseShipLeaseBody(body, { lease: 'bc-other' }), /not bc-other/);
});

test('released lease is not fresh in any stage (recovery after release); older marker cannot resurface', () => {
  const older = lease('bc-old', NOW - 60_000, 'x', 1);
  const released = lease('bc-a', NOW - 1000, RELEASED, 2);
  for (const stage of ['Ready', 'In progress', 'In Main', 'In UAT', 'Done']) {
    assert.equal(isFreshShipLease({ comments: [older, released], now: NOW, stage }), false, stage);
  }
  assert.equal(findLatestShipLease([older, released]).released, true);
});

test('a newer lease from a different session wins over a released one', () => {
  const released = lease('bc-a', NOW - 5000, RELEASED, 1);
  const newer = lease('bc-b', NOW - 1000, 'CI', 2);
  assert.equal(isFreshShipLease({ comments: [released, newer], now: NOW, stage: 'In progress' }), true);
  assert.equal(findLatestShipLease([released, newer]).lease, 'bc-b');
});

test('wake guard: active proceeds; released, superseded, unknown or missing id exit (incl. after Stage rewind)', () => {
  const active = lease('bc-a', NOW - 1000, 'CI', 1);
  assert.deepEqual(shipLeaseWakeGuard({ comments: [active], lease: 'bc-a' }), { ok: true, reason: 'active' });
  const released = lease('bc-a', NOW - 1000, RELEASED, 1);
  assert.equal(shipLeaseWakeGuard({ comments: [released], lease: 'bc-a' }).reason, 'released');
  const newer = lease('bc-b', NOW, 'CI', 2);
  assert.equal(shipLeaseWakeGuard({ comments: [active, newer], lease: 'bc-a' }).reason, 'superseded');
  assert.equal(shipLeaseWakeGuard({ comments: [active], lease: 'bc-zzz' }).reason, 'unknown-lease');
  assert.equal(shipLeaseWakeGuard({ comments: [active], lease: '' }).reason, 'no-lease-id');
  assert.equal(shipLeaseWakeGuard({ comments: [], lease: 'bc-a' }).reason, 'unknown-lease');
});

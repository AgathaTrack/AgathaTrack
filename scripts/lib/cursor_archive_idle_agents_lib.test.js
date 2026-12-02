'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_IDLE_HOURS,
  HOUR_MS,
  agentActivityMs,
  assessBusyIssues,
  classifyIdleArchiveCandidates,
  filterIdleArchiveCandidates,
  launchAgentIdsFromCommentBodies,
  normalizeAgentPayload,
} = require('./cursor_archive_idle_agents_lib');

const NOW = Date.parse('2026-12-02T12:00:00Z');
const hoursAgo = (h) => new Date(NOW - h * HOUR_MS).toISOString();
const REPO = 'https://github.com/AgathaTrack/AgathaTrack';

function row(overrides) {
  return { status: 'IDLE', repoUrl: REPO, lastActivityAt: hoursAgo(72), ...overrides };
}

describe('filterIdleArchiveCandidates (repo and status rules)', () => {
  it('keeps idle AgathaTrack agents and drops running, archived, and other repos', () => {
    const rows = [
      row({ id: 'bc-a' }),
      row({ id: 'bc-b', status: 'RUNNING' }),
      row({ id: 'bc-c', repoUrl: 'https://github.com/other/other' }),
      row({ id: 'bc-d', status: 'ERROR', repoUrl: 'github.com/AgathaTrack/AgathaTrack' }),
      row({ id: 'bc-e', archived: true }),
    ];
    const out = filterIdleArchiveCandidates(rows, { now: NOW, excludeBcId: 'bc-a' });
    assert.deepEqual(
      out.map((r) => r.id),
      ['bc-d'],
    );
  });

  it('uses the default idle window of 24 hours', () => {
    assert.equal(DEFAULT_IDLE_HOURS, 24);
  });
});

describe('never archive recent agents', () => {
  it('skips an agent whose last activity is inside the idle window', () => {
    const { archive, skipped } = classifyIdleArchiveCandidates([row({ id: 'bc-recent', lastActivityAt: hoursAgo(2) })], {
      now: NOW,
    });
    assert.deepEqual(archive, []);
    assert.deepEqual(skipped, [{ id: 'bc-recent', reason: 'recent' }]);
  });

  it('skips an agent 23h59m idle (just inside the window)', () => {
    const justInside = new Date(NOW - (24 * HOUR_MS - 60_000)).toISOString();
    const { archive, skipped } = classifyIdleArchiveCandidates([row({ id: 'bc-edge', lastActivityAt: justInside })], {
      now: NOW,
    });
    assert.deepEqual(archive, []);
    assert.equal(skipped[0].reason, 'recent');
  });

  it('archives an agent exactly at the window boundary', () => {
    const { archive } = classifyIdleArchiveCandidates([row({ id: 'bc-edge', lastActivityAt: hoursAgo(24) })], { now: NOW });
    assert.deepEqual(
      archive.map((r) => r.id),
      ['bc-edge'],
    );
  });

  it('uses the newer of lastActivityAt and updatedAt, so recent updatedAt keeps a stale-looking agent', () => {
    const { archive, skipped } = classifyIdleArchiveCandidates(
      [row({ id: 'bc-upd', lastActivityAt: hoursAgo(200), updatedAt: hoursAgo(1) })],
      { now: NOW },
    );
    assert.deepEqual(archive, []);
    assert.equal(skipped[0].reason, 'recent');
    assert.equal(agentActivityMs({ lastActivityAt: hoursAgo(200), updatedAt: hoursAgo(1) }), Date.parse(hoursAgo(1)));
  });

  it('never uses createdAt as activity: an old create with no activity field is skipped, not archived', () => {
    const { archive, skipped } = classifyIdleArchiveCandidates(
      [normalizeAgentPayload({ id: 'bc-created-only', status: 'IDLE', repoUrl: REPO, createdAt: hoursAgo(500) })],
      { now: NOW },
    );
    assert.deepEqual(archive, []);
    assert.deepEqual(skipped, [{ id: 'bc-created-only', reason: 'no-activity-timestamp' }]);
  });

  it('skips an agent with an unparseable activity timestamp', () => {
    const { skipped } = classifyIdleArchiveCandidates([row({ id: 'bc-bad', lastActivityAt: 'not-a-date' })], { now: NOW });
    assert.deepEqual(skipped, [{ id: 'bc-bad', reason: 'no-activity-timestamp' }]);
  });
});

describe('never archive agents marked busy on an issue', () => {
  it('skips an agent that is the launch agent of a busy issue, even when idle for days', () => {
    const busy = assessBusyIssues([{ number: 2834, agentIds: ['bc-busy'] }]);
    const { archive, skipped } = classifyIdleArchiveCandidates(
      [row({ id: 'bc-busy', lastActivityAt: hoursAgo(500) }), row({ id: 'bc-free', lastActivityAt: hoursAgo(500) })],
      { now: NOW, busyAgentIds: busy.protectedIds },
    );
    assert.deepEqual(
      archive.map((r) => r.id),
      ['bc-free'],
    );
    assert.deepEqual(skipped, [{ id: 'bc-busy', reason: 'busy-on-issue' }]);
  });

  it('never archives the excluded (current) agent', () => {
    const { archive, skipped } = classifyIdleArchiveCandidates([row({ id: 'bc-me', lastActivityAt: hoursAgo(500) })], {
      now: NOW,
      excludeBcId: 'bc-me',
    });
    assert.deepEqual(archive, []);
    assert.deepEqual(skipped, [{ id: 'bc-me', reason: 'excluded' }]);
  });

  it('reports a busy issue with no launch marker as unattributed, so --apply can refuse', () => {
    const out = assessBusyIssues([
      { number: 10, agentIds: [] },
      { number: 11, agentIds: ['bc-x'] },
    ]);
    assert.deepEqual(out.unattributed, [10]);
    assert.deepEqual([...out.protectedIds], ['bc-x']);
  });

  it('reads agent ids from engine launch markers and ignores other markers', () => {
    const ids = launchAgentIdsFromCommentBodies([
      '<!-- v2:launch run=run-1 agent=bc-aaa purpose=delivery stage=In progress -->',
      '<!-- v2:launch-pending agent=bc-bbb purpose=doorbell -->',
      '<!-- v2:aat-relaunch merge=abc reason=scope -->',
      'plain comment mentioning bc-ccc',
      null,
    ]);
    assert.deepEqual([...ids].sort(), ['bc-aaa', 'bc-bbb']);
  });
});

describe('normalizeAgentPayload', () => {
  it('maps list and GET fields, including both activity fields', () => {
    const out = normalizeAgentPayload({
      id: 'bc-1',
      name: 'ship #2834',
      status: 'IDLE',
      repos: [{ url: REPO }],
      lastActivityAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T01:00:00Z',
      createdAt: '2026-11-20T00:00:00Z',
    });
    assert.equal(out.id, 'bc-1');
    assert.equal(out.lastActivityAt, '2026-12-01T00:00:00Z');
    assert.equal(out.updatedAt, '2026-12-01T01:00:00Z');
  });
});

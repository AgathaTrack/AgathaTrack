'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyIdleArchiveCandidate,
  resolveActivityAtMs,
  normalizeRepoKey,
  agentMatchesRepo,
} = require('./lib/cursor_archive_idle_lib');
const { run } = require('./cursor_archive_idle_agents');

const NOW = Date.parse('2026-12-04T12:00:00.000Z');
const DAY = 24 * 3600 * 1000;

test('normalizeRepoKey accepts https and github.com forms', () => {
  assert.equal(normalizeRepoKey('https://github.com/AgathaTrack/AgathaTrack'), 'github.com/agathatrack/agathatrack');
  assert.equal(normalizeRepoKey('github.com/AgathaTrack/AgathaTrack.git'), 'github.com/agathatrack/agathatrack');
});

test('resolveActivityAtMs prefers lastMessageActivityAtMs over updatedAt', () => {
  const ms = NOW - 2 * DAY;
  assert.equal(
    resolveActivityAtMs({
      updatedAt: '2026-12-01T00:00:00.000Z',
      lastMessageActivityAtMs: ms,
    }),
    ms,
  );
});

test('classifyIdleArchiveCandidate enforces IDLE, idle window, repo, exclude bc', () => {
  const agent = {
    id: 'bc-a',
    status: 'IDLE',
    updatedAt: '2026-12-01T00:00:00.000Z',
    repos: [{ url: 'https://github.com/AgathaTrack/AgathaTrack' }],
  };
  const base = { now: NOW, idleMs: DAY, repoKey: 'github.com/agathatrack/agathatrack', excludeBc: 'bc-other' };
  assert.equal(classifyIdleArchiveCandidate(agent, base).eligible, true);
  assert.equal(classifyIdleArchiveCandidate({ ...agent, status: 'ACTIVE' }, base).reason, 'status-ACTIVE');
  assert.equal(classifyIdleArchiveCandidate({ ...agent, id: 'bc-other' }, base).reason, 'excluded-bc');
  assert.equal(
    classifyIdleArchiveCandidate(
      { ...agent, repos: [{ url: 'https://github.com/other/repo' }] },
      base,
    ).reason,
    'repo-mismatch',
  );
});

test('agentMatchesRepo uses repoUrl fallback', () => {
  assert.ok(agentMatchesRepo({ repoUrl: 'github.com/AgathaTrack/AgathaTrack' }, 'github.com/agathatrack/agathatrack'));
});

test('run dry-run archives nothing and lists eligible agents', async () => {
  const fetchFn = async (url, options) => {
    if (url.includes('/v1/agents?') && options.method === 'GET') {
      return {
        ok: true,
        async text() {
          return JSON.stringify({
            items: [{ id: 'bc-old', status: 'IDLE', updatedAt: '2026-12-01T00:00:00.000Z' }],
          });
        },
      };
    }
    if (url.endsWith('/v1/agents/bc-old') && options.method === 'GET') {
      return {
        ok: true,
        async text() {
          return JSON.stringify({
            id: 'bc-old',
            status: 'IDLE',
            name: 'Old agent',
            updatedAt: '2026-12-01T00:00:00.000Z',
            repos: [{ url: 'https://github.com/AgathaTrack/AgathaTrack' }],
          });
        },
      };
    }
    throw new Error(`unexpected fetch ${options.method} ${url}`);
  };
  const results = await run(
    { dryRun: true, apply: false, excludeBc: 'bc-self', idleHours: 24, repoKey: 'github.com/agathatrack/agathatrack' },
    { fetchFn, apiKey: 'key', now: NOW, getDelayMs: 0 },
  );
  assert.equal(results.candidates, 1);
  assert.equal(results.archived, 0);
  assert.match(results.lines[0], /^bc-old/);
});

test('run --apply posts archive for eligible agents', async () => {
  let archived = 0;
  const fetchFn = async (url, options) => {
    if (url.includes('/v1/agents?')) {
      return {
        ok: true,
        async text() {
          return JSON.stringify({ items: [{ id: 'bc-old', status: 'IDLE' }] });
        },
      };
    }
    if (url.endsWith('/v1/agents/bc-old') && options.method === 'GET') {
      return {
        ok: true,
        async text() {
          return JSON.stringify({
            id: 'bc-old',
            status: 'IDLE',
            updatedAt: '2026-12-01T00:00:00.000Z',
            repos: [{ url: 'https://github.com/AgathaTrack/AgathaTrack' }],
          });
        },
      };
    }
    if (url.endsWith('/archive') && options.method === 'POST') {
      archived += 1;
      return { ok: true, async text() { return JSON.stringify({ id: 'bc-old' }); } };
    }
    throw new Error(`unexpected ${options.method} ${url}`);
  };
  const results = await run(
    { apply: true, dryRun: false, excludeBc: 'bc-self', idleHours: 24, repoKey: 'github.com/agathatrack/agathatrack' },
    { fetchFn, apiKey: 'key', now: NOW, getDelayMs: 0 },
  );
  assert.equal(archived, 1);
  assert.equal(results.archived, 1);
});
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
const COMPLETE_VIEW = (over = {}) => ({
  complete: true,
  protectedIds: new Map(),
  unresolved: [],
  nonCursor: 0,
  issuesScanned: 0,
  ...over,
});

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
    { fetchFn, apiKey: 'key', now: NOW, getDelayMs: 0, readOwnership: async () => COMPLETE_VIEW() },
  );
  assert.equal(archived, 1);
  assert.equal(results.archived, 1);
});

function archiveFetch({ agents, posts }) {
  return async (url, options) => {
    const ok = (body) => ({ ok: true, async text() { return JSON.stringify(body); } });
    if (url.includes('/v1/agents?')) return ok({ items: agents.map((a) => ({ id: a.id })) });
    const m = url.match(/\/v1\/agents\/([^/]+)(\/archive)?$/);
    if (m && options.method === 'POST') {
      posts.push(m[1]);
      return ok({});
    }
    if (m && options.method === 'GET') return ok(agents.find((a) => a.id === m[1]));
    throw new Error(`unexpected ${options.method} ${url}`);
  };
}
const IDLE = (id, extra = {}) => ({
  id,
  status: 'IDLE',
  updatedAt: '2026-12-01T00:00:00.000Z',
  repos: [{ url: 'https://github.com/AgathaTrack/AgathaTrack' }],
  ...extra,
});
const OPTS = (apply) => ({ apply, dryRun: !apply, excludeBc: 'bc-self', idleHours: 24, repoKey: 'github.com/agathatrack/agathatrack' });
const DEPS = (fetchFn, readOwnership) => ({ fetchFn, apiKey: 'k', now: NOW, getDelayMs: 0, readOwnership });

test('dry-run makes zero archive POSTs, reports skip counts, and flags an incomplete scan', async () => {
  const posts = [];
  const agents = [IDLE('bc-free'), IDLE('bc-owned'), IDLE('bc-fresh', { updatedAt: '2026-12-04T11:00:00.000Z' })];
  const view = COMPLETE_VIEW({ protectedIds: new Map([['bc-owned', [5]]]) });
  const r = await run(OPTS(false), DEPS(archiveFetch({ agents, posts }), async () => view));
  assert.deepEqual(posts, []);
  assert.equal(r.candidates, 1);
  assert.deepEqual(r.skipped, { ineligible: 1, owned: 1 });
  assert.equal(r.ownershipComplete, true);
  const bad = await run(OPTS(false), DEPS(archiveFetch({ agents, posts }), async () => COMPLETE_VIEW({ complete: false, error: 'boom' })));
  assert.equal(bad.ownershipComplete, false);
  assert.deepEqual(posts, []);
});

test('apply archives an eligible unowned candidate and skips an owned one', async () => {
  const posts = [];
  const agents = [IDLE('bc-free'), IDLE('bc-owned')];
  const view = COMPLETE_VIEW({ protectedIds: new Map([['bc-owned', [5]]]) });
  const r = await run(OPTS(true), DEPS(archiveFetch({ agents, posts }), async () => view));
  assert.deepEqual(posts, ['bc-free']);
  assert.equal(r.archived, 1);
  assert.equal(r.skipped.owned, 1);
});

test('apply refuses before any write when ownership is incomplete or unresolved', async () => {
  for (const view of [
    COMPLETE_VIEW({ complete: false, error: 'rate limited' }),
    COMPLETE_VIEW({ unresolved: [{ issue: 9, reason: 'busy-without-owner' }] }),
  ]) {
    const posts = [];
    const r = await run(OPTS(true), DEPS(archiveFetch({ agents: [IDLE('bc-free')], posts }), async () => view));
    assert.deepEqual(posts, []);
    assert.ok(r.refused);
  }
});

test('apply rechecks ownership and eligibility before each POST and reports partial writes', async () => {
  const posts = [];
  const agents = [IDLE('bc-1'), IDLE('bc-2'), IDLE('bc-3')];
  let reads = 0;
  // Initial read and the first recheck are clean; bc-2 becomes owned on its recheck; the next refresh is incomplete.
  const readOwnership = async () => {
    reads += 1;
    if (reads <= 2) return COMPLETE_VIEW();
    if (reads === 3) return COMPLETE_VIEW({ protectedIds: new Map([['bc-2', [1]]]) });
    return COMPLETE_VIEW({ complete: false, error: 'GitHub 502' });
  };
  const r = await run(OPTS(true), DEPS(archiveFetch({ agents, posts }), readOwnership));
  assert.deepEqual(posts, ['bc-1']);
  assert.equal(r.archived, 1);
  assert.equal(r.skipped.owned, 1);
  assert.match(r.stopped, /ownership refresh incomplete/);
});

test('recheck skips an agent whose Cursor status changed after listing', async () => {
  const posts = [];
  const agents = [IDLE('bc-1')];
  const base = archiveFetch({ agents, posts });
  let gets = 0;
  const fetchFn = async (url, options) => {
    if (url.endsWith('/v1/agents/bc-1') && options.method === 'GET') {
      gets += 1;
      if (gets === 2) agents[0] = { ...agents[0], status: 'ACTIVE' };
    }
    return base(url, options);
  };
  const r = await run(OPTS(true), DEPS(fetchFn, async () => COMPLETE_VIEW()));
  assert.deepEqual(posts, []);
  assert.equal(r.skipped.ineligible, 1);
  assert.equal(r.candidates, 0);
});

test('activity timestamps: message tier beats generic and updatedAt in ISO or ms; newer within a tier; none skips', () => {
  const t = (iso) => Date.parse(iso);
  assert.equal(resolveActivityAtMs({ lastMessageActivityAt: '2026-12-03T00:00:00Z', lastActivityAtMs: t('2026-12-04T00:00:00Z'), updatedAt: '2026-12-04T10:00:00Z' }), t('2026-12-03T00:00:00Z'));
  assert.equal(resolveActivityAtMs({ lastActivityAt: '2026-12-02T00:00:00Z', updatedAtMs: t('2026-12-04T00:00:00Z') }), t('2026-12-02T00:00:00Z'));
  assert.equal(resolveActivityAtMs({ lastMessageActivityAt: '2026-12-01T00:00:00Z', lastMessageActivityAtMs: t('2026-12-02T00:00:00Z') }), t('2026-12-02T00:00:00Z'));
  assert.equal(resolveActivityAtMs({ lastMessageActivityAt: 'garbage', updatedAt: '2026-12-01T00:00:00Z' }), t('2026-12-01T00:00:00Z'));
  assert.equal(resolveActivityAtMs({ updatedAt: String(t('2026-12-01T00:00:00Z')) }), t('2026-12-01T00:00:00Z'));
  assert.equal(resolveActivityAtMs({ updatedAt: 'nope' }), null);
  assert.equal(classifyIdleArchiveCandidate({ id: 'bc-x', status: 'IDLE' }, { now: NOW, idleMs: DAY }).reason, 'no-activity-timestamp');
});


test('an unloadable pipeline config makes the ownership view incomplete and refuses apply', async () => {
  const posts = [];
  const deps = {
    fetchFn: archiveFetch({ agents: [IDLE('bc-free')], posts }),
    apiKey: 'k',
    now: NOW,
    getDelayMs: 0,
    githubGetJson: async () => [],
    loadConfigFn: () => {
      throw new Error('ENOENT pipeline-agents.json');
    },
  };
  const dry = await run(OPTS(false), deps);
  assert.equal(dry.ownershipComplete, false);
  const r = await run(OPTS(true), deps);
  assert.match(r.refused, /pipeline config/);
  assert.deepEqual(posts, []);
});

test('a failed recheck mid-batch stops with the writes already made and the reason', async () => {
  const posts = [];
  const agents = [IDLE('bc-1'), IDLE('bc-2')];
  const base = archiveFetch({ agents, posts });
  let gets2 = 0;
  const fetchFn = async (url, options) => {
    if (url.endsWith('/v1/agents/bc-2') && options.method === 'GET' && (gets2 += 1) === 2) throw new Error('Cursor down');
    return base(url, options);
  };
  const r = await run(OPTS(true), DEPS(fetchFn, async () => COMPLETE_VIEW()));
  assert.deepEqual(posts, ['bc-1']);
  assert.equal(r.archived, 1);
  assert.match(r.stopped, /bc-2/);
});

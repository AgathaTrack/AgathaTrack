'use strict';

/**
 * End-to-end checks for scripts/cursor_archive_idle_agents.js with the Cursor and GitHub APIs mocked
 * in a preloaded fetch. Covers: dry-run by default, --apply refused without a busy check, --apply
 * refused for a busy issue with no agent marker, and only eligible agents archived otherwise.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, 'cursor_archive_idle_agents.js');
const HOUR = 3_600_000;
const hoursAgo = (h) => new Date(Date.now() - h * HOUR).toISOString();
const REPO = 'https://github.com/AgathaTrack/AgathaTrack';

const AGENTS = [
  { id: 'bc-old', name: 'old', status: 'IDLE', repoUrl: REPO, lastActivityAt: hoursAgo(72) },
  { id: 'bc-recent', name: 'recent', status: 'IDLE', repoUrl: REPO, lastActivityAt: hoursAgo(2) },
  { id: 'bc-busy', name: 'busy on #2834', status: 'IDLE', repoUrl: REPO, lastActivityAt: hoursAgo(300) },
  { id: 'bc-running', name: 'running', status: 'RUNNING', repoUrl: REPO, lastActivityAt: hoursAgo(300) },
  { id: 'bc-no-ts', name: 'no timestamp', status: 'IDLE', repoUrl: REPO, createdAt: hoursAgo(300) },
  { id: 'bc-other-repo', name: 'other', status: 'IDLE', repoUrl: 'https://github.com/other/other', lastActivityAt: hoursAgo(300) },
];

/** Preloaded into the child process: routes fetch to fixtures and logs archive calls to stdout. */
const PRELOAD = `
const fixture = JSON.parse(process.env.ARCHIVE_FIXTURE);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
global.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  if (u.hostname === 'api.cursor.com') {
    if (u.pathname === '/v1/agents' && (opts.method || 'GET') === 'GET') return json({ agents: fixture.agents });
    const archive = u.pathname.match(/^\\/v1\\/agents\\/([^/]+)\\/archive$/);
    if (archive && opts.method === 'POST') { console.log('ARCHIVE_CALL ' + decodeURIComponent(archive[1])); return json({ ok: true }); }
    return json({ error: 'unmocked ' + u.pathname }, 404);
  }
  if (u.hostname === 'api.github.com') {
    if (u.pathname.endsWith('/issues')) return json(fixture.busyIssues || []);
    const comments = u.pathname.match(/\\/issues\\/(\\d+)\\/comments$/);
    if (comments) return json((fixture.comments || {})[comments[1]] || []);
  }
  return json({ error: 'unmocked ' + url }, 500);
};
`;

function runScript(args, { fixture, githubToken }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-idle-test-'));
  const preload = path.join(dir, 'preload.js');
  fs.writeFileSync(preload, PRELOAD);
  const env = {
    ...process.env,
    CURSOR_API_KEY: 'test-cursor-key',
    ARCHIVE_FIXTURE: JSON.stringify(fixture),
    GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack',
  };
  delete env.GITHUB_TOKEN;
  delete env.GH_TOKEN;
  if (githubToken) env.GITHUB_TOKEN = githubToken;
  const res = spawnSync(process.execPath, ['--require', preload, SCRIPT, ...args], { env, encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  const archived = res.stdout.split('\n').filter((l) => l.startsWith('ARCHIVE_CALL ')).map((l) => l.slice('ARCHIVE_CALL '.length));
  // The summary is the first top-level object (closes with a column-0 brace); apply results follow it.
  const lines = res.stdout.split('\n');
  const end = lines.indexOf('}');
  const summary = end >= 0 ? JSON.parse(lines.slice(0, end + 1).join('\n')) : null;
  return { status: res.status, stderr: res.stderr, archived, summary };
}

describe('cursor_archive_idle_agents CLI', () => {
  it('dry-run is the default: archives nothing even when eligible agents exist', () => {
    const out = runScript([], { fixture: { agents: AGENTS } });
    assert.equal(out.status, 0);
    assert.deepEqual(out.archived, []);
    assert.equal(out.summary.mode, 'dry-run');
    assert.equal(out.summary.apply_allowed, false);
    assert.deepEqual(out.summary.agents.map((a) => a.id), ['bc-old', 'bc-busy']);
  });

  it('--apply is refused when the busy check cannot run (no GitHub token)', () => {
    const out = runScript(['--apply'], { fixture: { agents: AGENTS } });
    assert.equal(out.status, 2);
    assert.deepEqual(out.archived, []);
    assert.equal(out.summary.busy_check.status, 'unavailable');
    assert.match(out.stderr, /busy check unavailable/);
  });

  it('--apply is refused when a busy issue names no agent', () => {
    const out = runScript(['--apply'], {
      githubToken: 't',
      fixture: { agents: AGENTS, busyIssues: [{ number: 2834 }], comments: { 2834: [] } },
    });
    assert.equal(out.status, 2);
    assert.deepEqual(out.archived, []);
    assert.match(out.stderr, /no engine launch marker: 2834/);
  });

  it('--apply archives only idle, unprotected agents: never recent, busy, running, or timestampless', () => {
    const out = runScript(['--apply'], {
      githubToken: 't',
      fixture: {
        agents: AGENTS,
        busyIssues: [{ number: 2834 }],
        comments: { 2834: [{ body: '<!-- v2:launch run=r1 agent=bc-busy purpose=delivery stage=In progress -->' }] },
      },
    });
    assert.equal(out.status, 0);
    assert.deepEqual(out.archived, ['bc-old']);
    assert.equal(out.summary.busy_check.status, 'ok');
    assert.equal(out.summary.apply_allowed, true);
    assert.equal(out.summary.skipped_by_reason.recent, 1);
    assert.equal(out.summary.skipped_by_reason['busy-on-issue'], 1);
    assert.equal(out.summary.skipped_by_reason['status:RUNNING'], 1);
    assert.equal(out.summary.skipped_by_reason['no-activity-timestamp'], 1);
  });

  it('--exclude-bc keeps the current agent even when it is idle', () => {
    const out = runScript(['--apply', '--exclude-bc', 'bc-old'], {
      githubToken: 't',
      fixture: { agents: AGENTS, busyIssues: [], comments: {} },
    });
    assert.equal(out.status, 0);
    assert.deepEqual(out.archived, ['bc-busy']);
  });
});

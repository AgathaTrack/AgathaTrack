import { v4 as uuidv4 } from 'uuid';

import { drainSupportOutbox } from '../../lib/support/outbox/drain.js';
import { redactGithubSupportIssue } from '../../lib/support/outbox/githubApi.js';
import { processSupportOutboxRow } from '../../lib/support/outbox/processRow.js';
import { resetSupportGithubRepoGateCacheForTests } from '../../lib/support/outbox/repoGate.js';

const realFetch = global.fetch;

function response(status, body = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function redactFetch({ patch = 200, label = 200 }) {
  return jest.fn(async (url, init) => {
    if (init?.method === 'PATCH') return response(patch);
    if (String(url).endsWith('/labels')) return response(label);
    return response(500);
  });
}

function redactRow(attempts = 0) {
  return {
    id: uuidv4(),
    ticket_id: null,
    kind: 'github_issue_delete',
    github_issue_number: 7,
    status: 'pending',
    attempts,
  };
}

beforeEach(() => {
  resetSupportGithubRepoGateCacheForTests();
  process.env.SUPPORT_GITHUB_REPO = 'AgathaTrack/AgathaTrackPrivate';
  process.env.SUPPORT_GITHUB_TOKEN = 'test-token';
});

afterEach(() => {
  global.fetch = realFetch;
  delete process.env.SUPPORT_GITHUB_REPO;
  delete process.env.SUPPORT_GITHUB_TOKEN;
});

describe('support redaction is never abandoned', () => {
  it.each([401, 403, 404, 422, 500])('reschedules the row when GitHub answers %i', async (status) => {
    global.fetch = redactFetch({ patch: status });
    const pool = { query: jest.fn(async () => ({ rowCount: 1 })) };

    await processSupportOutboxRow(pool, redactRow(20));

    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toContain(`status = 'failed'`);
    expect(params[1]).toBe(21);
    const delay = params[2].getTime() - Date.now();
    expect(delay).toBeGreaterThan(0);
    expect(delay).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    expect(params[3]).toBe(`github patch HTTP ${status}`);
  });

  it('reschedules the row when the repo setting is missing', async () => {
    delete process.env.SUPPORT_GITHUB_REPO;
    global.fetch = jest.fn();
    const pool = { query: jest.fn(async () => ({ rowCount: 1 })) };

    await processSupportOutboxRow(pool, redactRow());

    expect(global.fetch).not.toHaveBeenCalled();
    const params = pool.query.mock.calls[0][1];
    expect(params[2].getTime()).toBeLessThan(Date.parse('2099-01-01T00:00:00Z'));
    expect(params[3]).toBe('github repo not configured');
  });

  it.each([403, 404, 422])('is not done until the redacted label is applied (label HTTP %i)', async (label) => {
    global.fetch = redactFetch({ label });
    expect(await redactGithubSupportIssue(7)).toEqual({
      ok: false,
      message: `github label HTTP ${label}`,
      status: label,
    });
  });

  it('treats an issue already deleted on GitHub as done', async () => {
    global.fetch = redactFetch({ patch: 410 });
    expect(await redactGithubSupportIssue(7)).toEqual({ ok: true });
  });

  it('treats label 410 after a successful patch as done', async () => {
    global.fetch = redactFetch({ patch: 200, label: 410 });
    expect(await redactGithubSupportIssue(7)).toEqual({ ok: true });
  });

  it('drain revives parked redaction rows and ignores their attempt limit', async () => {
    delete process.env.SUPPORT_GITHUB_REPO;
    const pool = { query: jest.fn(async () => ({ rowCount: 0, rows: [] })) };

    await drainSupportOutbox(pool);

    const statements = pool.query.mock.calls.map((call) => String(call[0]));
    const revive = statements.findIndex((sql) => sql.includes('2099-01-01'));
    const select = statements.findIndex((sql) => sql.includes('SELECT id, ticket_id'));
    expect(revive).toBeGreaterThanOrEqual(0);
    expect(select).toBeGreaterThan(revive);
    expect(statements[revive]).toContain(`kind = 'github_issue_delete'`);
    expect(statements[select]).toContain(`kind = 'github_issue_delete' OR attempts < $2`);
  });
});

'use strict';

const { buildReviewLaunchKey } = require('../lib/pr_review_request_lib');

const ENV = {
  GITHUB_REPOSITORY: 'o/r',
  GITHUB_TOKEN: 'actions-token',
  OWNER_COPILOT_REQUEST_TOKEN: 'owner-token',
  EXECUTE_PLAN_BOT_TOKEN: 'bot-token',
  CURSOR_API_KEY: 'cursor-key',
  PR_REVIEW_WAIT_MIN: '0.001',
  PR_REVIEW_POLL_SEC: '0.01',
};

function pullFixture(overrides = {}) {
  return {
    number: 7,
    state: 'open',
    draft: false,
    html_url: 'https://github.com/o/r/pull/7',
    user: { login: 'pawpet-bot' },
    base: { ref: 'main', repo: { full_name: 'o/r' } },
    head: { ref: 'cursor/x-44e7', sha: 'abc123', repo: { full_name: 'o/r' } },
    requested_reviewers: [],
    ...overrides,
  };
}

function botStateComment(stateObj, id = 5) {
  return {
    id,
    user: { login: 'github-actions[bot]' },
    body: `<!-- pr-review-request: ${JSON.stringify(stateObj)} -->\n**Automated review:** stub`,
  };
}

/**
 * @param {object} opts
 * @param {object} [opts.cursor] Agent API mocks: listPages, agentDetails Map id→detail, runStatus Map "id/run"→status or fn
 */
function installFetch({
  pull = pullFixture(),
  copilotStartsAfter = Infinity,
  closeAfter = Infinity,
  issueComments = [],
  cursor = {},
} = {}) {
  const calls = [];
  let eventPolls = 0;
  let pullPolls = 0;
  const listPages = cursor.listPages ?? null;
  const agentDetails = cursor.agentDetails ?? new Map();
  const runStatuses = cursor.runStatuses ?? new Map();
  const defaultRunStatus = cursor.defaultRunStatus ?? 'RUNNING';
  const launchPost = cursor.launchPost ?? {
    agent: { id: 'a1', url: 'https://cursor.com/agents/a1' },
    run: { id: 'r1' },
  };

  const prevAuditAttempts = process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
  const prevAuditDelay = process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
  process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = '2';
  process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = '0';
  const original = global.fetch;

  global.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    const { hostname, pathname, searchParams } = new URL(url);
    const path = pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    const auth = init.headers?.Authorization;
    calls.push({ method, hostname, path, body, auth, search: searchParams.toString() });
    const json = (data, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => data,
      text: async () => JSON.stringify(data),
    });

    if (hostname === 'api.cursor.com') {
      if (method === 'POST' && path === '/v1/agents') {
        return json(launchPost);
      }
      if (method === 'GET' && path === '/v1/agents') {
        if (listPages) {
          const reqCursor = searchParams.get('cursor');
          let page;
          if (!reqCursor) {
            page = listPages[0] ?? { items: [] };
          } else {
            const pageIndex = listPages.findIndex((_, i) => i > 0 && listPages[i - 1]?.nextCursor === reqCursor);
            page = pageIndex >= 0 ? listPages[pageIndex] : { items: [] };
          }
          return json({ items: page.items || [], nextCursor: page.nextCursor ?? null });
        }
        return json({ items: [], nextCursor: null });
      }
      const detailMatch = path.match(/^\/v1\/agents\/([^/]+)$/);
      if (method === 'GET' && detailMatch) {
        const agentId = detailMatch[1];
        if (agentDetails.has(agentId)) {
          return json(agentDetails.get(agentId));
        }
        if (agentId === 'a1') {
          return json({ id: 'a1', originalModelName: 'composer-2.5' });
        }
        return json({}, 404);
      }
      const runMatch = path.match(/^\/v1\/agents\/([^/]+)\/runs\/([^/]+)$/);
      if (method === 'GET' && runMatch) {
        const key = `${runMatch[1]}/${runMatch[2]}`;
        if (runStatuses.has(key)) {
          const entry = runStatuses.get(key);
          if (typeof entry === 'object' && entry != null && 'httpStatus' in entry) {
            return json(entry.body ?? {}, entry.httpStatus);
          }
          return json({ id: runMatch[2], status: entry });
        }
        return json({ id: runMatch[2], status: defaultRunStatus });
      }
      return json({});
    }
    if (method === 'GET' && path === '/repos/o/r/pulls/7') {
      pullPolls += 1;
      return json(pullPolls > closeAfter ? { ...pull, state: 'closed' } : pull);
    }
    if (method === 'GET' && path === '/user') return json({ login: 'pawpet-bot' });
    if (method === 'GET' && path === '/repos/o/r/issues/7/events') {
      eventPolls += 1;
      return json(eventPolls > copilotStartsAfter ? [{ event: 'copilot_work_started' }] : []);
    }
    if (method === 'GET' && path === '/repos/o/r/issues/7/comments') return json(issueComments);
    if (method === 'GET' && path.startsWith('/repos/o/r/issues/7/')) return json([]);
    if (method === 'GET' && path.startsWith('/repos/o/r/pulls/7/')) return json([]);
    if (method === 'GET') return json([]);
    if (method === 'POST' && path === '/repos/o/r/issues/7/comments') return json({ id: 99 }, 201);
    if (method === 'PATCH' && /\/issues\/comments\/\d+$/.test(path)) return json({ id: 5 }, 200);
    return json({}, 200);
  };

  return {
    calls,
    restore: () => {
      global.fetch = original;
      if (prevAuditAttempts === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS;
      else process.env.CURSOR_LAUNCH_AUDIT_ATTEMPTS = prevAuditAttempts;
      if (prevAuditDelay === undefined) delete process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS;
      else process.env.CURSOR_LAUNCH_AUDIT_DELAY_MS = prevAuditDelay;
    },
  };
}

function stateBodies(calls) {
  return calls
    .filter(
      (c) =>
        (c.path.endsWith('/issues/7/comments') && c.method === 'POST') ||
        (c.path.includes('/issues/comments/') && c.method === 'PATCH'),
    )
    .map((c) => JSON.parse(c.body.body.match(/<!-- pr-review-request: (.*) -->/)[1]));
}

function stateWrites(calls) {
  return stateBodies(calls).map((state) => state.state);
}

function launches(calls) {
  return calls.filter((c) => c.hostname === 'api.cursor.com' && c.method === 'POST');
}

function cursorPosts(calls) {
  return calls.filter((c) => c.hostname === 'api.cursor.com' && c.method === 'POST');
}

function withExitCodeRestore(fn) {
  const prev = process.exitCode;
  process.exitCode = undefined;
  return Promise.resolve(fn()).finally(() => {
    process.exitCode = prev;
  });
}

function intentMarker(overrides = {}) {
  return botStateComment({
    state: 'cursor-launch-intent',
    launch_key: buildReviewLaunchKey(7),
    intent_at: '2026-12-14T00:00:00Z',
    head_sha: 'abc123',
    agent_id: 'a1',
    run_id: 'r1',
    ...overrides,
  });
}

module.exports = {
  ENV,
  pullFixture,
  botStateComment,
  installFetch,
  stateBodies,
  stateWrites,
  launches,
  cursorPosts,
  withExitCodeRestore,
  intentMarker,
};
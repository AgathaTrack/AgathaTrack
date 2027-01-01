'use strict';

const ENV = {
  GITHUB_REPOSITORY: 'o/r',
  GITHUB_TOKEN: 'actions-token',
  OWNER_COPILOT_REQUEST_TOKEN: 'owner-token',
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
 * @param {boolean} [opts.refuseRequest] GitHub refuses the Copilot request (HTTP 422)
 * @param {boolean} [opts.refuseWithdrawal] GitHub refuses to withdraw a review request (HTTP 403)
 * @param {object[]} [opts.events] issue events present from the first poll
 */
function installFetch({
  pull = pullFixture(),
  copilotStartsAfter = Infinity,
  closeAfter = Infinity,
  issueComments = [],
  reviews = [],
  refuseRequest = false,
  refuseWithdrawal = false,
  events = [],
} = {}) {
  const calls = [];
  let eventPolls = 0;
  let pullPolls = 0;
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

    if (method === 'GET' && path === '/repos/o/r/pulls/7') {
      pullPolls += 1;
      return json(pullPolls > closeAfter ? { ...pull, state: 'closed' } : pull);
    }
    if (method === 'GET' && path === '/repos/o/r/issues/7/events') {
      eventPolls += 1;
      return json(eventPolls > copilotStartsAfter ? [...events, { event: 'copilot_work_started' }] : events);
    }
    if (method === 'GET' && path === '/repos/o/r/issues/7/comments') return json(issueComments);
    if (method === 'GET' && path.startsWith('/repos/o/r/issues/7/')) return json([]);
    if (method === 'GET' && path === '/repos/o/r/pulls/7/reviews') return json(reviews);
    if (method === 'POST' && path.endsWith('/requested_reviewers') && refuseRequest) return json({ message: 'refused' }, 422);
    if (method === 'DELETE' && path.endsWith('/requested_reviewers') && refuseWithdrawal) return json({ message: 'refused' }, 403);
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

function withExitCodeRestore(fn) {
  const prev = process.exitCode;
  process.exitCode = undefined;
  return Promise.resolve(fn()).finally(() => {
    process.exitCode = prev;
  });
}

module.exports = {
  ENV,
  pullFixture,
  botStateComment,
  installFetch,
  stateBodies,
  stateWrites,
  withExitCodeRestore,
};
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listUnlinkedOpenPipelinePrs } = require('./pipeline_unlinked_open_prs');

test('listUnlinkedOpenPipelinePrs returns open pipeline PRs mentioned without Refs', async () => {
  const calls = [];
  const comments = [{ body: 'Spin-off PR https://github.com/o/r/pull/88 — no Refs on the PR itself.' }];
  const out = await listUnlinkedOpenPipelinePrs({
    owner: 'o',
    repo: 'r',
    issueNumber: 7,
    token: 't',
    comments,
    timeline: [],
    restFn: async (method, path) => {
      calls.push(path);
      if (path.endsWith('/pulls/88')) {
        return {
          state: 'open',
          user: { login: 'pawpet-bot' },
          title: 'docs snag',
          body: 'inventory only',
        };
      }
      return null;
    },
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].number, 88);
  assert.match(calls[0], /pulls\/88/);
});

test('listUnlinkedOpenPipelinePrs includes timeline cross-referenced PRs', async () => {
  const timeline = [
    {
      event: 'cross-referenced',
      source: {
        issue: {
          number: 91,
          pull_request: {},
          repository: { name: 'r', owner: { login: 'o' } },
        },
      },
    },
  ];
  const out = await listUnlinkedOpenPipelinePrs({
    owner: 'o',
    repo: 'r',
    issueNumber: 7,
    token: 't',
    comments: [],
    timeline,
    restFn: async (_method, path) => {
      if (path.endsWith('/pulls/91')) {
        return { state: 'open', user: { login: 'pawpet-bot' }, title: 'spin', body: 'no link keyword' };
      }
      return null;
    },
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].number, 91);
});

test('listUnlinkedOpenPipelinePrs skips PRs that Refs the issue', async () => {
  const comments = [{ body: 'See #55' }];
  const out = await listUnlinkedOpenPipelinePrs({
    owner: 'o',
    repo: 'r',
    issueNumber: 7,
    token: 't',
    comments,
    timeline: [],
    restFn: async () => ({
      state: 'open',
      user: { login: 'pawpet-claude' },
      title: 'x',
      body: 'Refs #7',
    }),
  });
  assert.equal(out.length, 0);
});
test('listUnlinkedOpenPipelinePrs reports each PR base', async () => {
  const comments = [{ body: 'https://github.com/o/r/pull/88' }];
  const out = await listUnlinkedOpenPipelinePrs({
    owner: 'o',
    repo: 'r',
    issueNumber: 7,
    token: 't',
    comments,
    timeline: [],
    restFn: async () => ({ state: 'open', user: { login: 'pawpet-bot' }, title: 't', body: 'b', base: { ref: 'main' } }),
  });
  assert.deepEqual(out, [{ number: 88, author: 'pawpet-bot', base: 'main' }]);
});

test('listUnlinkedOpenPipelinePrs skips a failed fetch by default and throws when strict', async () => {
  const args = {
    owner: 'o',
    repo: 'r',
    issueNumber: 7,
    token: 't',
    comments: [{ body: 'https://github.com/o/r/pull/88' }],
    timeline: [],
    restFn: async () => {
      throw new Error('boom');
    },
  };
  assert.deepEqual(await listUnlinkedOpenPipelinePrs(args), []);
  await assert.rejects(listUnlinkedOpenPipelinePrs({ ...args, strict: true }), /unlinked-pr-lookup-failed: PR #88: boom/);
});

test('auto-babysit fallback finds only labeled unlinked PRs into main', async () => {
  const repository = { full_name: 'o/r' };
  const pulls = await listUnlinkedOpenPipelinePrs({
    owner: 'o',
    repo: 'r',
    issueNumber: 7,
    token: 't',
    comments: [{ body: 'Spin-offs https://github.com/o/r/pull/88 and https://github.com/o/r/pull/89' }],
    timeline: [],
    autoBabysitOnly: true,
    restFn: async (_method, path) => ({
      state: 'open',
      user: { login: 'pawpet-bot' },
      head: { repo: repository },
      base: { ref: 'main', repo: repository },
      labels: path.endsWith('/88') ? [{ name: 'auto-babysit+' }] : [],
    }),
  });
  assert.deepEqual(pulls.map((pr) => pr.number), [88]);
});

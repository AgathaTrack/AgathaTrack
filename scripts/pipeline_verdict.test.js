'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { main, buildDoneComment } = require('./pipeline_verdict');
const { bodySha } = require('./issue_pipeline_v2_hash');

const env = {
  GITHUB_REPOSITORY: 'AgathaTrack/AgathaTrack',
  PIPELINE_ISSUE: '3134',
  PIPELINE_AGENT_ID: 'cursor-a',
  PIPELINE_RUN_NONCE: 'abcd',
  GH_TOKEN: 'agent-token',
  GITHUB_TOKEN: 'fallback-token',
};

test('a wrong-account token cannot post a review verdict or edit the issue', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([new URL(url).pathname, options.method]);
    return Response.json({ login: 'KanopeeKa' });
  });
  await assert.rejects(main(['review', 'up', '--hash', 'example'], env), /must use GitHub account pawpet-bot/);
  await assert.rejects(main(['edit', '--from', 'example', '--file', 'unused'], env), /must use GitHub account pawpet-bot/);
  assert.deepEqual(requests, [['/user', 'GET'], ['/user', 'GET']]);
});

test('the verified GH_TOKEN is also used to post the review verdict', async (t) => {
  const body = 'Issue body';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    requests.push([path, options]);
    assert.equal(options.headers.Authorization, 'Bearer agent-token');
    if (path.endsWith('/comments') && options.method === 'GET') return Response.json([]);
    return Response.json(path === '/user' ? { login: 'Pawpet-Bot' } : { body });
  });
  await main(['review', 'up', '--hash', bodySha(body)], env);
  assert.deepEqual(requests.map(([, request]) => request.method), ['GET', 'GET', 'GET', 'POST']);
  assert.match(JSON.parse(requests[3][1].body).body, /kind=review .*value=up/);
});

// PIPE-V2-D-REV3-013 (#3136): a run records one verdict; the CLI refuses a second and fails closed.
function verdictServer(t, { comments = () => [] } = {}) {
  const posted = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/user') return Response.json({ login: 'pawpet-bot' });
    if (pathname.endsWith('/comments') && options.method === 'GET') {
      const page = comments(Number(searchParams.get('page')));
      return page instanceof Response ? page : Response.json(page);
    }
    if (options.method === 'POST') {
      posted.push(JSON.parse(options.body).body);
      return Response.json({ id: posted.length });
    }
    return Response.json({ body: 'Issue body' });
  });
  return posted;
}

const priorDone = (nonce, value) => ({
  id: 1, user: { login: 'pawpet-bot' }, body: buildDoneComment({ agentId: 'cursor-a', nonce, value }),
});

test('the first verdict of a run is posted; another run\'s verdict does not block it', async (t) => {
  const posted = verdictServer(t, { comments: () => [priorDone('ef01', 'handoff')] });
  await main(['done', 'complete', '--pr', '3156'], env);
  assert.equal(posted.length, 1);
  assert.match(posted[0], /nonce=abcd kind=done value=complete/);
});

test('a second verdict from the same run is refused with an actionable message and nothing posted', async (t) => {
  const posted = verdictServer(t, { comments: () => [priorDone('ABCD', 'handoff')] });
  await assert.rejects(
    main(['done', 'complete', '--pr', '3156'], env),
    /this run already recorded `done handoff`; a run records one verdict, so stop here/,
  );
  await assert.rejects(main(['review', 'up', '--hash', bodySha('Issue body')], env), /already recorded `done handoff`/);
  assert.deepEqual(posted, []);
});

test('a failed or truncated comment lookup refuses the verdict and says to retry', async (t) => {
  let posted = verdictServer(t, { comments: () => new Response('boom', { status: 502 }) });
  await assert.rejects(main(['done', 'complete'], env), /could not check whether this run already recorded a verdict.*retry/);
  assert.deepEqual(posted, []);
  t.mock.restoreAll();
  const full = Array.from({ length: 100 }, (_, i) => ({ id: i, user: { login: 'someone' }, body: 'hi' }));
  posted = verdictServer(t, { comments: () => full });
  await assert.rejects(main(['done', 'complete'], env), /more than 5000 comments.*retry/);
  assert.deepEqual(posted, []);
  t.mock.restoreAll();
  posted = verdictServer(t, { comments: (page) => (page <= 50 ? full : []) });
  await main(['done', 'complete'], env);
  assert.equal(posted.length, 1, 'exactly 5,000 comments is not truncated');
});

test('the completion marker carries the delivery PR as pr= (PIPE-V2-D-3106-002)', () => {
  const marker = buildDoneComment({ agentId: 'cursor-a', nonce: 'abcd', value: 'complete', pr: 3156 }).split('\n')[0];
  assert.match(marker, / kind=done value=complete pr=3156 -->$/);
  const bare = buildDoneComment({ agentId: 'cursor-a', nonce: 'abcd', value: 'handoff' }).split('\n')[0];
  assert.doesNotMatch(bare, /pr=/);
});


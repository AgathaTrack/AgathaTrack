'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { main } = require('./pipeline_verdict');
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
    return Response.json(path === '/user' ? { login: 'Pawpet-Bot' } : { body });
  });
  await main(['review', 'up', '--hash', bodySha(body)], env);
  assert.deepEqual(requests.map(([, request]) => request.method), ['GET', 'GET', 'POST']);
  assert.match(JSON.parse(requests[2][1].body).body, /kind=review .*value=up/);
});

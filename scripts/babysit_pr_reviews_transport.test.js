'use strict';

/**
 * babysit_pr_reviews.js reads review threads through GraphQL first. Only the Claude Code refusal of
 * GraphQL switches to the CCR review-thread route; every other failure must stay an error.
 * The `gh` here is a stand-in with a route table and a GraphQL mode: refuse | data | error.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, 'babysit_pr_reviews.js');
const SLUG = 'AgathaTrack/AgathaTrack';
const PR = 5;
const SHA = 'a'.repeat(40);

const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync(process.env.FAKE_GH_CONFIG, 'utf8'));
const args = process.argv.slice(2);
fs.appendFileSync(cfg.log, args.join(' ') + '\\n');
if (args[0] === '--version') {
  process.stdout.write('gh version 0.0.0\\n');
  process.exit(0);
}
if (args[0] === 'api' && args[1] === 'graphql') {
  if (cfg.graphql === 'refuse') {
    process.stderr.write('gh: GitHub GraphQL is not available from Claude Code sessions (HTTP 403)\\n');
    process.exit(1);
  }
  if (cfg.graphql === 'error') {
    process.stderr.write('gh: HTTP 500: upstream failure (HTTP 500)\\n');
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(cfg.graphqlData));
  process.exit(0);
}
const jqAt = args.indexOf('--jq');
const key = (jqAt >= 0 ? args.slice(0, jqAt) : args).join(' ');
if (!(key in cfg.routes)) {
  process.stderr.write('unrecorded: ' + key + '\\n');
  process.exit(1);
}
process.stdout.write(JSON.stringify(cfg.routes[key]));
`;

const COMMENT = {
  id: 101,
  user: { login: 'copilot-pull-request-reviewer[bot]' },
  body: 'Consider a guard here.',
  path: 'lib/a.js',
  line: 3,
  html_url: `https://github.com/${SLUG}/pull/${PR}#discussion_r101`,
  created_at: '2026-12-01T00:01:00Z',
  in_reply_to_id: undefined,
};

function routesFor({ threads = [{ resolved: false, comment_ids: [101] }], comments = [COMMENT] } = {}) {
  const repo = `repos/${SLUG}`;
  return {
    [`api ${repo}/pulls/${PR}`]: {
      number: PR,
      state: 'open',
      draft: false,
      merged: false,
      html_url: `https://github.com/${SLUG}/pull/${PR}`,
      base: { ref: 'main' },
      head: { ref: 'feature', sha: SHA },
      labels: [],
      updated_at: '2026-12-01T00:00:00Z',
      title: 'PR',
      body: '',
      mergeable: true,
    },
    [`api --paginate --slurp ${repo}/pulls/${PR}/reviews`]: [[]],
    [`api --paginate --slurp ${repo}/pulls/${PR}/comments`]: [comments],
    [`api --paginate --slurp ${repo}/issues/${PR}/comments`]: [[]],
    [`api ${repo}/pulls/${PR}/ccr/review_threads`]: threads,
  };
}

function setup({ graphql, graphqlData = null, routes = routesFor() }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'babysit-threads-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const log = path.join(dir, 'gh.log');
  fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ graphql, graphqlData, routes, log }));
  const run = () =>
    spawnSync(process.execPath, [SCRIPT, 'collect', '--pr', String(PR)], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        GITHUB_REPOSITORY: SLUG,
        FAKE_GH_CONFIG: config,
      },
    });
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : []);
  return { run, calls, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const graphqlThread = (isResolved) => ({
  isResolved,
  comments: {
    nodes: [
      {
        author: { login: 'copilot-pull-request-reviewer' },
        body: 'Consider a guard here.',
        path: 'lib/a.js',
        line: 3,
        url: `https://github.com/${SLUG}/pull/${PR}#discussion_r101`,
      },
    ],
  },
});
const graphqlData = (nodes) => ({
  data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } },
});

test('GraphQL refused by the CCR session: unresolved threads come from the CCR route and the REST comments', () => {
  const env = setup({ graphql: 'refuse' });
  try {
    const result = env.run();
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.threads.length, 1);
    assert.equal(report.threads[0].isResolved, false);
    assert.equal(report.threads[0].path, 'lib/a.js');
    assert.ok(env.calls().some((line) => line.includes(`repos/${SLUG}/pulls/${PR}/ccr/review_threads`)));
  } finally {
    env.cleanup();
  }
});

test('GraphQL refused and the CCR thread list is empty while a review comment exists: error, never "no threads"', () => {
  const env = setup({ graphql: 'refuse', routes: routesFor({ threads: [] }) });
  try {
    const result = env.run();
    assert.equal(result.status, 1, result.stdout);
    assert.equal(result.stdout.trim(), '');
    assert.match(result.stderr, /belong to no CCR thread/);
  } finally {
    env.cleanup();
  }
});

test('GraphQL answers: threads come from GraphQL and the CCR route is not read', () => {
  const env = setup({ graphql: 'data', graphqlData: graphqlData([graphqlThread(false), graphqlThread(true)]) });
  try {
    const result = env.run();
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.threads.length, 1, 'resolved threads are not reported');
    assert.equal(env.calls().some((line) => line.includes('ccr/review_threads')), false);
  } finally {
    env.cleanup();
  }
});

test('GraphQL fails for another reason: error, and no CCR fallback', () => {
  const env = setup({ graphql: 'error' });
  try {
    const result = env.run();
    assert.equal(result.status, 1, result.stdout);
    assert.equal(result.stdout.trim(), '');
    assert.match(result.stderr, /HTTP 500/);
    assert.equal(env.calls().some((line) => line.includes('ccr/review_threads')), false);
  } finally {
    env.cleanup();
  }
});

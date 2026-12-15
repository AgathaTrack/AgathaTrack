#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildContext, run } = require('./pr_review_request');
const { buildReviewLaunchKey } = require('./lib/pr_review_request_lib');
const {
  ENV,
  botStateComment,
  installFetch,
  stateBodies,
  stateWrites,
  cursorPosts,
  withExitCodeRestore,
  intentMarker,
} = require('./test/pr_review_request_test_harness');

function reviewAgentDetail({ prNumber = 7, repoSlug = 'o/r', agentId = 'recovered' } = {}) {
  return {
    id: agentId,
    url: `https://cursor.com/agents/${agentId}`,
    repos: [{ url: `https://github.com/${repoSlug}` }],
    prompt: { text: `Review pull request #${prNumber} for ${repoSlug}` },
    run: { id: 'run-recovered' },
  };
}

test('restart cursor-launch-intent reconciles active and finished runs without relaunch', async (t) => {
  for (const status of ['CREATING', 'RUNNING', 'FINISHED']) {
    await t.test(status, async () =>
      withExitCodeRestore(async () => {
        const { calls, restore } = installFetch({
          issueComments: [intentMarker()],
          cursor: { runStatuses: new Map([['a1/r1', status]]) },
        });
        try {
          await run(buildContext({ pr: '7' }, ENV));
        } finally {
          restore();
        }
        assert.equal(cursorPosts(calls).length, 0);
        assert.deepEqual(stateWrites(calls), ['cursor-launched']);
        const launched = stateBodies(calls).at(-1);
        assert.equal(launched.agent_id, 'a1');
        assert.equal(launched.run_id, 'r1');
        assert.equal(launched.head_sha, 'abc123');
      }),
    );
  }
});

test('restart cursor-launch-intent maps terminal failures to cursor_launch_failed', async (t) => {
  for (const status of ['ERROR', 'CANCELLED', 'EXPIRED']) {
    await t.test(status, async () =>
      withExitCodeRestore(async () => {
        const { calls, restore } = installFetch({
          issueComments: [intentMarker()],
          cursor: { runStatuses: new Map([['a1/r1', status]]) },
        });
        try {
          await run(buildContext({ pr: '7' }, ENV));
          assert.equal(process.exitCode, 1);
        } finally {
          restore();
        }
        assert.equal(cursorPosts(calls).length, 0);
        assert.deepEqual(stateWrites(calls), ['unavailable']);
        assert.equal(stateBodies(calls).at(-1).reason, 'cursor_launch_failed');
      }),
    );
  }
});

test('restart cursor-launch-intent treats unknown run outcome as configuration failure', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch({
      issueComments: [intentMarker()],
      cursor: { runStatuses: new Map([['a1/r1', { httpStatus: 500, body: {} }]]) },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    assert.deepEqual(stateWrites(calls), ['unavailable']);
    assert.equal(stateBodies(calls).at(-1).reason, 'cursor_launch_unknown_outcome');
  }));

test('restart cursor-launch-intent without ids recovers matching agent from Cursor API', async () =>
  withExitCodeRestore(async () => {
    const agent = reviewAgentDetail();
    const { calls, restore } = installFetch({
      issueComments: [
        intentMarker({ agent_id: undefined, run_id: undefined, agent_url: undefined }),
      ],
      cursor: {
        listPages: [{ items: [{ id: 'recovered', run: { id: 'run-recovered' } }] }],
        agentDetails: new Map([['recovered', agent]]),
        runStatuses: new Map([['recovered/run-recovered', 'RUNNING']]),
      },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    const writes = stateWrites(calls);
    assert.ok(writes.includes('cursor-launch-intent'));
    assert.equal(writes.at(-1), 'cursor-launched');
    const bodies = stateBodies(calls);
    const recoveredIntent = bodies.find((b) => b.state === 'cursor-launch-intent');
    assert.equal(recoveredIntent.agent_id, 'recovered');
    assert.equal(recoveredIntent.run_id, 'run-recovered');
    const launched = bodies.at(-1);
    assert.equal(launched.agent_id, 'recovered');
    assert.equal(launched.run_id, 'run-recovered');
    assert.equal(launched.head_sha, 'abc123');
  }));

test('restart without ids ignores agents for other repos or PRs', async () =>
  withExitCodeRestore(async () => {
    const wrongRepo = {
      id: 'wrong-repo',
      repos: [{ url: 'https://github.com/other/repo' }],
      prompt: { text: 'Review pull request #7 for o/r' },
      run: { id: 'r0' },
    };
    const wrongPr = {
      id: 'wrong-pr',
      repos: [{ url: 'https://github.com/o/r' }],
      prompt: { text: 'Review pull request #99' },
      run: { id: 'r0' },
    };
    const { calls, restore } = installFetch({
      issueComments: [intentMarker({ agent_id: undefined, run_id: undefined })],
      cursor: {
        listPages: [{ items: [{ id: 'wrong-repo' }, { id: 'wrong-pr' }] }],
        agentDetails: new Map([
          ['wrong-repo', wrongRepo],
          ['wrong-pr', wrongPr],
        ]),
      },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    assert.deepEqual(stateWrites(calls), ['unavailable']);
    assert.equal(stateBodies(calls).at(-1).reason, 'cursor_launch_unknown_outcome');
  }));

test('restart without ids finds matching agent on a later list page', async () =>
  withExitCodeRestore(async () => {
    const agent = reviewAgentDetail();
    const { calls, restore } = installFetch({
      issueComments: [intentMarker({ agent_id: undefined, run_id: undefined })],
      cursor: {
        listPages: [
          { items: [{ id: 'noise' }], nextCursor: 'p2' },
          { items: [{ id: 'recovered', run: { id: 'run-recovered' } }], nextCursor: null },
        ],
        agentDetails: new Map([
          ['noise', { id: 'noise', repos: [], prompt: { text: 'nope' }, run: { id: 'x' } }],
          ['recovered', agent],
        ]),
        runStatuses: new Map([['recovered/run-recovered', 'CREATING']]),
      },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    const listCalls = calls.filter((c) => c.hostname === 'api.cursor.com' && c.path === '/v1/agents');
    assert.equal(listCalls.length, 2);
    assert.match(listCalls[1].search, /cursor=p2/);
    assert.equal(stateWrites(calls).at(-1), 'cursor-launched');
    assert.equal(stateBodies(calls).at(-1).agent_id, 'recovered');
  }));

test('restart without ids when no agent matches leaves unknown outcome', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch({
      issueComments: [intentMarker({ agent_id: undefined, run_id: undefined })],
      cursor: { listPages: [{ items: [] }] },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    assert.deepEqual(stateWrites(calls), ['unavailable']);
    assert.equal(stateBodies(calls).at(-1).reason, 'cursor_launch_unknown_outcome');
  }));

test('restart cursor-launch-intent aborts when PR head moved', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch({
      issueComments: [intentMarker({ head_sha: 'stale-sha' })],
      cursor: { runStatuses: new Map([['a1/r1', 'RUNNING']]) },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
      assert.equal(process.exitCode, 1);
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    assert.equal(stateWrites(calls).length, 0);
  }));

test('restart unavailable skips configuration failures with exit 1', async (t) => {
  for (const reason of ['missing_cursor_api_key', 'cursor_launch_unknown_outcome']) {
    await t.test(reason, async () =>
      withExitCodeRestore(async () => {
        const { calls, restore } = installFetch({
          issueComments: [botStateComment({ state: 'unavailable', reason })],
        });
        try {
          await run(buildContext({ pr: '7' }, ENV));
          assert.equal(process.exitCode, 1);
        } finally {
          restore();
        }
        assert.equal(stateWrites(calls).length, 0);
        assert.equal(cursorPosts(calls).length, 0);
      }),
    );
  }
});

test('restart unavailable skips non-configuration reasons without forcing exit', async () =>
  withExitCodeRestore(async () => {
    const { calls, restore } = installFetch({
      issueComments: [botStateComment({ state: 'unavailable', reason: 'primary_providers_unavailable' })],
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
      assert.equal(process.exitCode, undefined);
    } finally {
      restore();
    }
    assert.equal(stateWrites(calls).length, 0);
    assert.equal(cursorPosts(calls).length, 0);
  }));

test('copilot marker after completed review does not re-request Copilot', async () => {
  const { calls, restore } = installFetch({
    issueComments: [botStateComment({ state: 'copilot' })],
  });
  try {
    await run(buildContext({ pr: '7' }, ENV));
  } finally {
    restore();
  }
  assert.ok(!calls.some((c) => c.path.endsWith('/requested_reviewers')));
  assert.equal(stateWrites(calls).length, 0);
});

test('launch key in prompt enables recovery without exact PR phrase', async () =>
  withExitCodeRestore(async () => {
    const launchKey = buildReviewLaunchKey(7);
    const agent = {
      id: 'key-match',
      repos: [{ url: 'https://github.com/o/r' }],
      prompt: { text: `do review ${launchKey} please` },
      run: { id: 'rk1' },
    };
    const { calls, restore } = installFetch({
      issueComments: [intentMarker({ agent_id: undefined, run_id: undefined, launch_key: launchKey })],
      cursor: {
        listPages: [{ items: [{ id: 'key-match', run: { id: 'rk1' } }] }],
        agentDetails: new Map([['key-match', agent]]),
        runStatuses: new Map([['key-match/rk1', 'RUNNING']]),
      },
    });
    try {
      await run(buildContext({ pr: '7' }, ENV));
    } finally {
      restore();
    }
    assert.equal(cursorPosts(calls).length, 0);
    assert.equal(stateWrites(calls).at(-1), 'cursor-launched');
  }));
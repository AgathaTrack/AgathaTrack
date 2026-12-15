'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluateClaudeFallback } = require('./secondary_review_claude');
const {
  CLAUDE_SECONDARY_MARKER,
  CLAUDE_ATTESTATION_PREFIX,
  CLAUDE_ATTESTATION_AUTHOR,
} = require('./lib/secondary_review_claude_lib');

const head = 'e'.repeat(40);
const prNumber = 4242;

function claudeReview() {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  return [{ user: { login: 'pawpet-claude' }, commit_id: head, body }];
}

function attestationComments() {
  const payload = { approved: true, head_sha: head, pr_number: prNumber, claude_run_id: '99' };
  const marker = `${CLAUDE_ATTESTATION_PREFIX}${JSON.stringify(payload)} -->`;
  return [{ user: { login: CLAUDE_ATTESTATION_AUTHOR }, body: marker }];
}

function codexLimitComments() {
  const headLower = head.toLowerCase();
  return [
    {
      body: `@codex review\n<!-- secondary-codex-request:v1 -->\n<!-- head:${headLower} -->`,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
      body: 'You have reached your Codex usage limits for code reviews.',
      created_at: '2026-01-01T00:01:00Z',
    },
  ];
}

test('evaluateClaudeFallback short-circuits already-covered on attested head', async () => {
  const prev = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  process.env.CLAUDE_CODE_OAUTH_TOKEN = 'test-token';
  try {
    const result = await evaluateClaudeFallback(
      {
        repoSlug: 'AgathaTrack/AgathaTrack',
        prNumber,
        base: '/repos/AgathaTrack/AgathaTrack',
        token: 'fake',
      },
      {
        getSecondaryReviewConfig: () => ({
          effectiveMode: 'all',
          claude: { effort: 'medium', maxTurns: 12 },
        }),
        verifyClaudeRun: () => true,
        rest: async (method, pathSuffix) => {
          if (pathSuffix.includes('/pulls/') && method === 'GET' && !pathSuffix.includes('/reviews')) {
            return {
              state: 'open',
              draft: false,
              base: { ref: 'main' },
              head: { sha: head, ref: 'cursor/test' },
              user: { login: 'KanopeeKa' },
            };
          }
          if (pathSuffix.includes('/reviews')) return claudeReview();
          if (pathSuffix.includes('/comments')) return [...codexLimitComments(), ...attestationComments()];
          throw new Error(`unexpected rest ${method} ${pathSuffix}`);
        },
      },
    );
    assert.equal(result.skip, true);
    assert.equal(result.reason, 'already-covered');
  } finally {
    if (prev === undefined) delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
    else process.env.CLAUDE_CODE_OAUTH_TOKEN = prev;
  }
});
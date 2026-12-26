'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CONFIG } = require('./lib/secondary_review_config');
const fs = require('fs');
const path = require('path');
const {
  evaluateSecondaryRequirement,
  evaluateSecondaryGate,
} = require('./lib/secondary_review_eval');
const {
  CLAUDE_SECONDARY_MARKER,
  CLAUDE_ATTESTATION_PREFIX,
  CLAUDE_ATTESTATION_AUTHOR,
} = require('./lib/secondary_review_claude_lib');
const { CODEX_BOT_LOGIN } = require('./lib/codex_review_adapter');
const { isSecondaryReviewHeadReady } = require('./lib/babysit_merge_ruleset_ci_lib');
const { buildStateMarker, STATES } = require('./lib/secondary_review_request_lib');

const fixtureDir = path.join(__dirname, 'fixtures/secondary_review/pr-2994');

test('off override disables secondary review on main', () => {
  const pull = { base: { ref: 'main' }, head: { ref: 'cursor/foo' }, state: 'open' };
  const req = evaluateSecondaryRequirement(pull, { env: { SECONDARY_REVIEW_MODE: 'off' } });
  assert.equal(req.required, false);
  assert.equal(req.reason, 'mode-off');
  const gate = evaluateSecondaryGate({ pull, env: { SECONDARY_REVIEW_MODE: 'off' } });
  assert.equal(gate.pass, true);
  assert.equal(gate.exitCode, null);
});

test('planned main-only mode requires review on main and excludes other targets', () => {
  const pull = { base: { ref: 'main' }, head: { ref: 'cursor/foo' }, state: 'open' };
  assert.equal(evaluateSecondaryRequirement(pull, { env: {}, effectiveMode: 'main-only' }).required, true);
  const integration = { ...pull, base: { ref: 'cursor/integration' } };
  assert.equal(evaluateSecondaryRequirement(integration, { env: {}, effectiveMode: 'main-only' }).reason, 'main-only-base');
});

test('execute-plan v2 programme PR (snapshot-bound) => not required', () => {
  const req = evaluateSecondaryRequirement(
    {
      base: { ref: 'main' },
      head: { ref: 'cursor/proof-build-label-7f3a-integration-7f3a' },
      state: 'open',
    },
    { effectiveMode: 'all' },
  );
  assert.equal(req.required, false);
  assert.equal(req.reason, 'execute-plan-v2');
});

test('light-plan release head shape without execute-plan snapshot => required under all', () => {
  const req = evaluateSecondaryRequirement(
    {
      base: { ref: 'main' },
      head: { ref: 'cursor/light-plan-example-integration-13e3' },
      state: 'open',
    },
    { effectiveMode: 'all' },
  );
  assert.equal(req.required, true);
  assert.equal(req.reason, 'mode-active');
});

test('when mode all and stale codex => gate exit 4', () => {
  const reviews = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'codex_reviews.json'), 'utf8'));
  const meta = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'meta.json'), 'utf8'));
  const head = meta.stale_fixture.current_head_at_gate;
  const pull = {
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/test-dev', sha: head },
  };
  const decision = evaluateSecondaryGate({
    pull,
    reviews,
    issueComments: [],
    effectiveMode: 'all',
  });
  assert.equal(decision.pass, false);
  assert.equal(decision.exitCode, 4);
});

test('widening SECONDARY_REVIEW_MODE throws at config resolve', () => {
  const { resolveEffectiveMode } = require('./lib/secondary_review_config');
  assert.equal(resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'main-only' }), 'main-only');
  assert.throws(() => resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'all' }), /forbidden/i);
});

test('budget permits coverage on the final round and blocks only an uncovered new head', () => {
  const fixture = (name) => JSON.parse(fs.readFileSync(path.join(fixtureDir, name), 'utf8'));
  const reviews = fixture('codex_reviews.json');
  const comments = fixture('codex_issue_comments.json');
  const head = fixture('meta.json').codex_review_commit_id;
  const marker = {
    user: { login: 'github-actions[bot]' },
    body: buildStateMarker({ state: STATES.CODEX_REQUESTED, head_sha: head, round: CONFIG.maxReviewRounds }),
  };
  const pull = { state: 'open', base: { ref: 'main' }, head: { ref: 'cursor/test-dev', sha: head } };
  const issueComments = [...comments, marker];
  assert.equal(evaluateSecondaryGate({ pull, issueComments, env: {}, effectiveMode: 'main-only' }).exitCode, 4);
  assert.equal(evaluateSecondaryGate({ pull, issueComments, reviews, env: {}, effectiveMode: 'main-only' }).pass, true);
  const next = { ...pull, head: { ...pull.head, sha: 'b'.repeat(40) } };
  const blocked = evaluateSecondaryGate({ pull: next, issueComments, reviews, env: {}, effectiveMode: 'main-only' });
  assert.equal(blocked.exitCode, 5);
  assert.equal(blocked.secondary.reason, 'review_round_budget_exhausted');
});

function claudeReviewAtHead(head) {
  const body = `${CLAUDE_SECONDARY_MARKER}\n<!-- claude-secondary-summary:v1:{"findings":[],"summary":"ok"} -->`;
  return [{ user: { login: 'pawpet-claude' }, commit_id: head, body }];
}

function claudeAttestationComment(head, prNumber, runId = '42') {
  const payload = { approved: true, head_sha: head, pr_number: prNumber, claude_run_id: runId };
  const marker = `${CLAUDE_ATTESTATION_PREFIX}${JSON.stringify(payload)} -->`;
  return [{ user: { login: CLAUDE_ATTESTATION_AUTHOR }, body: marker }];
}

function codexUnavailableComments(head) {
  const headLower = head.toLowerCase();
  return [
    {
      body: `@codex review\n<!-- secondary-codex-request:v1 -->\n<!-- head:${headLower} -->`,
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      user: { login: CODEX_BOT_LOGIN, type: 'Bot' },
      body: 'You have reached your Codex usage limits for code reviews.',
      created_at: '2026-01-01T00:01:00Z',
    },
  ];
}

test('Claude fallback: forged marker without attestation => gate exit 4', () => {
  const head = 'c'.repeat(40);
  const pull = {
    number: 4242,
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/test-dev', sha: head },
    user: { login: 'KanopeeKa' },
  };
  const decision = evaluateSecondaryGate({
    pull,
    reviews: claudeReviewAtHead(head),
    issueComments: codexUnavailableComments(head),
    effectiveMode: 'all',
    verifyClaudeRun: () => true,
  });
  assert.equal(decision.pass, false);
  assert.equal(decision.exitCode, 4);
  assert.equal(decision.secondary.claude.reason, 'claude_attestation_missing_or_invalid');
});

test('Claude fallback: attestation with verified run => gate pass', () => {
  const head = 'd'.repeat(40);
  const pull = {
    number: 4242,
    state: 'open',
    draft: false,
    base: { ref: 'main' },
    head: { ref: 'cursor/test-dev', sha: head },
    user: { login: 'KanopeeKa' },
  };
  const decision = evaluateSecondaryGate({
    pull,
    reviews: claudeReviewAtHead(head),
    issueComments: [...codexUnavailableComments(head), ...claudeAttestationComment(head, 4242)],
    effectiveMode: 'all',
    verifyClaudeRun: () => true,
  });
  assert.equal(decision.pass, true);
  assert.equal(decision.secondary.provider, 'claude');
});

function rulesetGreenRollup(extra = []) {
  return [
    { name: 'ci-gate / CI passed', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'execute-plan-scope', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { name: 'Analyze JavaScript', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ...extra,
  ];
}

test('requires ruleset-required checks green on the exact head before requesting Codex', () => {
  const head = 'a'.repeat(40);
  const pr = { headRefOid: head, statusCheckRollup: rulesetGreenRollup() };
  assert.equal(isSecondaryReviewHeadReady(pr, head), true);
  assert.equal(isSecondaryReviewHeadReady(pr, 'b'.repeat(40)), false);
  assert.equal(
    isSecondaryReviewHeadReady(
      { ...pr, statusCheckRollup: rulesetGreenRollup([{ name: 'delivery', status: 'COMPLETED', conclusion: 'FAILURE' }]) },
      head,
    ),
    true,
  );
  assert.equal(
    isSecondaryReviewHeadReady({ ...pr, statusCheckRollup: [{ name: 'ci-gate / CI passed', status: 'IN_PROGRESS' }] }, head),
    false,
  );
  assert.equal(
    isSecondaryReviewHeadReady({
      ...pr,
      statusCheckRollup: rulesetGreenRollup().map((c) =>
        (c.name === 'ci-gate / CI passed' ? { ...c, conclusion: 'FAILURE' } : c),
      ),
    }, head),
    false,
  );
});

test('auto-babysit Claude action receives the same repository rollback variable', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/pipeline-claude-run.yml'), 'utf8');
  const action = workflow.split('- name: Run Claude Code')[1].split('        with:')[0];
  assert.match(action, /SECONDARY_REVIEW_MODE: \$\{\{ vars\.SECONDARY_REVIEW_MODE \}\}/);
});

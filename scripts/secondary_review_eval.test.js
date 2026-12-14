'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  evaluateSecondaryRequirement,
  evaluateSecondaryGate,
} = require('./lib/secondary_review_eval');

const fixtureDir = path.join(__dirname, 'fixtures/secondary_review/pr-2994');

test('mode off => not required', () => {
  const req = evaluateSecondaryRequirement({ base: { ref: 'main' }, head: { ref: 'cursor/foo' }, state: 'open' });
  assert.equal(req.required, false);
  assert.equal(req.reason, 'mode-off');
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
  assert.throws(() => resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'all' }), /forbidden/i);
});
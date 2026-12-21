#!/usr/bin/env node
'use strict';

/**
 * CI guard for secondary review frozen config.
 * Policy: docs/agent-efficiency/features/secondary-code-review.md
 */

const { CONFIG, COMMITTED_MODE, MODE_RANK } = require('./lib/secondary_review_config');
const { resolveEffectiveMode } = require('./lib/secondary_review_config');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  assert(COMMITTED_MODE === 'main-only', 'committed mode must be main-only after activation');
  assert(CONFIG.failOpen === false, 'failOpen must remain false');
  assert(CONFIG.claude.model === 'claude-sonnet-5-5', 'claude model must stay pinned to sonnet');
  assert(!/fast|opus|fable/i.test(CONFIG.claude.model), 'forbidden claude model family');
  assert(resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'off' }) === 'off');
  assert(resolveEffectiveMode({}) === COMMITTED_MODE);
  assert(resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'main-only' }) === 'main-only');
  try {
    resolveEffectiveMode({ SECONDARY_REVIEW_MODE: 'all' });
    assert(false, 'widening variable must throw');
  } catch (e) {
    assert(/forbidden/i.test(e.message));
  }
  assert(MODE_RANK.off < MODE_RANK['main-only']);
  console.log('check_secondary_review_config: ok');
  process.exit(0);
} catch (error) {
  console.error(`check_secondary_review_config: ${error.message}`);
  process.exit(1);
}
#!/usr/bin/env node
'use strict';

/**
 * Fail when tracked agent config references composer-2.5-fast (credit burn).
 * Policy: docs/agent-efficiency/pr-review-cost-efficiency.md §Cloud Agent model policy
 */

const path = require('path');
const { scanRepoForForbiddenFastModelId } = require('./lib/cursor_fast_model_ban_lib');

const root = path.join(__dirname, '..');
const result = scanRepoForForbiddenFastModelId(root);

if (result.ok) {
  console.log('check_cursor_fast_model_ban: no forbidden composer-2.5-fast references in agent config');
  process.exit(0);
}

console.error('check_cursor_fast_model_ban: forbidden composer-2.5-fast found:');
for (const v of result.violations) {
  console.error(`  ${v.file}:${v.line}: ${v.text}`);
}
process.exit(1);
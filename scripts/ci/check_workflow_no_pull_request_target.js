#!/usr/bin/env node
'use strict';

/**
 * Fails when a workflow YAML declares `pull_request_target` under `on:`.
 * Phase 3 gate for #2478 (R1); invoked from actionlint.yml after the last migration.
 */

const fs = require('fs');
const path = require('path');

const WORKFLOWS_DIR = path.join(__dirname, '..', '..', '.github', 'workflows');

/** @param {string} text */
function declaresPullRequestTarget(text) {
  const keyPattern = /^['"]?pull_request_target['"]?\s*:/;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const beforeComment = trimmed.split(/\s#/)[0].trim();
    if (keyPattern.test(beforeComment)) return true;
  }
  return false;
}

function main() {
  const files = fs
    .readdirSync(WORKFLOWS_DIR)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .map((name) => path.join(WORKFLOWS_DIR, name));

  const violations = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (declaresPullRequestTarget(text)) {
      violations.push(path.relative(path.join(__dirname, '..', '..'), file));
    }
  }

  if (violations.length > 0) {
    console.error(
      'Workflow files must not use `pull_request_target` (use `pull_request` + trusted `main` checkout instead):',
    );
    for (const file of violations) {
      console.error(`  - ${file}`);
    }
    process.exit(1);
  }

  console.log(`OK: ${files.length} workflow file(s) contain no pull_request_target trigger.`);
}

module.exports = { declaresPullRequestTarget };

if (require.main === module) {
  main();
}
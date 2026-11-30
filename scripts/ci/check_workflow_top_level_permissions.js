#!/usr/bin/env node
'use strict';

/**
 * Fails when a workflow YAML has no top-level `permissions:` before the first `jobs:` key.
 * Phase 1 gate for #2478 (R5); invoked from actionlint.yml.
 */

const fs = require('fs');
const path = require('path');

const WORKFLOWS_DIR = path.join(__dirname, '..', '..', '.github', 'workflows');

function headerBeforeJobs(text) {
  const match = text.match(/^jobs:\s*$/m);
  return match ? text.slice(0, match.index) : text;
}

function hasTopLevelPermissions(header) {
  return /^permissions:\s*(\S.*)?$/m.test(header);
}

function main() {
  const files = fs
    .readdirSync(WORKFLOWS_DIR)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .map((name) => path.join(WORKFLOWS_DIR, name));

  const missing = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (!hasTopLevelPermissions(headerBeforeJobs(text))) {
      missing.push(path.relative(path.join(__dirname, '..', '..'), file));
    }
  }

  if (missing.length > 0) {
    console.error(
      'Workflow files missing top-level `permissions:` before `jobs:` (add least-privilege block):',
    );
    for (const file of missing) {
      console.error(`  - ${file}`);
    }
    process.exit(1);
  }

  console.log(`OK: ${files.length} workflow file(s) declare top-level permissions.`);
}

main();
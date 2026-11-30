'use strict';

/**
 * Phase 1b gate (#2478 R6): third-party actions in deploy/secret-consumer workflows
 * must pin to a full commit SHA (not a floating tag or branch).
 */

const fs = require('fs');
const path = require('path');
const { consumerWorkflowPaths } = require('./workflow_deploy_secret_consumers');

const SHA_RE = /^[0-9a-f]{40}$/;
const USES_RE = /^\s*-?\s*uses:\s+(\S+)/;

function isLocalAction(ref) {
  return ref.startsWith('./') || ref.startsWith('../');
}

function parseActionRef(ref) {
  const at = ref.lastIndexOf('@');
  if (at <= 0) return { pin: ref, ok: false };
  const pin = ref.slice(at + 1);
  return { pin, ok: SHA_RE.test(pin) };
}

function findUnpinnedUses(text, relativePath) {
  const hits = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = line.match(USES_RE);
    if (!match) continue;
    const raw = match[1];
    if (isLocalAction(raw)) continue;
    if (!raw.includes('@')) {
      hits.push({ file: relativePath, line: i + 1, uses: raw, reason: 'missing @ref' });
      continue;
    }
    const { pin, ok } = parseActionRef(raw);
    if (!ok) {
      hits.push({ file: relativePath, line: i + 1, uses: raw, reason: `unpinned ref ${pin}` });
    }
  }
  return hits;
}

function main() {
  const repoRoot = path.join(__dirname, '..', '..');
  const allHits = [];

  for (const file of consumerWorkflowPaths()) {
    if (!fs.existsSync(file)) {
      console.error(`Missing workflow file: ${file}`);
      process.exit(1);
    }
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(repoRoot, file);
    allHits.push(...findUnpinnedUses(text, rel));
  }

  if (allHits.length > 0) {
    console.error(
      'Deploy/secret-consumer workflows must pin third-party actions to a full commit SHA:',
    );
    for (const hit of allHits) {
      console.error(`  - ${hit.file}:${hit.line} uses: ${hit.uses} (${hit.reason})`);
    }
    process.exit(1);
  }

  console.log(`OK: ${consumerWorkflowPaths().length} deploy/secret-consumer workflow(s) use SHA-pinned actions.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  SHA_RE,
  findUnpinnedUses,
  isLocalAction,
  parseActionRef,
};
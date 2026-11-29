#!/usr/bin/env node
'use strict';

const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AGENT_INVOKED_FETCH_CLIS,
  checkAgentInvokedCliFile,
} = require('./env_proxy_agent_clis');

const REPO_ROOT = path.resolve(__dirname, '../..');

test('each agent-invoked fetch CLI has reexecWithEnvProxy before GitHub requires', () => {
  for (const rel of AGENT_INVOKED_FETCH_CLIS) {
    const result = checkAgentInvokedCliFile(REPO_ROOT, rel);
    assert.equal(result.ok, true, `${rel}: ${result.reason || 'ok'}`);
  }
});

test('transitive local requires reach GitHub (execute_plan_project)', () => {
  const { moduleReachesGithub } = require('./env_proxy_agent_clis');
  const abs = path.join(REPO_ROOT, 'scripts/lib/execute_plan_project.js');
  assert.equal(moduleReachesGithub(abs), true);
});

test('every CLI under scripts/ that reaches GitHub has a row in the cloud doc inventory', () => {
  const fs = require('node:fs');
  const { moduleReachesGithub } = require('./env_proxy_agent_clis');
  const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs/engineering/cursor-cloud-environment.md'), 'utf8');
  const listed = new Set([...doc.matchAll(/^\|\s*`(scripts\/[^`]+\.js)`/gm)].map((m) => m[1]));
  // scripts/ci is Actions-only by policy and needs no row (docs §Node scripts that call GitHub).
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === 'ci' || entry.name === 'node_modules' ? [] : walk(abs);
      return [abs];
    });
  const missing = [];
  for (const abs of walk(path.join(REPO_ROOT, 'scripts'))) {
    if (!abs.endsWith('.js') || abs.endsWith('.test.js')) continue;
    const rel = path.relative(REPO_ROOT, abs).split(path.sep).join('/');
    const src = fs.readFileSync(abs, 'utf8');
    // An entry point starts itself: a `require.main === module` guard or a top-level `main()` call.
    const isEntry = /require\.main\s*===\s*module/.test(src) || /^main\(\)/m.test(src);
    // Direct GitHub calls (fetch / api.github.com) are not seen by moduleReachesGithub, so match them here too.
    const directGithub = /api\.github\.com|\bfetch\s*\(/.test(src);
    if (!isEntry || !(directGithub || moduleReachesGithub(abs))) continue;
    if (!listed.has(rel)) missing.push(rel);
  }
  assert.deepEqual(missing, [], `CLIs missing from docs/engineering/cursor-cloud-environment.md: ${missing.join(', ')}`);
});
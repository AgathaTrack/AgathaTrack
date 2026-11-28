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

test('every top-level CLI that reaches GitHub has a row in the cloud doc inventory', () => {
  const fs = require('node:fs');
  const { moduleReachesGithub } = require('./env_proxy_agent_clis');
  const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs/engineering/cursor-cloud-environment.md'), 'utf8');
  const listed = new Set([...doc.matchAll(/^\|\s*`(scripts\/[^`]+\.js)`/gm)].map((m) => m[1]));
  const scriptsDir = path.join(REPO_ROOT, 'scripts');
  const missing = [];
  for (const name of fs.readdirSync(scriptsDir).sort()) {
    if (!name.endsWith('.js') || name.endsWith('.test.js')) continue;
    const abs = path.join(scriptsDir, name);
    const src = fs.readFileSync(abs, 'utf8');
    // An entry point starts itself: a `require.main === module` guard or a top-level `main()` call.
    const isEntry = /require\.main\s*===\s*module/.test(src) || /^main\(\)/m.test(src);
    if (!isEntry || !moduleReachesGithub(abs)) continue;
    if (!listed.has(`scripts/${name}`)) missing.push(`scripts/${name}`);
  }
  assert.deepEqual(missing, [], `CLIs missing from docs/engineering/cursor-cloud-environment.md: ${missing.join(', ')}`);
});
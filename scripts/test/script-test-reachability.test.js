import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ALLOWLIST, CI_REACHED } from '../ci/script-test-reachability.mjs';
import { GOVERNANCE_GATE_REGISTRY } from '../ci/governance-blocking-steps.mjs';
import {
  PIPELINE_TEST_GLOBS,
  REPO_ROOT,
  discoverPipelineTests,
  segmentGlobToRegExp,
} from '../ci/pipeline-test-manifest.mjs';

const SCRIPT_TEST_SUFFIXES = ['.test.js', '.test.mjs', '.test.sh'];

const WORKFLOWS_DIR = path.join(REPO_ROOT, '.github', 'workflows');
const PREPUSH_CHANGED = path.join(REPO_ROOT, 'scripts', 'pre-push-changed.sh');
// The governance list pre-push-changed.sh runs lives in this shared library.
const PREPUSH_GOVERNANCE = path.join(REPO_ROOT, 'scripts', 'lib', 'prepush-governance.sh');

/** Every `.test.js` / `.test.mjs` / `.test.sh` under scripts/ (recursive) and directly under .github/scripts/. */
function discoverScriptTests() {
  const found = [];
  const isTestFile = (name) => SCRIPT_TEST_SUFFIXES.some((suf) => name.endsWith(suf));
  const walk = (dirRel) => {
    for (const entry of fs.readdirSync(path.join(REPO_ROOT, dirRel), { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const rel = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.isFile() && isTestFile(entry.name)) found.push(rel);
    }
  };
  walk('scripts');
  for (const entry of fs.readdirSync(path.join(REPO_ROOT, '.github', 'scripts'), { withFileTypes: true })) {
    if (entry.isFile() && isTestFile(entry.name)) found.push(`.github/scripts/${entry.name}`);
  }
  return found.sort();
}

/**
 * The executable text of a workflow: every `run:` command or block, without YAML
 * comments. A needle must appear here, so a path in a name, comment or other field does not count.
 */
function runCommandText(wf) {
  const lines = wf.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)(?:- )?run:\s*(.*)$/);
    if (!m) continue;
    const indent = m[1].length;
    if (m[2] && !m[2].startsWith('|') && !m[2].startsWith('>')) {
      out.push(m[2]);
      continue;
    }
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j];
      if (line.trim() !== '' && line.match(/^\s*/)[0].length <= indent) break;
      out.push(line);
    }
  }
  return out.map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).join('\n');
}

function bucketsOf() {
  const manifest = new Set(discoverPipelineTests());
  const ci = new Map();
  for (const group of CI_REACHED) {
    for (const file of group.covers) ci.set(file, (ci.get(file) ?? 0) + 1);
  }
  const allow = new Map();
  for (const entry of ALLOWLIST) allow.set(entry.path, (allow.get(entry.path) ?? 0) + 1);
  return { manifest, ci, allow };
}

test('every script test file is in exactly one reachability bucket', () => {
  const { manifest, ci, allow } = bucketsOf();
  const problems = [];
  for (const file of discoverScriptTests()) {
    const hits = [
      manifest.has(file) ? 'manifest' : null,
      ci.has(file) ? 'ci' : null,
      allow.has(file) ? 'allowlist' : null,
    ].filter(Boolean);
    if (hits.length !== 1) problems.push(`${file}: ${hits.length === 0 ? 'no bucket' : hits.join('+')}`);
  }
  assert.deepEqual(problems, [], 'each test must be owned by the manifest, a named CI step, or the allowlist');
});

test('no bucket entry is stale or duplicated', () => {
  const onDisk = new Set(discoverScriptTests());
  const { ci, allow } = bucketsOf();
  for (const file of [...ci.keys(), ...allow.keys()]) {
    assert.ok(onDisk.has(file), `reachability entry names a missing test file: ${file}`);
  }
  for (const [file, n] of [...ci, ...allow]) {
    assert.equal(n, 1, `${file} is listed more than once in the reachability registry`);
  }
});

test('the manifest globs match files and literal entries exist', () => {
  for (const glob of PIPELINE_TEST_GLOBS) {
    if (!glob.includes('*')) {
      assert.ok(fs.existsSync(path.join(REPO_ROOT, glob)), `manifest literal is missing: ${glob}`);
      continue;
    }
    const dir = path.posix.dirname(glob);
    const re = segmentGlobToRegExp(path.posix.basename(glob));
    const matched = fs.existsSync(path.join(REPO_ROOT, dir))
      && fs.readdirSync(path.join(REPO_ROOT, dir)).some((name) => re.test(name));
    assert.ok(matched, `manifest glob matches no file: ${glob}`);
  }
});

test('each CI group names a workflow step that really runs the files it covers', () => {
  for (const group of CI_REACHED) {
    const wfPath = path.join(REPO_ROOT, group.workflow);
    assert.ok(fs.existsSync(wfPath), `missing workflow for ${group.needle}: ${group.workflow}`);
    const wf = fs.readFileSync(wfPath, 'utf8');
    assert.ok(runCommandText(wf).includes(group.needle), `${group.needle} is not in a run: command of ${group.workflow}`);
    const needleDir = path.posix.dirname(group.needle);
    const needleRe = group.needle.includes('*')
      ? segmentGlobToRegExp(path.posix.basename(group.needle))
      : null;
    for (const file of group.covers) {
      const literal = file === group.needle;
      const globHit = needleRe !== null
        && path.posix.dirname(file) === needleDir
        && needleRe.test(path.posix.basename(file));
      assert.ok(literal || globHit, `${file} is not named by needle ${group.needle}`);
    }
  }
});

test('allowlist entries carry a real reason and a tracking issue', () => {
  for (const entry of ALLOWLIST) {
    assert.ok(entry.reason.length >= 10, `reason too short for ${entry.path}`);
    assert.ok(Number.isInteger(entry.issue) && entry.issue > 0, `issue missing for ${entry.path}`);
  }
});

test('manifest-owned tests are not hand-listed in pre-push-changed.sh (S11 R3)', () => {
  const script = [PREPUSH_CHANGED, PREPUSH_GOVERNANCE].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const manifest = discoverPipelineTests();
  const offenders = [];
  for (const line of script.split('\n')) {
    if (!/^\s*node --test\b/.test(line)) continue;
    for (const file of manifest) {
      if (line.includes(` ${file}`) || line.endsWith(file)) offenders.push(`${file}: ${line.trim()}`);
    }
  }
  assert.deepEqual(offenders, [], 'pre-push must run manifest tests through run_prepush_gate issue-pipeline-v2-tests only');
  assert.match(script, /run_prepush_gate issue-pipeline-v2-tests/);
});

test('CI runs the manifest runner', () => {
  const ci = fs.readFileSync(path.join(WORKFLOWS_DIR, '_reusable-test.yml'), 'utf8');
  assert.match(ci, /node scripts\/ci\/run-issue-pipeline-v2-tests\.mjs/);
});

test('each blocking governance gate command appears in CI workflow run steps', () => {
  const wfText = runCommandText(fs.readFileSync(path.join(WORKFLOWS_DIR, '_reusable-test.yml'), 'utf8'));
  const problems = [];
  for (const gate of GOVERNANCE_GATE_REGISTRY) {
    if (!gate.blocking || !gate.ci || gate.ci.workflow !== '.github/workflows/_reusable-test.yml') continue;
    for (const needle of gate.ci.runIncludes) {
      if (!wfText.includes(needle)) problems.push(`${gate.id}: missing ${needle}`);
    }
    if (gate.fixture) {
      const fixPath = gate.fixture.split(/\s+/).pop();
      const manifestTests = discoverPipelineTests();
      if (!manifestTests.includes(fixPath) && !wfText.includes(fixPath)) {
        problems.push(`${gate.id}: fixture not in CI (${gate.fixture})`);
      }
    }
  }
  assert.deepEqual(problems, []);
});


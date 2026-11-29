#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  validateShipIssueSkill,
  CURSOR_SKILL,
  CLAUDE_SKILL,
} = require('./lib/ship_issue_skill_policy');

const REPO_ROOT = path.resolve(__dirname, '..');

function withCopiedSkills(run) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ship-issue-skill-'));
  try {
    for (const rel of [
      CURSOR_SKILL,
      CLAUDE_SKILL,
      '.cursor/skills/analyse-issue/SKILL.md',
      '.cursor/skills/delivery-issue/SKILL.md',
    ]) {
      const dest = path.join(tmp, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(REPO_ROOT, rel), dest);
    }
    return run(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('validateShipIssueSkill passes on the live repo', () => {
  assert.deepEqual(validateShipIssueSkill(REPO_ROOT), { ok: true });
});

test('validateShipIssueSkill fails when the Cursor skill restates wake', () => {
  withCopiedSkills((tmp) => {
    const p = path.join(tmp, CURSOR_SKILL);
    fs.writeFileSync(
      p,
      `${fs.readFileSync(p, 'utf8')}\nnode scripts/issue_pipeline_wake.js --issue <n>\n`,
    );
    assert.throws(() => validateShipIssueSkill(tmp), /must not restate/);
  });
});

test('validateShipIssueSkill fails when the Claude mirror loses delegation link', () => {
  withCopiedSkills((tmp) => {
    const p = path.join(tmp, CLAUDE_SKILL);
    const text = fs.readFileSync(p, 'utf8');
    fs.writeFileSync(
      p,
      text.replace(/\]\(\.\.\/\.\.\/\.\.\/\.cursor\/skills\/ship-issue\/SKILL\.md\)/, ']()'),
    );
    assert.throws(() => validateShipIssueSkill(tmp), /must link-delegate/);
  });
});

test('validateShipIssueSkill fails when delivery exit contract is missing', () => {
  withCopiedSkills((tmp) => {
    const p = path.join(tmp, '.cursor/skills/delivery-issue/SKILL.md');
    fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('## Exit contract', ''));
    assert.throws(() => validateShipIssueSkill(tmp), /Exit contract/);
  });
});
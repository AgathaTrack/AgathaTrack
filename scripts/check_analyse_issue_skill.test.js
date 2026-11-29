#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  validateAnalyseIssueSkill,
  CURSOR_SKILL,
  CLAUDE_SKILL,
} = require('./lib/analyse_issue_skill_policy');

const REPO_ROOT = path.resolve(__dirname, '..');

function withCopiedSkills(run) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'analyse-issue-skill-'));
  try {
    for (const rel of [
      CURSOR_SKILL,
      CLAUDE_SKILL,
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

test('validateAnalyseIssueSkill passes on the live repo', () => {
  assert.deepEqual(validateAnalyseIssueSkill(REPO_ROOT), { ok: true });
});

test('validateAnalyseIssueSkill fails when the Cursor exit contract is removed', () => {
  withCopiedSkills((tmp) => {
    const p = path.join(tmp, CURSOR_SKILL);
    fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('## Exit contract', ''));
    assert.throws(() => validateAnalyseIssueSkill(tmp), /missing required marker/);
  });
});

test('validateAnalyseIssueSkill fails when the Claude mirror restates the wake command', () => {
  withCopiedSkills((tmp) => {
    const p = path.join(tmp, CLAUDE_SKILL);
    fs.writeFileSync(
      p,
      `${fs.readFileSync(p, 'utf8')}\nnode scripts/issue_pipeline_wake.js --issue <n>\n`,
    );
    assert.throws(() => validateAnalyseIssueSkill(tmp), /must not restate/);
  });
});

test('validateAnalyseIssueSkill fails when the Claude delegation link is broken', () => {
  withCopiedSkills((tmp) => {
    const p = path.join(tmp, CLAUDE_SKILL);
    const text = fs.readFileSync(p, 'utf8');
    fs.writeFileSync(
      p,
      text.replace(/\]\(\.\.\/\.\.\/\.\.\/\.cursor\/skills\/analyse-issue\/SKILL\.md\)/, ']()'),
    );
    assert.throws(() => validateAnalyseIssueSkill(tmp), /must link-delegate/);
  });
});

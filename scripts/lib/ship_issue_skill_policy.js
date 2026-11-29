'use strict';

/**
 * Invariants for `.cursor/skills/ship-issue/SKILL.md` and the Claude mirror.
 * The router must link legs and exit contracts without restating wake, labels, babysit gates, or stop tables.
 * @module scripts/lib/ship_issue_skill_policy
 */

const fs = require('fs');
const path = require('path');

const CURSOR_SKILL = '.cursor/skills/ship-issue/SKILL.md';
const CLAUDE_SKILL = '.claude/skills/ship-issue/SKILL.md';
const ANALYSE_CURSOR = '.cursor/skills/analyse-issue/SKILL.md';
const DELIVERY_CURSOR = '.cursor/skills/delivery-issue/SKILL.md';

const CURSOR_MARKERS = [
  'disable-model-invocation: true',
  '## Router',
  'analyse-issue/SKILL.md',
  'delivery-issue/SKILL.md',
  '## Exit contract',
  '## Park rule',
  'Parked on',
];

const FORBIDDEN_RESTATE = [
  /issue_pipeline_wake\.js/,
  /--add-label/,
  /babysit_pr_reviews\.js gate/,
  /babysit_pr_reviews\.js wait/,
  /\|\s*`Blocked`\s*\/\s*state\s*\|/,
  /## Stop conditions/,
];

const CLAUDE_DELEGATE_LINK =
  /\[[^\]]*\]\(\.\.\/\.\.\/\.\.\/\.cursor\/skills\/ship-issue\/SKILL\.md\)/;

const CLAUDE_MARKERS = ['Read and follow', 'ScheduleWakeup'];

const EXIT_HEADING = '## Exit contract';

function markerLabel(marker) {
  if (typeof marker === 'string') return `literal:${marker}`;
  return `/${marker.source}/`;
}

function assertMarkers(text, markers, label) {
  const missing = [];
  for (const marker of markers) {
    if (typeof marker === 'string') {
      if (!text.includes(marker)) missing.push(markerLabel(marker));
    } else if (!marker.test(text)) {
      missing.push(markerLabel(marker));
    }
  }
  if (missing.length) {
    throw new Error(`${label}: missing required marker(s): ${missing.join(', ')}`);
  }
}

function assertNoForbidden(text, patterns, label) {
  for (const pattern of patterns) {
    if (pattern.test(text)) {
      throw new Error(`${label}: must not restate leg procedure (${pattern.source})`);
    }
  }
}

function readRepoFile(root, relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`missing file: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8');
}

/**
 * @param {string} [repoRoot]
 * @returns {{ ok: true }}
 */
function validateShipIssueSkill(repoRoot = path.resolve(__dirname, '../..')) {
  const cursorText = readRepoFile(repoRoot, CURSOR_SKILL);
  assertMarkers(cursorText, CURSOR_MARKERS, CURSOR_SKILL);
  assertNoForbidden(cursorText, FORBIDDEN_RESTATE, CURSOR_SKILL);

  const analyseText = readRepoFile(repoRoot, ANALYSE_CURSOR);
  const deliveryText = readRepoFile(repoRoot, DELIVERY_CURSOR);
  if (!analyseText.includes(EXIT_HEADING)) {
    throw new Error(`${ANALYSE_CURSOR}: missing ${EXIT_HEADING} (router dependency)`);
  }
  if (!deliveryText.includes(EXIT_HEADING)) {
    throw new Error(`${DELIVERY_CURSOR}: missing ${EXIT_HEADING} (router dependency)`);
  }

  const claudeText = readRepoFile(repoRoot, CLAUDE_SKILL);
  assertMarkers(claudeText, CLAUDE_MARKERS, CLAUDE_SKILL);
  assertNoForbidden(claudeText, FORBIDDEN_RESTATE, CLAUDE_SKILL);
  if (!CLAUDE_DELEGATE_LINK.test(claudeText)) {
    throw new Error(
      `${CLAUDE_SKILL}: must link-delegate to ${CURSOR_SKILL} via ../../../.cursor/skills/ship-issue/SKILL.md`,
    );
  }

  return { ok: true };
}

module.exports = {
  CURSOR_SKILL,
  CLAUDE_SKILL,
  FORBIDDEN_RESTATE,
  CLAUDE_DELEGATE_LINK,
  validateShipIssueSkill,
};
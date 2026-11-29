'use strict';

/**
 * Invariants for `.cursor/skills/analyse-issue/SKILL.md` and the Claude mirror.
 * Also requires the `## Exit contract` heading on both leg skills (ship-issue depends on it).
 * @module scripts/lib/analyse_issue_skill_policy
 */

const fs = require('fs');
const path = require('path');

const CURSOR_SKILL = '.cursor/skills/analyse-issue/SKILL.md';
const CLAUDE_SKILL = '.claude/skills/analyse-issue/SKILL.md';
const DELIVERY_CURSOR_SKILL = '.cursor/skills/delivery-issue/SKILL.md';

const CURSOR_MARKERS = [
  'mission=analyse',
  'disable-model-invocation: true',
  'analyse-only',
  'issue_pipeline_wake.js --issue <n> --mission analyse',
  '## Exit contract',
];

const DELIVERY_EXIT_MARKERS = ['## Exit contract', '| **Done** |', '| **Handoff** |', '| **Blocked** |'];

/** The Claude mirror must be a thin wrapper: one canonical link to the Cursor source. */
const CLAUDE_DELEGATE_LINK =
  /\[[^\]]*\]\(\.\.\/\.\.\/\.\.\/\.cursor\/skills\/analyse-issue\/SKILL\.md\)/;

/** A wrapper must not restate the engine wake command or stage writes. */
const FORBIDDEN_CLAUDE_RESTATE = /issue_pipeline_wake\.js|--add-label|--mission analyse/;

const CLAUDE_MARKERS = ['Read and follow', 'ScheduleWakeup'];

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
function validateAnalyseIssueSkill(repoRoot = path.resolve(__dirname, '../..')) {
  const cursorText = readRepoFile(repoRoot, CURSOR_SKILL);
  assertMarkers(cursorText, CURSOR_MARKERS, CURSOR_SKILL);

  const deliveryText = readRepoFile(repoRoot, DELIVERY_CURSOR_SKILL);
  assertMarkers(deliveryText, DELIVERY_EXIT_MARKERS, DELIVERY_CURSOR_SKILL);

  const claudeText = readRepoFile(repoRoot, CLAUDE_SKILL);
  assertMarkers(claudeText, CLAUDE_MARKERS, CLAUDE_SKILL);
  if (!CLAUDE_DELEGATE_LINK.test(claudeText)) {
    throw new Error(
      `${CLAUDE_SKILL}: must link-delegate to ${CURSOR_SKILL} via ../../../.cursor/skills/analyse-issue/SKILL.md`,
    );
  }
  if (FORBIDDEN_CLAUDE_RESTATE.test(claudeText)) {
    throw new Error(`${CLAUDE_SKILL}: must not restate the engine wake or label procedure`);
  }

  return { ok: true };
}

module.exports = {
  CURSOR_SKILL,
  CLAUDE_SKILL,
  CLAUDE_DELEGATE_LINK,
  FORBIDDEN_CLAUDE_RESTATE,
  validateAnalyseIssueSkill,
};

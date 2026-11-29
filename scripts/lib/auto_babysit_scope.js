'use strict';

/**
 * R1 scope for issue-pipeline babysit (issue-pipeline-babysit-gap.md): pipeline logins and
 * authors in the issue's merged linked-pr set (`prAuthors`).
 * @module scripts/lib/auto_babysit_scope
 */

const PIPELINE_LOGINS = new Set(['pawpet-claude', 'pawpet-bot']);

const REFS_ISSUE_RE = /\b(?:fixes|closes|resolves|refs)\s+#(\d+)\b/gi;

function parseLinkedIssueNumbers(text) {
  const out = new Set();
  const raw = String(text || '');
  REFS_ISSUE_RE.lastIndex = 0;
  let match;
  while ((match = REFS_ISSUE_RE.exec(raw)) !== null) {
    const number = Number(match[1]);
    if (Number.isInteger(number) && number > 0) {
      out.add(number);
    }
  }
  return [...out];
}

function isPipelineLogin(login) {
  return PIPELINE_LOGINS.has(String(login || '').trim().toLowerCase());
}

/**
 * @param {{ author?: string, prAuthors?: Iterable<string> }} params
 */
function inAutoBabysitR1Scope({ author, prAuthors }) {
  if (isPipelineLogin(author)) {
    return true;
  }
  const login = String(author || '').trim().toLowerCase();
  if (!login) {
    return false;
  }
  for (const name of prAuthors || []) {
    if (String(name).trim().toLowerCase() === login) {
      return true;
    }
  }
  return false;
}

const VISIBILITY_MARKER = 'auto-babysit:dry-run';

function buildDryRunVisibilityBody({ prNumber, inScope, liveEnabled, reasons, summaryLines }) {
  const lines = [
    `<!-- ${VISIBILITY_MARKER} -->`,
    '**Auto babysit (read-only dry-run)**',
    '',
    `PR #${prNumber}: ${inScope ? 'in R1 pipeline scope' : 'outside R1 pipeline scope'}.`,
    `Live \`pipeline-claude-run\` dispatch: ${liveEnabled ? 'enabled' : 'off'} (\`AUTO_BABYSIT_LIVE\`).`,
  ];
  if (reasons?.length) {
    lines.push('', '**Why dry-run:**', ...reasons.map((r) => `- ${r}`));
  }
  if (summaryLines?.length) {
    lines.push('', '**Dry-run summary:**', '```', ...summaryLines, '```');
  } else {
    lines.push('', '_No dry-run script output captured._');
  }
  lines.push('', 'Engine `progress.babysit-*` on a linked `busy` issue remains the unattended fallback.');
  return lines.join('\n');
}

module.exports = {
  PIPELINE_LOGINS,
  parseLinkedIssueNumbers,
  isPipelineLogin,
  inAutoBabysitR1Scope,
  VISIBILITY_MARKER,
  buildDryRunVisibilityBody,
};
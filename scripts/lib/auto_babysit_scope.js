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

/** GitHub issue/PR comment body limit (leave headroom for API overhead). */
const MAX_COMMENT_CHARS = 62_000;
const MAX_SUMMARY_LINES = 20;
const MAX_SUMMARY_LINE_CHARS = 400;

function trimSummaryLines(summaryLines) {
  return (summaryLines || [])
    .slice(-MAX_SUMMARY_LINES)
    .map((line) => {
      const raw = String(line).replace(/\r/g, '');
      if (raw.length <= MAX_SUMMARY_LINE_CHARS) {
        return raw;
      }
      return `${raw.slice(0, MAX_SUMMARY_LINE_CHARS - 1)}…`;
    });
}

function buildDryRunVisibilityBody({ prNumber, inScope, liveEnabled, reasons, summaryLines }) {
  const trimmed = trimSummaryLines(summaryLines);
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
  if (trimmed.length) {
    lines.push('', '**Dry-run summary:**', '```', ...trimmed, '```');
  } else {
    lines.push('', '_No dry-run script output captured._');
  }
  lines.push('', 'Engine `progress.babysit-*` on a linked `busy` issue remains the unattended fallback.');
  let body = lines.join('\n');
  if (body.length > MAX_COMMENT_CHARS) {
    const notice = `_Dry-run log truncated (${body.length} chars → ${MAX_COMMENT_CHARS}). See Actions job log for full \`universal_babysit.sh --dry-run\` output._`;
    const head = lines.slice(0, lines.indexOf('**Dry-run summary:**') + 1);
    const budget = MAX_COMMENT_CHARS - head.join('\n').length - notice.length - 20;
    const block = ['```', ...trimmed, '```'].join('\n');
    const clipped =
      block.length > budget
        ? `${block.slice(0, Math.max(0, budget - 4))}\n…\n\`\`\``
        : block;
    body = [...head, clipped, '', notice, '', lines[lines.length - 1]].join('\n');
  }
  return body.slice(0, MAX_COMMENT_CHARS);
}

module.exports = {
  PIPELINE_LOGINS,
  parseLinkedIssueNumbers,
  isPipelineLogin,
  inAutoBabysitR1Scope,
  VISIBILITY_MARKER,
  buildDryRunVisibilityBody,
};
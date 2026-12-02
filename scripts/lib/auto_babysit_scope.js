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

const FALLBACK_FOOTER =
  'Engine `progress.babysit-*` on a linked `busy` issue remains the unattended fallback.';
const MAX_REASON_LINE_CHARS = 500;

function fitReasonLines(reasons, maxChars) {
  if (!reasons?.length || maxChars <= 0) {
    return [];
  }
  const out = [];
  let used = 0;
  const list = reasons || [];
  for (let i = 0; i < list.length; i += 1) {
    let raw = String(list[i]).replace(/\r/g, '');
    if (raw.length > MAX_REASON_LINE_CHARS) {
      raw = `${raw.slice(0, MAX_REASON_LINE_CHARS - 1)}…`;
    }
    let line = `- ${raw}`;
    const next = used + line.length + (out.length ? 1 : 0);
    if (next > maxChars) {
      const omitted = list.length - i;
      if (omitted > 0) {
        const tail = `- _…${omitted} more reason line(s) omitted._`;
        if (used + tail.length + 1 <= maxChars) {
          out.push(tail);
        }
      }
      break;
    }
    out.push(line);
    used = next;
  }
  return out;
}

function buildDryRunVisibilityBody({ prNumber, inScope, liveEnabled, reasons, summaryLines }) {
  const trimmed = trimSummaryLines(summaryLines);
  const header = [
    `<!-- ${VISIBILITY_MARKER} -->`,
    '**Auto babysit (read-only dry-run)**',
    '',
    `PR #${prNumber}: ${inScope ? 'in R1 pipeline scope' : 'outside R1 pipeline scope'}.`,
    `Live \`pipeline-claude-run\` dispatch: ${liveEnabled ? 'enabled' : 'off'} (\`AUTO_BABYSIT_LIVE\`).`,
  ];

  const assemble = ({ reasonLines, summarySection, notice }) => {
    const parts = [...header];
    if (reasonLines.length) {
      parts.push('', '**Why dry-run:**', ...reasonLines);
    }
    if (summarySection) {
      parts.push('', summarySection);
    } else if (!trimmed.length) {
      parts.push('', '_No dry-run script output captured._');
    }
    if (notice) {
      parts.push('', notice);
    }
    parts.push('', FALLBACK_FOOTER);
    return parts.join('\n');
  };

  const headerLen = header.join('\n').length;
  const footerBlock = `\n\n${FALLBACK_FOOTER}`;
  const noticeTemplate = (fromLen) =>
    `_Dry-run log truncated (${fromLen} chars → ${MAX_COMMENT_CHARS}). See Actions job log for full \`universal_babysit.sh --dry-run\` output._`;

  const maxReasonBudget = Math.min(8_000, Math.max(500, Math.floor((MAX_COMMENT_CHARS - headerLen) * 0.2)));

  function mapReasonLine(r) {
    let raw = String(r).replace(/\r/g, '');
    if (raw.length > MAX_REASON_LINE_CHARS) {
      raw = `${raw.slice(0, MAX_REASON_LINE_CHARS - 1)}…`;
    }
    return `- ${raw}`;
  }

  let reasonLines = (reasons || []).map(mapReasonLine);

  let summarySection = '';
  if (trimmed.length) {
    summarySection = ['**Dry-run summary:**', '```', ...trimmed, '```'].join('\n');
  }

  let body = assemble({ reasonLines, summarySection, notice: null });
  if (body.length <= MAX_COMMENT_CHARS) {
    return body;
  }

  const notice = noticeTemplate(body.length);
  reasonLines = fitReasonLines(reasons, maxReasonBudget);

  const fixedLen = header.join('\n').length + footerBlock.length + 2 + notice.length + 2;
  let summaryBudget = MAX_COMMENT_CHARS - fixedLen;
  if (reasonLines.length) {
    const reasonBlock = ['', '**Why dry-run:**', ...reasonLines].join('\n');
    summaryBudget -= reasonBlock.length;
  }
  summaryBudget = Math.max(0, summaryBudget);

  if (trimmed.length && summaryBudget > '**Dry-run summary:**\n```\n```'.length) {
    const fenceOverhead = '**Dry-run summary:**\n```\n\n```'.length;
    const innerBudget = summaryBudget - fenceOverhead;
    let inner = trimmed.join('\n');
    if (inner.length > innerBudget) {
      inner = `${inner.slice(0, Math.max(0, innerBudget - 4))}\n…`;
    }
    summarySection = `**Dry-run summary:**\n\`\`\`\n${inner}\n\`\`\``;
  } else if (trimmed.length) {
    summarySection = '**Dry-run summary:**\n_(output omitted — comment size limit.)_';
  } else {
    summarySection = '';
  }

  body = assemble({ reasonLines, summarySection: summarySection || null, notice });
  if (body.length > MAX_COMMENT_CHARS) {
    reasonLines = fitReasonLines(reasons, Math.max(200, Math.floor(maxReasonBudget / 2)));
    body = assemble({ reasonLines, summarySection: summarySection || null, notice });
  }
  if (body.length > MAX_COMMENT_CHARS) {
    body = assemble({ reasonLines: [], summarySection: null, notice });
  }
  return body;
}

const ELIGIBILITY_MARKER = 'auto-babysit:eligibility';

/**
 * Lightweight "not launched" comment (GH-04a). One per PR revision and reason: the marker carries both,
 * so the caller can skip the post when an identical one already exists.
 * @param {{ prNumber: number, sha: string, reasonKey: string, reasons: string[] }} params
 */
function buildEligibilityBody({ prNumber, sha, reasonKey, reasons }) {
  const shortSha = String(sha || '').slice(0, 12) || 'unknown';
  return [
    `<!-- ${ELIGIBILITY_MARKER} sha=${sha || 'unknown'} reasons=${reasonKey} -->`,
    '**Auto babysit: not launched**',
    '',
    `PR #${prNumber} at \`${shortSha}\` has no authorized driver for automatic babysitting.`,
    '',
    '**Why:**',
    ...fitReasonLines(reasons, MAX_COMMENT_CHARS - 1_000),
    '',
    'Posted once per revision and reason. A new push, or a different reason, posts again.',
    '',
    FALLBACK_FOOTER,
  ].join('\n');
}

module.exports = {
  PIPELINE_LOGINS,
  parseLinkedIssueNumbers,
  isPipelineLogin,
  inAutoBabysitR1Scope,
  VISIBILITY_MARKER,
  ELIGIBILITY_MARKER,
  buildDryRunVisibilityBody,
  buildEligibilityBody,
};
'use strict';

const { linksIssue } = require('./list_linked_prs');

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'for',
  'in',
  'issue',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

const JACCARD_BLOCK = 0.6;

function normalizeTitleTokens(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !STOP_WORDS.has(word));
}

function jaccardSimilarity(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size === 0 && b.size === 0) {
    return 1;
  }
  let inter = 0;
  for (const token of a) {
    if (b.has(token)) {
      inter += 1;
    }
  }
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : inter / union;
}

function refsIssueNumbers(pr) {
  const out = new Set();
  const texts = [pr.body, pr.title].filter(Boolean);
  const pattern = /\b(?:fixes|closes|resolves|refs)\s+#(\d+)\b/gi;
  for (const text of texts) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(String(text))) !== null) {
      const number = Number(match[1]);
      if (Number.isInteger(number) && number > 0) {
        out.add(number);
      }
    }
  }
  return out;
}

/**
 * Issue numbers a PR closes with a closing keyword (`Closes #n`, `Fixes #n`, `Resolves #n`). AGENTS.md
 * requires `Refs #n` on delivery PRs, so a closing keyword is a second delivery claiming the issue.
 */
function closingKeywordIssueNumbers(pr) {
  const out = new Set();
  const texts = [pr.body, pr.title].filter(Boolean);
  const pattern = /\b(?:fixes|closes|resolves)\s+#(\d+)\b/gi;
  for (const text of texts) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(String(text))) !== null) {
      const number = Number(match[1]);
      if (Number.isInteger(number) && number > 0) {
        out.add(number);
      }
    }
  }
  return out;
}

/**
 * Throws when `gh pr list` may have returned a truncated page. A truncated list hides open PRs from the
 * guard, so the guard must refuse rather than pass (fail closed).
 */
function assertOpenPrListComplete(openPrs, limit) {
  if (Array.isArray(openPrs) && openPrs.length >= limit) {
    throw new Error(
      `open PR list returned ${openPrs.length} entries (limit ${limit}); the duplicate guard cannot see all open PRs. Re-run with --json-prs or after closing stale PRs.`,
    );
  }
}

/** Issue number embedded in a branch name (e.g. `cursor/issue-NNNN-slug`). */
function issueInBranchName(branch, taskId) {
  if (!Number.isInteger(taskId) || taskId < 1) {
    return false;
  }
  const name = String(branch || '');
  return new RegExp(`(?:^|[-_/])issue[-_]${taskId}(?:[-_/]|$)`, 'i').test(name);
}

/** Leading `#n` in a PR title (task id in title, distinct from body `Refs`). */
function leadingIssueInTitle(title, taskId) {
  if (!Number.isInteger(taskId) || taskId < 1) {
    return false;
  }
  return new RegExp(`^#${taskId}\\b`, 'i').test(String(title || '').trim());
}

function prSharesTaskId(pr, taskId) {
  if (!Number.isInteger(taskId) || taskId < 1) {
    return false;
  }
  const head = pr.headRefName || pr.head || '';
  return issueInBranchName(head, taskId) || leadingIssueInTitle(pr.title, taskId);
}

function prRefsOverlap(pr, taskId) {
  if (!Number.isInteger(taskId) || taskId < 1) {
    return false;
  }
  return refsIssueNumbers(pr).has(taskId);
}

/**
 * @returns {{ exitCode: 0|2, level: 'ok'|'warn'|'block', messages: string[], match?: object }}
 */
function evaluateDuplicateOpenPr({
  openPrs,
  taskId,
  headBranch,
  baseBranch,
  proposedTitle,
  integrationBranch = null,
  force = false,
}) {
  const messages = [];
  const normalizedBase = String(baseBranch || '').trim();
  const normalizedHead = String(headBranch || '').trim();
  const titleTokens = normalizeTitleTokens(proposedTitle);
  const exemptIntegration = integrationBranch ? String(integrationBranch).trim() : null;

  let warnRefsOnly = false;
  let warnTaskDifferentBase = false;

  for (const pr of openPrs || []) {
    if (!pr || pr.state === 'closed') {
      continue;
    }
    const prHead = String(pr.headRefName || pr.head || '').trim();
    const prBase = String(pr.baseRefName || pr.base || '').trim();
    if (prHead === normalizedHead) {
      continue;
    }
    if (exemptIntegration && prHead === exemptIntegration) {
      continue;
    }

    const sameBase = prBase === normalizedBase;
    const sharesTask = prSharesTaskId(pr, taskId);
    const refsOverlap = prRefsOverlap(pr, taskId);
    const closesTask = closingKeywordIssueNumbers(pr).has(taskId);
    const prTokens = normalizeTitleTokens(pr.title);
    // Two titles with no words left after stop-word removal are not similar (Jaccard of two empty sets is 1).
    const similarity = titleTokens.length && prTokens.length ? jaccardSimilarity(titleTokens, prTokens) : 0;

    if (sameBase && closesTask) {
      if (force) {
        continue;
      }
      return {
        exitCode: 2,
        level: 'block',
        messages: [
          `duplicate open PR #${pr.number} into ${normalizedBase} closes task #${taskId} with a closing keyword (head ${prHead}); delivery PRs use Refs.`,
        ],
        match: { pr, reason: 'closing-keyword-same-base' },
      };
    }

    if (sameBase && sharesTask) {
      if (force) {
        continue;
      }
      return {
        exitCode: 2,
        level: 'block',
        messages: [
          `duplicate open PR #${pr.number} into ${normalizedBase} already shares task id #${taskId} (head ${prHead}).`,
        ],
        match: { pr, reason: 'task-id-same-base' },
      };
    }

    if (sameBase && similarity >= JACCARD_BLOCK) {
      if (force) {
        continue;
      }
      return {
        exitCode: 2,
        level: 'block',
        messages: [
          `duplicate open PR #${pr.number} into ${normalizedBase} has similar title (Jaccard ${similarity.toFixed(2)} >= ${JACCARD_BLOCK}).`,
        ],
        match: { pr, reason: 'title-jaccard', similarity },
      };
    }

    if (sameBase && refsOverlap && !sharesTask) {
      warnRefsOnly = true;
      messages.push(
        `warn: open PR #${pr.number} into ${normalizedBase} refs issue #${taskId} (head ${prHead}); allowed, distinct from task id in branch/title.`,
      );
      continue;
    }

    if (!sameBase && closesTask) {
      warnTaskDifferentBase = true;
      messages.push(
        `warn: open PR #${pr.number} closes task #${taskId} into ${prBase} (different base than ${normalizedBase}; allowed for light-plan release).`,
      );
    } else if (!sameBase && sharesTask) {
      warnTaskDifferentBase = true;
      messages.push(
        `warn: open PR #${pr.number} shares task id #${taskId} into ${prBase} (different base than ${normalizedBase}; allowed for light-plan release).`,
      );
    } else if (!sameBase && refsOverlap) {
      warnRefsOnly = true;
      messages.push(
        `warn: open PR #${pr.number} refs issue #${taskId} into ${prBase} (different base than ${normalizedBase}).`,
      );
    }
  }

  if (warnTaskDifferentBase || warnRefsOnly) {
    return { exitCode: 0, level: 'warn', messages };
  }

  return { exitCode: 0, level: 'ok', messages };
}

module.exports = {
  STOP_WORDS,
  JACCARD_BLOCK,
  normalizeTitleTokens,
  jaccardSimilarity,
  refsIssueNumbers,
  issueInBranchName,
  leadingIssueInTitle,
  prSharesTaskId,
  prRefsOverlap,
  closingKeywordIssueNumbers,
  assertOpenPrListComplete,
  linksIssue,
  evaluateDuplicateOpenPr,
};
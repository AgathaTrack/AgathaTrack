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
    const similarity = jaccardSimilarity(titleTokens, normalizeTitleTokens(pr.title));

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

    if (!sameBase && sharesTask) {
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
  linksIssue,
  evaluateDuplicateOpenPr,
};
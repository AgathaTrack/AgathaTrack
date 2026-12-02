'use strict';

/**
 * Duplicate open-PR guard (#2907), logic only. The CLI is scripts/check_duplicate_open_pr.js.
 *
 * For one candidate PR (the caller's), it checks every OPEN PR and classifies each:
 *   - ignore: the caller's own PR (same head and base), or a PR in the caller's integration programme
 *     (the same non-`main` base: light-plan and execute-plan phase PRs legitimately share one);
 *   - block:  the other PR shares a task id (in its title or body), or its normalised title is at
 *             least JACCARD_BLOCK similar to the caller's title;
 *   - warn:   the other PR only `Refs` the same issue. Refs alone never blocks.
 */

const JACCARD_BLOCK = 0.6;
const CONVENTIONAL_PREFIX = /^\s*[a-z]+(\([^)]*\))?!?:\s*/i;
const TRAILING_PR_NUMBER = /\(#\d+\)\s*$/;

/** Lowercase word tokens of a title, without a conventional-commit prefix or a trailing `(#n)`. */
function normaliseTitle(title) {
  return String(title || '')
    .replace(CONVENTIONAL_PREFIX, '')
    .replace(TRAILING_PR_NUMBER, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Jaccard similarity of two normalised titles, 0..1. */
function titleSimilarity(a, b) {
  const left = new Set(normaliseTitle(a));
  const right = new Set(normaliseTitle(b));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) {
    if (right.has(token)) shared += 1;
  }
  return shared / (left.size + right.size - shared);
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole-token match for a task id such as `S13`, `D-CAL-010` or `DEBT-D-FAM P0`. Whitespace inside
 * the id matches any run of whitespace. `S1` does not match `S13`, and `D-CAL-010` does not match `D-CAL-0100`.
 */
function taskIdPattern(task) {
  const parts = String(task).trim().split(/\s+/).map(escapeRegExp);
  return new RegExp(`(?<![A-Za-z0-9-])${parts.join('\\s+')}(?![A-Za-z0-9-])`, 'i');
}

function mentionsTask(pr, task) {
  const pattern = taskIdPattern(task);
  return pattern.test(pr.title || '') || pattern.test(pr.body || '');
}

/** Issue numbers a PR body `Refs`, from each `Refs` line (`Refs #1, #2`). */
function refsIssueNumbers(body) {
  const numbers = new Set();
  for (const line of String(body || '').split(/\r?\n/)) {
    const refs = /\bRefs\b([^\n]*)/i.exec(line);
    if (!refs) continue;
    for (const match of refs[1].matchAll(/#(\d+)/g)) {
      numbers.add(Number(match[1]));
    }
  }
  return numbers;
}

/**
 * @param {object} pr      a GitHub REST pull request (title, body, head.ref, base.ref)
 * @param {object} caller  { head, base, title?, tasks: string[], issues: number[] }
 * @returns {{ verdict: 'ignore'|'block'|'warn'|'ok', reasons: string[] }}
 */
function classifyPull(pr, caller) {
  const headRef = pr.head?.ref;
  const baseRef = pr.base?.ref;
  // A fork PR can reuse the same branch name and base; only the caller's own repository is "self".
  // A missing head repository (deleted fork) or missing caller repository is treated as the same repository.
  const prRepo = pr.head?.repo?.full_name;
  const sameHeadRepo =
    !prRepo || !caller.headRepo || prRepo.toLowerCase() === caller.headRepo.toLowerCase();
  if (headRef === caller.head && baseRef === caller.base && sameHeadRepo) {
    return { verdict: 'ignore', reasons: ['the caller\'s own branch and base'] };
  }
  if (caller.base !== 'main' && baseRef === caller.base) {
    return { verdict: 'ignore', reasons: [`same integration base ${baseRef}`] };
  }

  const blockReasons = [];
  for (const task of caller.tasks || []) {
    if (mentionsTask(pr, task)) blockReasons.push(`shares task id ${task}`);
  }
  if (caller.title) {
    const similarity = titleSimilarity(caller.title, pr.title);
    if (similarity >= JACCARD_BLOCK) {
      blockReasons.push(`title similarity ${similarity.toFixed(2)}`);
    }
  }
  if (blockReasons.length > 0) return { verdict: 'block', reasons: blockReasons };

  const refs = refsIssueNumbers(pr.body);
  const shared = (caller.issues || []).filter((number) => refs.has(number));
  if (shared.length > 0) {
    return { verdict: 'warn', reasons: shared.map((number) => `Refs #${number} (same issue, not a duplicate by itself)`) };
  }
  return { verdict: 'ok', reasons: [] };
}

/**
 * @returns {{ blocks: Array<{pr: object, reasons: string[]}>, warns: Array<{pr: object, reasons: string[]}> }}
 */
function findDuplicates({ pulls, caller }) {
  const blocks = [];
  const warns = [];
  for (const pr of pulls || []) {
    const { verdict, reasons } = classifyPull(pr, caller);
    if (verdict === 'block') blocks.push({ pr, reasons });
    if (verdict === 'warn') warns.push({ pr, reasons });
  }
  return { blocks, warns };
}

module.exports = {
  JACCARD_BLOCK,
  normaliseTitle,
  titleSimilarity,
  taskIdPattern,
  refsIssueNumbers,
  classifyPull,
  findDuplicates,
};

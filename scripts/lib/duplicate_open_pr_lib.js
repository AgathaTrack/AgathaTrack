'use strict';

/**
 * Duplicate open-PR guard (#2907 B). Pure: the CLI passes in the candidate PR and the open PRs from GitHub.
 *
 * Blocks when an open PR from another branch or base (a) shares a task id in its title, or (b) has a
 * normalised-title Jaccard similarity >= 0.6. Warns when the only overlap is a `Refs #n` in the body.
 * A PR into the caller's integration programme (`integrationBranch` as base or head) is exempt.
 */

const SIMILARITY_THRESHOLD = 0.6;
const CONVENTIONAL_PREFIX = /^\s*(?:\[[^\]]*\]\s*)*\w+(?:\([^)]*\))?!?:\s*/;
const STOP_WORDS = new Set(['a', 'an', 'and', 'or', 'of', 'to', 'in', 'for', 'on', 'with', 'from', 'the']);
const TASK_ID = /\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+\b/g;
const ISSUE_REF_IN_TITLE = /#(\d+)\b/g;
const REFS_IN_BODY = /\b(?:refs|closes|fixes|resolves)\s+#(\d+)/gi;

/** Title with the conventional-commit prefix and trailing `(#n)` removed, lower-cased, split to tokens. */
function titleTokens(title) {
  const stripped = String(title || '')
    .replace(CONVENTIONAL_PREFIX, '')
    .replace(/\(#\d+\)\s*$/, '')
    .toLowerCase();
  return new Set(stripped.split(/[^a-z0-9]+/).filter((token) => token && !STOP_WORDS.has(token)));
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/** Task ids in a title: plan/task ids such as `PIPE-V2-D-DELIVER-005` and `#n` issue numbers, plus any explicit ids. */
function taskIds(title, extra = []) {
  const text = String(title || '');
  const ids = new Set(extra.map((id) => String(id).trim()).filter(Boolean));
  for (const match of text.matchAll(TASK_ID)) ids.add(match[0]);
  for (const match of text.matchAll(ISSUE_REF_IN_TITLE)) ids.add(`#${match[1]}`);
  return ids;
}

/** Issue numbers named by `Refs` / `Closes` / `Fixes` / `Resolves` in a body. */
function bodyRefs(body) {
  const refs = new Set();
  for (const match of String(body || '').matchAll(REFS_IN_BODY)) refs.add(`#${match[1]}`);
  return refs;
}

function intersects(a, b) {
  return [...a].filter((item) => b.has(item));
}

/**
 * @param {{title: string, body?: string, branch: string, base: string, tasks?: string[], integrationBranch?: string|null, number?: number|null}} candidate
 * @param {Array<{number: number, title: string, body?: string, html_url?: string, head: {ref: string}, base: {ref: string}}>} openPulls
 * @returns {{status: 'ok'|'warn'|'block', blocks: object[], warns: object[]}}
 */
function findDuplicates(candidate, openPulls) {
  const tasks = taskIds(candidate.title, candidate.tasks || []);
  const refs = bodyRefs(candidate.body);
  const blocks = [];
  const warns = [];
  for (const pull of openPulls || []) {
    if (candidate.number && pull.number === candidate.number) continue;
    const sameBranchAndBase = pull.head?.ref === candidate.branch && pull.base?.ref === candidate.base;
    if (sameBranchAndBase) continue;
    const integration = candidate.integrationBranch;
    if (integration && (pull.base?.ref === integration || pull.head?.ref === integration)) continue;

    const ref = { number: pull.number, title: pull.title, url: pull.html_url || null };
    const sharedTasks = intersects(tasks, taskIds(pull.title));
    if (sharedTasks.length > 0) {
      blocks.push({ ...ref, reason: 'shared-task-id', detail: sharedTasks });
      continue;
    }
    const similarity = jaccard(titleTokens(candidate.title), titleTokens(pull.title));
    if (similarity >= SIMILARITY_THRESHOLD) {
      blocks.push({ ...ref, reason: 'similar-title', detail: Number(similarity.toFixed(2)) });
      continue;
    }
    const sharedRefs = intersects(refs, bodyRefs(pull.body));
    if (sharedRefs.length > 0) {
      warns.push({ ...ref, reason: 'shared-refs', detail: sharedRefs });
    }
  }
  const status = blocks.length > 0 ? 'block' : warns.length > 0 ? 'warn' : 'ok';
  return { status, blocks, warns };
}

module.exports = { findDuplicates, titleTokens, jaccard, taskIds, bodyRefs, SIMILARITY_THRESHOLD };

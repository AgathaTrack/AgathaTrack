'use strict';

/**
 * Base-branch drift vs PR path overlap for owner scope-ack carry-forward.
 * Uses GitHub compare only (no worktree).
 */

const { pathsFromCompareFiles } = require('./execute_plan_own_files');

const COMPARE_FILE_CAP = 300;

function driftPathsOverlapPrPaths(driftPaths, prPaths) {
  const prSet = new Set(prPaths || []);
  for (const p of driftPaths || []) {
    if (prSet.has(p)) return true;
  }
  return false;
}

function pathsEqual(a, b) {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  for (const p of b) {
    if (!setA.has(p)) return false;
  }
  return true;
}

function compareIncomplete(cmp) {
  return Boolean(cmp && (cmp.files_truncated || cmp.commits_truncated));
}

/** Union of paths touched on each commit in a compare range (handles revert on base). */
async function unionPathsFromCompareCommits(client, base, head) {
  const drift = await client.compare(base, head);
  if (compareIncomplete(drift)) return { ok: false, reason: 'compare_incomplete', paths: [] };
  const commits = drift.commits || [];
  if ((drift.ahead_by || 0) > 0 && commits.length === 0) {
    return { ok: false, reason: 'compare_incomplete', paths: [] };
  }
  const paths = new Set();
  for (const c of commits) {
    const commit = await client.getCommit(c.sha);
    const commitFiles = commit.files || [];
    if (commitFiles.length >= COMPARE_FILE_CAP) {
      return { ok: false, reason: 'compare_incomplete', paths: [] };
    }
    for (const f of commitFiles) {
      paths.add(f.filename);
      if (f.previous_filename) paths.add(f.previous_filename);
    }
  }
  return { ok: true, paths: [...paths] };
}

/** Paths touched on the pinned base tip since the merge-base with `approvedHeadSha`. */
async function listBaseDriftPaths(client, { baseSha, approvedHeadSha }) {
  const cmp = await client.compare(baseSha, approvedHeadSha);
  const mergeBase = cmp.merge_base_commit && cmp.merge_base_commit.sha;
  if (!mergeBase) return { ok: false, reason: 'no_merge_base', paths: [] };
  if (compareIncomplete(cmp)) return { ok: false, reason: 'compare_incomplete', paths: [] };
  return unionPathsFromCompareCommits(client, mergeBase, baseSha);
}

/** PR diff vs pinned `baseSha` unchanged between two head SHAs (paths + blob identity at each head). */
async function prLogicalDiffMatches(client, { baseSha, approvedHeadSha, currentHeadSha, prChangedPaths }) {
  const [cmpApproved, cmpCurrent] = await Promise.all([
    client.compare(baseSha, approvedHeadSha),
    client.compare(baseSha, currentHeadSha),
  ]);
  if (compareIncomplete(cmpApproved) || compareIncomplete(cmpCurrent)) return false;
  const pathsApproved = pathsFromCompareFiles(cmpApproved.files || []);
  const pathsCurrent = pathsFromCompareFiles(cmpCurrent.files || []);
  const expected = [...new Set(prChangedPaths || [])].sort();
  const approvedSorted = [...pathsApproved].sort();
  const currentSorted = [...pathsCurrent].sort();
  if (!pathsEqual(approvedSorted, expected) || !pathsEqual(currentSorted, expected)) return false;
  if (expected.length === 0) return true;
  const [shasApproved, shasCurrent] = await Promise.all([
    client.getFileShasAtRef(expected, approvedHeadSha),
    client.getFileShasAtRef(expected, currentHeadSha),
  ]);
  for (const p of expected) {
    if (shasApproved.get(p) !== shasCurrent.get(p)) return false;
  }
  return true;
}

async function canCarryForwardScopeAck(client, { baseRef, approvedHeadSha, currentHeadSha, prChangedPaths }) {
  if (approvedHeadSha === currentHeadSha) return { ok: true };
  const baseSha = await client.getCommitSha(baseRef);
  const drift = await listBaseDriftPaths(client, { baseSha, approvedHeadSha });
  if (!drift.ok) return { ok: false, reason: drift.reason };
  if (driftPathsOverlapPrPaths(drift.paths, prChangedPaths)) {
    return { ok: false, reason: 'base_drift_overlap' };
  }
  const diffMatch = await prLogicalDiffMatches(client, {
    baseSha,
    approvedHeadSha,
    currentHeadSha,
    prChangedPaths,
  });
  if (!diffMatch) return { ok: false, reason: 'pr_diff_changed' };
  return { ok: true };
}

module.exports = {
  COMPARE_FILE_CAP,
  canCarryForwardScopeAck,
  compareIncomplete,
  driftPathsOverlapPrPaths,
  listBaseDriftPaths,
  prLogicalDiffMatches,
  unionPathsFromCompareCommits,
};
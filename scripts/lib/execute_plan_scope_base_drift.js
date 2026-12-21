'use strict';

/**
 * Base-branch drift vs PR path overlap for owner scope-ack carry-forward.
 * Uses GitHub compare only (no worktree).
 */

const { pathsFromCompareFiles } = require('./execute_plan_own_files');

function driftPathsOverlapPrPaths(driftPaths, prPaths) {
  const prSet = new Set(prPaths || []);
  for (const p of driftPaths || []) {
    if (prSet.has(p)) return true;
  }
  return false;
}

/** Paths touched on `baseRef` since the merge-base with `approvedHeadSha`. */
async function listBaseDriftPaths(client, { baseRef, approvedHeadSha }) {
  const cmp = await client.compare(baseRef, approvedHeadSha);
  const mergeBase = cmp.merge_base_commit && cmp.merge_base_commit.sha;
  if (!mergeBase) return { ok: false, reason: 'no_merge_base', paths: [] };
  const drift = await client.compare(mergeBase, baseRef);
  const paths = pathsFromCompareFiles(drift.files || []);
  return { ok: true, paths };
}

/** PR diff vs `baseRef` unchanged between two head SHAs (paths + blob identity at each head). */
async function prLogicalDiffMatches(client, { baseRef, approvedHeadSha, currentHeadSha }) {
  const [cmpApproved, cmpCurrent] = await Promise.all([
    client.compare(baseRef, approvedHeadSha),
    client.compare(baseRef, currentHeadSha),
  ]);
  const pathsApproved = pathsFromCompareFiles(cmpApproved.files || []);
  const pathsCurrent = pathsFromCompareFiles(cmpCurrent.files || []);
  if (pathsApproved.length !== pathsCurrent.length) return false;
  const approvedSet = new Set(pathsApproved);
  for (const p of pathsCurrent) {
    if (!approvedSet.has(p)) return false;
  }
  if (pathsApproved.length === 0) return true;
  const [shasApproved, shasCurrent] = await Promise.all([
    client.getFileShasAtRef(pathsApproved, approvedHeadSha),
    client.getFileShasAtRef(pathsCurrent, currentHeadSha),
  ]);
  for (const p of pathsApproved) {
    if (shasApproved.get(p) !== shasCurrent.get(p)) return false;
  }
  return true;
}

async function canCarryForwardScopeAck(client, { baseRef, approvedHeadSha, currentHeadSha, prChangedPaths }) {
  if (approvedHeadSha === currentHeadSha) return { ok: true };
  const drift = await listBaseDriftPaths(client, { baseRef, approvedHeadSha });
  if (!drift.ok) return { ok: false, reason: drift.reason };
  if (driftPathsOverlapPrPaths(drift.paths, prChangedPaths)) {
    return { ok: false, reason: 'base_drift_overlap' };
  }
  const diffMatch = await prLogicalDiffMatches(client, {
    baseRef,
    approvedHeadSha,
    currentHeadSha,
  });
  if (!diffMatch) return { ok: false, reason: 'pr_diff_changed' };
  return { ok: true };
}

module.exports = {
  canCarryForwardScopeAck,
  driftPathsOverlapPrPaths,
  listBaseDriftPaths,
  prLogicalDiffMatches,
};
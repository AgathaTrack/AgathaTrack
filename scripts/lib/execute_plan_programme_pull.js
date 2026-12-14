'use strict';

const fs = require('fs');
const path = require('path');
const { planIdFromRefs } = require('./execute_plan_plans');

/** Avoid execute_plan_snapshot_v2 (pulls agent-safety-lib); gate only needs schema_version. */
function isV2Snapshot(snapshot) {
  return Boolean(snapshot) && snapshot.schema_version === 2;
}

const PLANS_DIR = path.join(__dirname, '../../.agents/plans');

/**
 * @param {string} planId
 * @returns {object|null}
 */
function loadV2Snapshot(planId) {
  const file = path.join(PLANS_DIR, `${planId}.snapshot.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isV2Snapshot(snapshot) || snapshot.plan_id !== planId) return null;
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * @param {object} snapshot
 * @param {string} headRef
 * @param {string} baseRef
 */
function branchMatchesExecutePlanSnapshot(snapshot, headRef, baseRef) {
  const branches = new Set([snapshot.integration_branch]);
  for (const phase of snapshot.phases || []) {
    if (phase.branch) branches.add(phase.branch);
  }
  const planId = snapshot.plan_id;
  const patterns = [
    new RegExp(`^cursor/${planId}-p\\d+$`),
    new RegExp(`^cursor/${planId}-sync-\\d+$`),
    new RegExp(`^cursor/${planId}-remedial-\\d+$`),
  ];
  const matches = (ref) => {
    if (!ref) return false;
    if (branches.has(ref)) return true;
    return patterns.some((re) => re.test(ref));
  };
  return matches(headRef) || matches(baseRef);
}

/**
 * True when the PR belongs to an execute-plan v2 programme per committed snapshot metadata.
 * @param {object} pull REST pull
 */
function isExecutePlanV2ProgrammePull(pull) {
  const headRef = pull?.head?.ref || '';
  const baseRef = pull?.base?.ref || '';
  const planId = planIdFromRefs({ head_ref: headRef, base_ref: baseRef });
  if (!planId) return false;
  const snapshot = loadV2Snapshot(planId);
  if (!snapshot) return false;
  return branchMatchesExecutePlanSnapshot(snapshot, headRef, baseRef);
}

module.exports = {
  loadV2Snapshot,
  branchMatchesExecutePlanSnapshot,
  isExecutePlanV2ProgrammePull,
};
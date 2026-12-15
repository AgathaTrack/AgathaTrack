'use strict';

const { commitOf } = require('../issue_pipeline_v2_secrets');
const { listLaunchRecords, deliveryMethod } = require('../issue_pipeline_v2_launch');
const { resolveAgent } = require('../issue_pipeline_v2_config');
const { findLatestShipLease, isFreshShipLease, shipLeaseWakeGuard } = require('../issue_pipeline_v2_ship_lease');
const { verifiedReveals, findLaunchVerifiedClaims, DONE } = require('../issue_pipeline_v2_verdict');
const { commentAtMs, isFresh, HOUR, resolveStalledInactivityHours } = require('./pipeline_busy_activity');

const FORCE_MARKER = '<!-- start-work:force -->';

function callerContextFromEnv(env = process.env) {
  const pipelineAgentId = env.PIPELINE_AGENT_ID || null;
  const nonce = env.PIPELINE_RUN_NONCE || null;
  const runNonceCommit = nonce ? commitOf(nonce) : null;
  return { pipelineAgentId, runNonceCommit };
}

function findOwnEngineLaunch(records, caller) {
  if (!caller?.pipelineAgentId) {
    return null;
  }
  const matching = records.filter(
    (record) => record.kind === 'launch' && record.agent === caller.pipelineAgentId && !record.commit,
  );
  return matching.at(-1) || null;
}

function isOwnLaunch(record, caller, ownEngineLaunch) {
  if (!caller) {
    return false;
  }
  if (record.commit && caller.runNonceCommit && record.commit === caller.runNonceCommit) {
    return true;
  }
  if (ownEngineLaunch && record === ownEngineLaunch) {
    return true;
  }
  return false;
}

function hasAuthoredDoneVerdictAfterLaunch(record, comments, config) {
  const agent = resolveAgent(config, record.agent);
  if (!agent) {
    return false;
  }
  const actsAs = String(agent.actsAs || '').toLowerCase();
  for (const comment of comments || []) {
    const at = commentAtMs(comment);
    if (!Number.isFinite(at) || at < record.at) {
      continue;
    }
    const author = String(comment.user?.login || '').toLowerCase();
    if (author !== actsAs) {
      continue;
    }
    const body = comment.body || '';
    const match = DONE.exec(body);
    if (!match) {
      continue;
    }
    if (match[1] !== record.agent) {
      continue;
    }
    if (match[4] === 'complete' || match[4] === 'handoff') {
      return true;
    }
  }
  return false;
}

function launchReportedDone(record, { comments, config, engineLogins, limits }) {
  if (record.kind !== 'launch') {
    return false;
  }
  if (record.purpose === 'doorbell') {
    const ctx = { comments, config, engineLogins, limits };
    const { reveals } = verifiedReveals(ctx);
    const v2 = record.commit && /\bv=2\b/.test(record.comment?.body || '');
    if (
      reveals.some((verdict) => {
        if (verdict.agentId !== record.agent) return false;
        if (verdict.kind !== 'done' && verdict.kind !== 'spec' && verdict.kind !== 'review') return false;
        if (v2 && record.commit) return verdict.commit === record.commit;
        return verdict.launchAt === record.at && verdict.at >= record.at;
      })
    ) {
      return true;
    }
    return findLaunchVerifiedClaims(ctx).some((claim) => {
      if (claim.agentId !== record.agent) return false;
      if (v2 && record.commit) return claim.commit === record.commit;
      return claim.at >= record.at;
    });
  }
  if (record.purpose === 'delivery' || record.purpose === 'babysit' || record.purpose === 'closeout') {
    return hasAuthoredDoneVerdictAfterLaunch(record, comments, config);
  }
  return false;
}

function isLiveLaunch(record, { now, config, issueBody }) {
  if (record.kind !== 'launch') {
    return false;
  }
  const hours = resolveStalledInactivityHours(config, deliveryMethod(issueBody || ''));
  return isFresh(record.at, now, hours * HOUR);
}

function findForeignShipHolder({ comments, now, labels, leaseId, stage }) {
  if (!isFreshShipLease({ comments, now, stage, labels })) {
    return null;
  }
  const latest = findLatestShipLease(comments);
  if (!latest) {
    return null;
  }
  const callerLease = leaseId != null && leaseId !== '' ? String(leaseId) : null;
  if (callerLease && latest.lease === callerLease) {
    return null;
  }
  return { kind: 'ship-lease', lease: latest.lease };
}

function findForeignLaunchHolder({
  comments,
  now,
  config,
  issueBody,
  engineLogins,
  limits,
  caller,
}) {
  const records = listLaunchRecords({ comments, engineLogins }).filter((record) => record.kind === 'launch');
  const ownEngineLaunch = findOwnEngineLaunch(records, caller);
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i];
    if (isOwnLaunch(record, caller, ownEngineLaunch)) {
      continue;
    }
    if (!isLiveLaunch(record, { now, config, issueBody })) {
      continue;
    }
    if (launchReportedDone(record, { comments, config, engineLogins, limits })) {
      continue;
    }
    return {
      kind: 'launch',
      agent: record.agent,
      runId: record.runId,
      purpose: record.purpose,
    };
  }
  return null;
}

/**
 * @returns {{ ok: true } | { ok: false, reason: string, holder: object }}
 */
function evaluateStartWorkClaim({
  comments,
  now = Date.now(),
  config,
  issueBody = '',
  labels = [],
  stage = null,
  engineLogins,
  limits,
  caller,
  leaseId,
  force = false,
}) {
  if (force) {
    return { ok: true };
  }
  // A queued wake that replays a released lease must not claim work again (#2905).
  if (leaseId != null && leaseId !== '' && shipLeaseWakeGuard({ comments, lease: leaseId }).reason === 'released') {
    return {
      ok: false,
      holder: { kind: 'ship-lease-released', lease: String(leaseId) },
      reason: `start-work refused: ship lease ${leaseId} was released by its session. Use a fresh lease id or --force --reason.`,
    };
  }
  const ship = findForeignShipHolder({ comments, now, labels, leaseId, stage });
  if (ship) {
    return {
      ok: false,
      holder: ship,
      reason: `start-work refused: fresh v2:ship lease held by another session (lease=${ship.lease}). Use --force --reason to override.`,
    };
  }
  const launch = findForeignLaunchHolder({
    comments,
    now,
    config,
    issueBody,
    engineLogins,
    limits,
    caller,
  });
  if (launch) {
    const tail = launch.runId ? ` run=${launch.runId}` : '';
    return {
      ok: false,
      holder: launch,
      reason:
        `start-work refused: active pipeline launch by ${launch.agent} (purpose=${launch.purpose}${tail}). ` +
        'Use --force --reason to override.',
    };
  }
  return { ok: true };
}

function buildForceOverrideComment(reason) {
  const text = String(reason || '').trim();
  if (!text) {
    throw new Error('start-work --force requires --reason');
  }
  return [FORCE_MARKER, text].join('\n');
}

/**
 * Close-out and release-work claim gate (A5): same foreign-holder rules as start-work, stage-aware
 * for ship leases.
 */
function evaluateCloseOutClaim(params) {
  return evaluateStartWorkClaim(params);
}

module.exports = {
  FORCE_MARKER,
  callerContextFromEnv,
  findOwnEngineLaunch,
  isOwnLaunch,
  launchReportedDone,
  isLiveLaunch,
  findForeignShipHolder,
  findForeignLaunchHolder,
  evaluateStartWorkClaim,
  evaluateCloseOutClaim,
  buildForceOverrideComment,
  hasAuthoredDoneVerdictAfterLaunch,
};
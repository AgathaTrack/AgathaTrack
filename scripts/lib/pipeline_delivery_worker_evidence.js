'use strict';

const { listLaunchRecords } = require('../issue_pipeline_v2_launch');

const RESUME_OK = /<!--\s*v2:resume\s+agent=([\w-]+)\s+ok=1\b/i;
const AAT_LAUNCH = /<!--\s*v2:aat-launch\b/i;
const AAT_RELAUNCH = /<!--\s*v2:aat-relaunch\b[^>]*\breason=(implementation|quality)\b/i;

/**
 * @param {{ comments?: object[], engineLogins?: string[], pipelineAgentId?: string|null, now?: number, purposeAllow?: string[] }} ctx
 * @returns {{ kind: string, record?: object, at?: number }|null}
 */
function findWorkerAuthority(ctx) {
  const pipelineAgentId = ctx.pipelineAgentId ? String(ctx.pipelineAgentId) : null;
  if (!pipelineAgentId) {
    return null;
  }
  const engine = new Set(ctx.engineLogins || []);
  const comments = ctx.comments || [];
  const purposes = new Set(ctx.purposeAllow || ['delivery', 'babysit', 'closeout', 'resume']);
  const now = ctx.now ?? Date.now();

  const launches = listLaunchRecords({ comments, engineLogins: ctx.engineLogins }).filter(
    (record) => record.kind === 'launch' && purposes.has(record.purpose || 'delivery'),
  );
  for (let i = launches.length - 1; i >= 0; i -= 1) {
    const record = launches[i];
    if (record.agent !== pipelineAgentId) {
      continue;
    }
    if (record.kind === 'launch-failed') {
      continue;
    }
    return { kind: 'launch', record, at: record.at };
  }

  for (let i = comments.length - 1; i >= 0; i -= 1) {
    const comment = comments[i];
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const body = comment.body || '';
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at)) {
      continue;
    }
    const resume = RESUME_OK.exec(body);
    if (resume && resume[1] === pipelineAgentId && purposes.has('resume')) {
      return { kind: 'resume', at };
    }
    if (purposes.has('aat-remediation') && (AAT_RELAUNCH.test(body) || AAT_LAUNCH.test(body))) {
      return { kind: 'aat-remediation', at };
    }
  }

  return null;
}

/**
 * Pending worker launch (engine writes launch-pending before confirm).
 * @param {{ comments?: object[], engineLogins?: string[], pipelineAgentId?: string|null, purposes?: string[] }} ctx
 */
function findPendingWorkerLaunch(ctx) {
  const pipelineAgentId = ctx.pipelineAgentId ? String(ctx.pipelineAgentId) : null;
  if (!pipelineAgentId) {
    return null;
  }
  const purposes = new Set(ctx.purposes || ['delivery']);
  const records = listLaunchRecords({ comments: ctx.comments, engineLogins: ctx.engineLogins }).filter(
    (r) => purposes.has(r.purpose) && r.agent === pipelineAgentId,
  );
  const latest = records.at(-1);
  if (latest?.kind === 'launch-pending') {
    return latest;
  }
  return null;
}

/** @deprecated use findPendingWorkerLaunch */
function findPendingDeliveryLaunch(ctx) {
  return findPendingWorkerLaunch({ ...ctx, purposes: ['delivery'] });
}

function isSupersededOrFailedDeliveryLaunch(latest) {
  if (!latest) {
    return true;
  }
  if (latest.kind === 'launch-failed') {
    return true;
  }
  return false;
}

module.exports = {
  findWorkerAuthority,
  findPendingWorkerLaunch,
  findPendingDeliveryLaunch,
  isSupersededOrFailedDeliveryLaunch,
};
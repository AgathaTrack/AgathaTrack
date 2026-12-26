'use strict';

const { listLaunchRecords } = require('../issue_pipeline_v2_launch');
const { listDeliveryWorkerLaunchRecords } = require('./pipeline_delivery_worker_launch_evidence');
const { DEFAULT_LAUNCH_PURPOSE } = require('./pipeline_launch_default_purpose');

const RESUME_OK = /<!--\s*v2:resume\s+agent=([\w-]+)\s+ok=1\b/i;
const AAT_RELAUNCH = /<!--\s*v2:aat-relaunch\b([^>]*)-->/i;
const DELIVERED = /<!--\s*v2:delivered\b/i;
// `pr=<n>` is the optional delivery PR attribute (PIPE-V2-D-3106-002); a PR-bearing completion still ends authority.
const DONE_COMPLETE =
  /<!--\s*v2:verdict\s+agent=([\w-]+)\s+nonce=[a-f0-9]+\s+kind=done\s+value=complete(?:\s+pr=[1-9]\d*)?\s*-->/i;

function scanAatRelaunchAuthority({ comments, engineLogins, pipelineAgentId }) {
  const engine = new Set(engineLogins || []);
  for (let i = (comments || []).length - 1; i >= 0; i -= 1) {
    const comment = comments[i];
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const relaunch = AAT_RELAUNCH.exec(comment.body || '');
    if (!relaunch) {
      continue;
    }
    const attrs = relaunch[1];
    if (!/\breason=(implementation|quality)\b/i.test(attrs)) {
      continue;
    }
    const agentMatch = /\bagent=([\w-]+)\b/i.exec(attrs);
    if (!agentMatch || agentMatch[1] !== pipelineAgentId) {
      continue;
    }
    if (/\bfailed=1\b/i.test(attrs)) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (Number.isFinite(at)) {
      return { kind: 'aat-remediation', at };
    }
  }
  return null;
}

function aatRelaunchFailedAfter({ comments, engineLogins, pipelineAgentId, sinceAt }) {
  const engine = new Set(engineLogins || []);
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at) || at < sinceAt) {
      continue;
    }
    const relaunch = AAT_RELAUNCH.exec(comment.body || '');
    if (!relaunch) {
      continue;
    }
    const attrs = relaunch[1];
    const agentMatch = /\bagent=([\w-]+)\b/i.exec(attrs);
    if (!agentMatch || agentMatch[1] !== pipelineAgentId) {
      continue;
    }
    if (/\bfailed=1\b/i.test(attrs)) {
      return true;
    }
  }
  return false;
}

function newerDeliveryLaunchForOtherAgent({ comments, engineLogins, pipelineAgentId, sinceAt }) {
  const records = listDeliveryWorkerLaunchRecords({ comments, engineLogins });
  return records.some(
    (record) =>
      record.kind === 'launch' &&
      record.agent &&
      record.agent !== pipelineAgentId &&
      Number.isFinite(record.at) &&
      record.at > sinceAt,
  );
}

function authorityEndedAfter({ comments, engineLogins, agent, sinceAt }) {
  const engine = new Set(engineLogins || []);
  for (const comment of comments || []) {
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at) || at <= sinceAt) {
      continue;
    }
    const body = comment.body || '';
    const login = comment.user?.login;
    if (engine.has(login) && DELIVERED.test(body)) {
      return true;
    }
    const done = DONE_COMPLETE.exec(body);
    if (done && done[1] === agent) {
      return true;
    }
  }
  return false;
}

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
  const purposes = new Set(
    ctx.purposeAllow || [DEFAULT_LAUNCH_PURPOSE, 'babysit', 'closeout', 'resume'].filter(Boolean),
  );

  if (purposes.has('aat-remediation')) {
    return scanAatRelaunchAuthority({ comments, engineLogins: ctx.engineLogins, pipelineAgentId });
  }

  if (DEFAULT_LAUNCH_PURPOSE && purposes.has(DEFAULT_LAUNCH_PURPOSE)) {
    const aat = scanAatRelaunchAuthority({ comments, engineLogins: ctx.engineLogins, pipelineAgentId });
    if (aat) {
      const ended = authorityEndedAfter({
        comments,
        engineLogins: ctx.engineLogins,
        agent: pipelineAgentId,
        sinceAt: aat.at,
      });
      const superseded = newerDeliveryLaunchForOtherAgent({
        comments,
        engineLogins: ctx.engineLogins,
        pipelineAgentId,
        sinceAt: aat.at,
      });
      const failedAfter = aatRelaunchFailedAfter({
        comments,
        engineLogins: ctx.engineLogins,
        pipelineAgentId,
        sinceAt: aat.at,
      });
      if (!ended && !superseded && !failedAfter) {
        return aat;
      }
    }
  }

  const records = listLaunchRecords({ comments, engineLogins: ctx.engineLogins }).filter((record) =>
    purposes.has(record.purpose || 'delivery'),
  );

  let launchRecord = null;
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i];
    if (record.kind === 'launch' && record.agent === pipelineAgentId) {
      launchRecord = record;
      break;
    }
  }

  let resumeAt = null;
  if (purposes.has('resume')) {
    for (const comment of comments) {
      if (!engine.has(comment.user?.login)) {
        continue;
      }
      const resume = RESUME_OK.exec(comment.body || '');
      const at = Date.parse(comment.created_at);
      if (resume && resume[1] === pipelineAgentId && Number.isFinite(at)) {
        if (!resumeAt || at > resumeAt) {
          resumeAt = at;
        }
      }
    }
  }

  const authAt =
    resumeAt && (!launchRecord || resumeAt > launchRecord.at) ? resumeAt : launchRecord?.at ?? null;
  if (!authAt) {
    return null;
  }

  for (const record of records) {
    if (record.at > authAt && record.kind === 'launch' && record.agent !== pipelineAgentId) {
      return null;
    }
  }

  const successfulLaunches = records.filter((record) => record.kind === 'launch');
  const latestLaunch = successfulLaunches.at(-1);
  const resumeIsAuthority = resumeAt && (!launchRecord || resumeAt > launchRecord.at);
  if (!resumeIsAuthority) {
    if (!latestLaunch || latestLaunch.agent !== pipelineAgentId) {
      return null;
    }
  }

  const latest = records.at(-1);
  if (latest?.kind === 'launch-failed' && latest.agent === pipelineAgentId) {
    return null;
  }

  if (authorityEndedAfter({ comments, engineLogins: ctx.engineLogins, agent: pipelineAgentId, sinceAt: authAt })) {
    return null;
  }

  if (resumeIsAuthority) {
    return { kind: 'resume', at: resumeAt };
  }
  return { kind: 'launch', record: launchRecord, at: launchRecord.at };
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

/**
 * Newest engine delivery/babysit launch-pending on the issue (any agent).
 * @param {{ comments?: object[], engineLogins?: string[], purposes?: string[] }} ctx
 */
function findIssuePendingLaunch(ctx) {
  const purposes = new Set(ctx.purposes || ['delivery']);
  const records = listLaunchRecords({ comments: ctx.comments, engineLogins: ctx.engineLogins }).filter((r) =>
    purposes.has(r.purpose),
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
  DEFAULT_LAUNCH_PURPOSE,
  findWorkerAuthority,
  findPendingWorkerLaunch,
  findIssuePendingLaunch,
  findPendingDeliveryLaunch,
  isSupersededOrFailedDeliveryLaunch,
};
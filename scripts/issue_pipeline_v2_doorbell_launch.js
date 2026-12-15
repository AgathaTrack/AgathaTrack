'use strict';

/**
 * Versioned two-phase doorbell launch lifecycle (v=2). Spec, adversarial-review and intent-review
 * doorbells only; delivery/babysit/closeout keep unversioned records in issue_pipeline_v2_launch.js.
 */

const { commitOf } = require('./issue_pipeline_v2_secrets');

const PURPOSE = 'doorbell';
const VERSION = '2';

const MARKER = new RegExp(
  '<!--\\s*v2:(launch-pending|launch|launch-failed|launch-deferred)\\s+' +
    `v=${VERSION}` +
    '(?:\\s+run=([\\w.:-]+))?(?:\\s+agent=([\\w-]+))?(?:\\s+purpose=doorbell)?' +
    '(?:\\s+stage=(To do|In analysis|In Main))?' +
    '(?:\\s+commit=([a-f0-9]{64}))?' +
    '(?:\\s+cursor_agent=([\\w.:-]+))?(?:\\s+reason=([\\w-]+))?\\s*-->',
  'gi',
);

function cleanAgent(value) {
  return String(value || '').replace(/[^\w-]/g, '');
}

function isEdited(comment) {
  const created = comment?.created_at;
  const updated = comment?.updated_at;
  return Boolean(created && updated && created !== updated);
}

function parseRecord(comment) {
  MARKER.lastIndex = 0;
  const match = MARKER.exec(comment.body || '');
  if (!match) return null;
  return {
    kind: match[1].toLowerCase(),
    runId: match[2] || null,
    agent: match[3] || null,
    stage: match[4] || null,
    commit: match[5] ? match[5].toLowerCase() : null,
    cursorAgentId: match[6] || null,
    reason: match[7] || null,
    at: Date.parse(comment.created_at),
    comment,
  };
}

function listVersionedDoorbellRecords({ comments, engineLogins }) {
  const engine = new Set(engineLogins || []);
  return (comments || [])
    .filter((c) => engine.has(c.user?.login))
    .map(parseRecord)
    .filter(Boolean)
    .sort((a, b) => String(a.comment.created_at).localeCompare(String(b.comment.created_at)));
}

function buildLaunchPendingV2({ agent, stage, nonce }) {
  const commit = commitOf(nonce);
  return [
    `<!-- v2:launch-pending v=${VERSION} agent=${cleanAgent(agent)} purpose=${PURPOSE} stage=${stage} commit=${commit} -->`,
    `Launching \`${agent}\` for ${stage} (pending model verification).`,
  ].join('\n');
}

function buildLaunchConfirmedV2({ runId, agent, stage, nonce, cursorAgentId }) {
  const commit = commitOf(nonce);
  const attrs = [
    `v=${VERSION}`,
    `run=${runId}`,
    `agent=${cleanAgent(agent)}`,
    `purpose=${PURPOSE}`,
    `stage=${stage}`,
    `commit=${commit}`,
  ];
  if (cursorAgentId) attrs.push(`cursor_agent=${cursorAgentId}`);
  return [
    `<!-- v2:launch ${attrs.join(' ')} -->`,
    `Started doorbell run for \`${agent}\` (${stage}).`,
  ].join('\n');
}

function buildLaunchFailedV2({ agent, stage, nonce, reason, runId, cursorAgentId }) {
  const commit = commitOf(nonce);
  const attrs = [
    `v=${VERSION}`,
    `agent=${cleanAgent(agent)}`,
    `purpose=${PURPOSE}`,
    `stage=${stage}`,
    `commit=${commit}`,
    `reason=${cleanAgent(reason || 'failed')}`,
  ];
  if (runId) attrs.unshift(`run=${runId}`);
  if (cursorAgentId) attrs.push(`cursor_agent=${cursorAgentId}`);
  return [
    `<!-- v2:launch-failed ${attrs.join(' ')} -->`,
    `Doorbell launch for \`${agent}\` did not complete: ${reason || 'failed'}.`,
  ].join('\n');
}

function buildLaunchDeferredV2({ agent, stage, nonce, reason = 'runner-queued' }) {
  const commit = commitOf(nonce);
  return [
    `<!-- v2:launch-deferred v=${VERSION} agent=${cleanAgent(agent)} purpose=${PURPOSE} stage=${stage} commit=${commit} reason=${cleanAgent(reason)} -->`,
    `Doorbell for \`${agent}\` deferred (${reason}).`,
  ].join('\n');
}

/**
 * Resolve lifecycle states per commit. Returns Map commit -> state object.
 * States: attempted (pending only), pending, confirmed, failed, deferred, invalid.
 */
function resolveDoorbellLifecycles({ comments, engineLogins }) {
  const records = listVersionedDoorbellRecords({ comments, engineLogins });
  const byCommit = new Map();

  for (const record of records) {
    if (!record.commit || !record.agent || !record.stage) continue;
    const key = record.commit;
    let entry = byCommit.get(key);
    if (!entry) {
      entry = {
        commit: key,
        agent: record.agent,
        stage: record.stage,
        pending: null,
        confirmed: null,
        failed: null,
        deferred: null,
        invalidReasons: [],
      };
      byCommit.set(key, entry);
    }
    if (record.agent !== entry.agent || record.stage !== entry.stage) {
      entry.invalidReasons.push('conflicting-identity');
    }
    if (isEdited(record.comment)) {
      entry.invalidReasons.push(`edited-${record.kind}`);
    }
    if (record.kind === 'launch-pending' && !entry.pending) entry.pending = record;
    else if (record.kind === 'launch' && !entry.confirmed) entry.confirmed = record;
    else if (record.kind === 'launch-failed' && !entry.failed) entry.failed = record;
    else if (record.kind === 'launch-deferred' && !entry.deferred) entry.deferred = record;
    else entry.invalidReasons.push(`duplicate-${record.kind}`);
  }

  for (const entry of byCommit.values()) {
    if (entry.confirmed && !entry.pending) entry.invalidReasons.push('orphan-confirm');
    if (entry.failed && !entry.pending) entry.invalidReasons.push('orphan-failure');
    if (entry.deferred && !entry.pending) entry.invalidReasons.push('orphan-deferred');
    const unique = [...new Set(entry.invalidReasons)];
    entry.invalidReasons = unique;
    if (entry.failed && entry.pending) {
      entry.state = 'failed';
    } else if (unique.length > 0) {
      entry.state = 'invalid';
    } else if (entry.failed) {
      entry.state = 'failed';
    } else if (entry.deferred) {
      entry.state = 'deferred';
    } else if (entry.confirmed && entry.pending) {
      entry.state = 'confirmed';
      entry.startedAt = entry.pending.at;
      entry.confirmedAt = entry.confirmed.at;
      entry.runId = entry.confirmed.runId;
      entry.cursorAgentId = entry.confirmed.cursorAgentId;
    } else if (entry.pending) {
      entry.state = 'pending';
      entry.startedAt = entry.pending.at;
    } else {
      entry.state = 'invalid';
      entry.invalidReasons.push('empty');
    }
  }
  return byCommit;
}

function getVerifiedLaunch({ comments, engineLogins, commit }) {
  const life = resolveDoorbellLifecycles({ comments, engineLogins }).get(String(commit || '').toLowerCase());
  if (!life || life.state !== 'confirmed') return null;
  return life;
}

function isLaunchConfirmedForCommit({ comments, engineLogins, commit, agent, stage }) {
  const life = getVerifiedLaunch({ comments, engineLogins, commit });
  if (!life) return false;
  if (agent && life.agent !== agent) return false;
  if (stage && life.stage !== stage) return false;
  return true;
}

/** Indexed confirmed v=2 launches plus legacy unversioned doorbell launch records. */
function buildLaunchIndex({ comments, engineLogins, parseLegacyLaunch }) {
  const index = new Map();
  const lifecycles = resolveDoorbellLifecycles({ comments, engineLogins });
  for (const life of lifecycles.values()) {
    if (life.state !== 'confirmed') continue;
    index.set(life.commit, {
      v2: true,
      agent: life.agent,
      stage: life.stage,
      purpose: PURPOSE,
      startedAt: life.startedAt,
      confirmedAt: life.confirmedAt,
      at: life.startedAt,
      launchAt: life.confirmedAt,
      runId: life.runId,
      cursorAgentId: life.cursorAgentId,
      commit: life.commit,
    });
  }
  if (typeof parseLegacyLaunch === 'function') {
    for (const legacy of parseLegacyLaunch()) {
      if (!legacy.commit || index.has(legacy.commit)) continue;
      if (legacy.v === VERSION) continue;
      index.set(legacy.commit, {
        v2: false,
        agent: legacy.agent,
        stage: legacy.stage,
        purpose: legacy.purpose || PURPOSE,
        startedAt: legacy.at,
        confirmedAt: legacy.at,
        at: legacy.at,
        launchAt: legacy.at,
        runId: legacy.runId,
        commit: legacy.commit,
        nonce: legacy.nonce,
      });
    }
  }
  return index;
}

function hasActivePendingDoorbell({ comments, engineLogins, agentId, stage, sinceMs }) {
  for (const life of resolveDoorbellLifecycles({ comments, engineLogins }).values()) {
    if (life.state !== 'pending') continue;
    if (agentId && life.agent !== agentId) continue;
    if (stage && life.stage !== stage) continue;
    if (Number.isFinite(sinceMs) && life.startedAt < sinceMs) continue;
    return true;
  }
  return false;
}

function hasConfirmedDoorbellSince({ comments, engineLogins, agentId, stage, sinceMs }) {
  for (const life of resolveDoorbellLifecycles({ comments, engineLogins }).values()) {
    if (life.state !== 'confirmed') continue;
    if (agentId && life.agent !== agentId) continue;
    if (stage && life.stage !== stage) continue;
    if (Number.isFinite(sinceMs) && life.confirmedAt < sinceMs) continue;
    return true;
  }
  return false;
}

function hasDoorbellLaunchSince({ comments, engineLogins, agentId, stage, sinceMs, listLaunchRecords }) {
  if (
    hasConfirmedDoorbellSince({ comments, engineLogins, agentId, stage, sinceMs }) ||
    hasActivePendingDoorbell({ comments, engineLogins, agentId, stage, sinceMs })
  ) {
    return true;
  }
  return listLaunchRecords({ comments, engineLogins }).some(
    (record) =>
      record.kind === 'launch' &&
      record.purpose === 'doorbell' &&
      !/\bv=2\b/.test(record.comment?.body || '') &&
      record.agent === agentId &&
      (!stage || record.stage === stage) &&
      record.at >= sinceMs,
  );
}

const DEFAULT_RUNNERS = () => ({
  cursor: require('./pipeline_runners/cursor'),
  claude: require('./pipeline_runners/claude'),
});

/** Missing doorbell record, or adapter `status()` reports failure (#2428 D9). */
async function doorbellRingFailed({
  comments,
  engineLogins,
  config,
  agentId,
  stage,
  sinceMs,
  owner,
  repo,
  token,
  io = {},
  listLaunchRecords,
}) {
  const { resolveAgent } = require('./issue_pipeline_v2_config');
  if (!hasDoorbellLaunchSince({ comments, engineLogins, agentId, stage, sinceMs, listLaunchRecords })) {
    return true;
  }
  const v2 = [...resolveDoorbellLifecycles({ comments, engineLogins }).values()]
    .filter(
      (life) =>
        life.state === 'confirmed' &&
        life.agent === agentId &&
        (!stage || life.stage === stage) &&
        life.confirmedAt >= sinceMs,
    )
    .at(-1);
  const latest =
    v2 && v2.confirmed
      ? { runId: v2.runId, at: v2.confirmedAt }
      : listLaunchRecords({ comments, engineLogins })
          .filter(
            (record) =>
              record.kind === 'launch' &&
              record.purpose === 'doorbell' &&
              !/\bv=2\b/.test(record.comment?.body || '') &&
              record.agent === agentId &&
              (!stage || record.stage === stage) &&
              record.at >= sinceMs,
          )
          .at(-1);
  if (!latest?.runId) return false;
  const runnerName = resolveAgent(config, agentId)?.runner;
  const runners = io.runners || DEFAULT_RUNNERS();
  const runner = runners[runnerName];
  if (!runner?.status) return false;
  try {
    const state = await runner.status({
      runId: latest.runId,
      owner,
      repo,
      deps: { dispatchToken: token, restFn: io.restFn },
    });
    return state === 'failed';
  } catch {
    return false;
  }
}

module.exports = {
  VERSION,
  PURPOSE,
  parseRecord,
  listVersionedDoorbellRecords,
  buildLaunchPendingV2,
  buildLaunchConfirmedV2,
  buildLaunchFailedV2,
  buildLaunchDeferredV2,
  resolveDoorbellLifecycles,
  getVerifiedLaunch,
  isLaunchConfirmedForCommit,
  buildLaunchIndex,
  hasActivePendingDoorbell,
  hasConfirmedDoorbellSince,
  hasDoorbellLaunchSince,
  doorbellRingFailed,
  isEdited,
};
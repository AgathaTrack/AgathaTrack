'use strict';

/**
 * Apply handlers for the engine's `aat-relaunch` and `resume` actions, split out of `applyAction`.
 * Both record the provider agent id (`cursor_agent=`) and run id of a successful launch (#2905).
 * `env` is a thunk returning the applyAction closure: `{ ctx, calls, applied, comment, editComment, assign,
 * unassignPoolAgentsOnIssue }`.
 */

const { buildAatRelaunch } = require('./issue_pipeline_v2_acceptance');
const { randomNonceHex } = require('./issue_pipeline_v2_secrets');
const { buildLaunchRecord } = require('./issue_pipeline_v2_launch');
const { buildResume } = require('./issue_pipeline_v2_release');

async function applyAatRelaunch(action, env) {
  const { ctx, calls, applied, comment, editComment, assign, unassignPoolAgentsOnIssue } = env();
  const reason = action.reason || 'scope';
  const base = { mergeSha: action.mergeSha, reason, agent: action.agent };
  // The start marker is written before the handoff. If this write fails, nothing is launched, so no run
  // can start without a record of it. A handoff that then fails adds a failure marker after the start.
  const pending = await comment(buildAatRelaunch({ ...base, failed: false }), 'comment:aat-relaunch');
  let failure = null;
  let launched = null;
  const nonce = randomNonceHex();
  try {
    if (!ctx.dryRun) {
      launched = await ctx.launchFn({
        agent: action.agent,
        method: action.method,
        scopeRelaunchSha: action.mergeSha,
        relaunchReason: reason,
        nonce,
      });
    }
    calls.push({ method: 'POST', path: 'cursor:/v1/agents', body: { agent: action.agent, method: action.method } });
  } catch (error) {
    failure = error;
  }
  if (failure) {
    await comment(buildAatRelaunch({ ...base, failed: true }), 'comment:aat-relaunch-failed');
  } else if (launched?.runId && pending?.id) {
    const runNonce = launched.nonce || nonce;
    const relaunchBody = buildAatRelaunch({
      ...base,
      failed: false,
      runId: launched.runId,
      cursorAgentId: launched.cursorAgentId,
      nonce: runNonce,
    });
    const launchLine = buildLaunchRecord({
      ...launched,
      agent: action.agent,
      purpose: 'delivery',
      nonce: runNonce,
    }).split('\n')[0];
    await editComment(pending.id, [relaunchBody, launchLine].join('\n'), 'edit:aat-relaunch-result');
  }
  applied.unshift(`${failure ? 'aat-relaunch-failed' : 'aat-relaunch'}:${action.agent}`);
  if (failure) await unassignPoolAgentsOnIssue();
  else await assign(action.agent);
}

async function applyResume(action, env) {
  const { ctx, calls, applied, comment, assign, unassignPoolAgentsOnIssue } = env();
  let ok = true;
  let resumed = null;
  // The resumed run reveals this nonce in its `done` verdict; the record keeps only its hash (#3162).
  const nonce = randomNonceHex();
  try {
    if (!ctx.dryRun) {
      resumed = await ctx.launchFn({ agent: action.agent, method: action.method, purpose: 'resume', nonce });
    }
    calls.push({ method: 'POST', path: 'cursor:/v1/agents', body: { agent: action.agent, method: action.method } });
  } catch {
    ok = false;
  }
  // The resume is recorded even when it failed (`ok=0`): the next tick retries it on the launch backoff.
  const receipt = buildResume({
    agent: action.agent,
    ok,
    runId: resumed?.runId,
    cursorAgentId: resumed?.cursorAgentId,
    nonce: resumed ? resumed.nonce || nonce : null,
  });
  const launch = resumed?.runId ? buildLaunchRecord({ ...resumed, agent: action.agent, purpose: 'resume', nonce }).split('\n')[0] : '';
  await comment(
    [receipt, launch].filter(Boolean).join('\n'),
    'comment:resume',
  );
  applied.unshift(`${ok ? 'resume' : 'resume-failed'}:${action.agent}`);
  if (ok) await assign(action.agent);
  else await unassignPoolAgentsOnIssue();
}

module.exports = { applyAatRelaunch, applyResume };

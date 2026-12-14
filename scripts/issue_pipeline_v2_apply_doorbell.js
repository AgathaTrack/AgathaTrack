'use strict';

const { resolveAgent } = require('./issue_pipeline_v2_config');
const { randomNonceHex } = require('./issue_pipeline_v2_secrets');
const {
  buildLaunchPendingV2,
  buildLaunchConfirmedV2,
  buildLaunchFailedV2,
  buildLaunchDeferredV2,
} = require('./issue_pipeline_v2_doorbell_launch');
const { isRunnerQueuedError } = require('./pipeline_runners/claude');

/** Doorbell ring: pending → provider → confirm; runner deferral and failures are terminal per commit. */
function createDoorbellRinger({ ctx, base, calls, applied, comment, writeMarker, request, deleteQueuedLabel }) {
  return async function ring(agent, stage, round = null) {
    const entry = resolveAgent(ctx.config, agent);
    if (!entry || !(ctx.config.launchRunners || []).includes(entry.runner) || !['To do', 'In analysis', 'In Main'].includes(stage)) {
      return;
    }
    const markerBase = round ? { ...round, identity: agent, brand: entry.runner } : null;
    const nonce = randomNonceHex();
    let pendingWritten = false;
    let confirmedWritten = false;
    try {
      if (!ctx.dryRun) {
        await comment(buildLaunchPendingV2({ agent, stage, nonce }), 'comment:launch-pending');
        pendingWritten = true;
      }
      let runId = 'dry-run';
      let cursorAgentId = null;
      if (!ctx.dryRun) {
        const run = await ctx.launchFn({ agent, stage, purpose: 'doorbell', nonce, config: ctx.config });
        runId = run?.runId;
        cursorAgentId = run?.cursorAgentId || null;
        if (!runId) throw new Error('doorbell launch missing run id');
      }
      if (ctx.dryRun) {
        calls.push({ method: 'POST', path: `${base}/labels`, body: { labels: ['busy'] } });
      }
      calls.push({ method: 'POST', path: 'cursor:/v1/agents', body: { agent, stage } });
      if (!ctx.dryRun) {
        await comment(buildLaunchConfirmedV2({ runId, agent, stage, nonce, cursorAgentId }), 'comment:doorbell-launch');
        confirmedWritten = true;
      }
      applied.push(`doorbell:${agent}`);
      if (markerBase) await writeMarker({ ...markerBase, event: 'start', runId });
      await deleteQueuedLabel();
      applied.push('labels:queued-removed');
    } catch (error) {
      if (confirmedWritten) {
        applied.push(`doorbell-bookkeeping:${agent}:${String(error?.message ?? error).slice(0, 80)}`);
        return;
      }
      if (isRunnerQueuedError(error)) {
        if (pendingWritten) await comment(buildLaunchDeferredV2({ agent, stage, nonce }), 'comment:launch-deferred');
        await request('POST', `${base}/labels`, { labels: ['queued'] });
        applied.push(`runner-queued:${agent}`);
        if (markerBase) await writeMarker({ ...markerBase, event: 'queued' });
        return;
      }
      if (pendingWritten) {
        const reason = String(error?.message ?? error).slice(0, 80).replace(/\s+/g, '-').toLowerCase() || 'provider-failed';
        await comment(buildLaunchFailedV2({ agent, stage, nonce, reason }), 'comment:launch-failed');
      }
      await deleteQueuedLabel();
      applied.push('labels:queued-removed');
      applied.push(`doorbell-failed:${agent}:${String(error?.message ?? error).slice(0, 120)}`);
      if (markerBase) await writeMarker({ ...markerBase, event: 'fail', failure: 'ring-failed' });
    }
  };
}

module.exports = { createDoorbellRinger };
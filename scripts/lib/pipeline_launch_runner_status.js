'use strict';

/**
 * Enrich pipeline facts with Claude Actions runner state for in-flight delivery launches.
 * Used so In progress can resume when a run is terminal without a verified done verdict.
 */

const { listLaunchRecords } = require('../issue_pipeline_v2_launch');
const { resolveAgent } = require('../issue_pipeline_v2_config');
const { findVerifiedDoneVerdicts } = require('../issue_pipeline_v2_verdict');
const claudeRunner = require('../pipeline_runners/claude');

const DEFAULT_RUNNERS = () => ({
  claude: claudeRunner,
});

const LAUNCH_RUN_ENDED = /<!--\s*v2:launch-run-ended\b[^>]*\brun=([\w.:-]+)/i;

function launchRunEndedRecorded({ comments, engineLogins, runId }) {
  if (!runId) {
    return false;
  }
  const engine = new Set(engineLogins || []);
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const match = LAUNCH_RUN_ENDED.exec(comment.body || '');
    if (match && match[1] === runId) {
      return true;
    }
  }
  return false;
}

/**
 * Newest run id on the current delivery attempt (launch record or launch-acked receipt).
 */
function activeDeliveryRunId({ launch, comments, engineLogins }) {
  if (launch?.runId) {
    return launch.runId;
  }
  if (!launch?.confirmedDeliveryLaunch) {
    return null;
  }
  const records = listLaunchRecords({ comments, engineLogins }).filter((record) =>
    ['delivery', 'babysit', 'closeout', 'resume'].includes(record.purpose),
  );
  const latest = records.at(-1);
  if (latest?.kind === 'launch-pending') {
    return null;
  }
  if (latest?.kind === 'launch-acked' && latest.runId) {
    return latest.runId;
  }
  return null;
}

function doneVerdictSince({ comments, config, engineLogins, sinceMs }) {
  if (sinceMs == null || !Number.isFinite(sinceMs)) {
    return false;
  }
  const done = findVerifiedDoneVerdicts({ comments, config, engineLogins, limits: config.limits });
  return done.some((verdict) => verdict.at >= sinceMs);
}

/**
 * True when the engine should treat a busy in-flight launch as ended without acceptable delivery.
 */
function launchEndedWithoutDelivery(facts) {
  const launch = facts.launch || {};
  const delivery = facts.delivery || {};
  if (!delivery.busy || !launch.confirmedDeliveryLaunch) {
    return false;
  }
  if (launch.runEndedRecorded) {
    return false;
  }
  if (!launch.runId || !launch.runnerState) {
    return false;
  }
  if (launch.runnerState === 'running') {
    return false;
  }
  if (launch.runnerState === 'failed') {
    return true;
  }
  if (launch.runnerState === 'finished') {
    return !launch.doneVerdictSinceLaunch;
  }
  return false;
}

async function enrichLaunchRunnerState(facts, { owner, repo, token, config, comments, engineLogins, io = {} }) {
  const launch = facts.launch || {};
  if (!launch.confirmedDeliveryLaunch) {
    return facts;
  }
  const runId = activeDeliveryRunId({ launch, comments, engineLogins });
  if (!runId) {
    return facts;
  }
  const agentId = launch.deliveryAgentId;
  const agent = agentId ? resolveAgent(config, agentId) : null;
  const runnerName = agent?.runner;
  const runners = io.runners || DEFAULT_RUNNERS();
  const runner = runnerName ? runners[runnerName] : null;
  if (!runner?.status) {
    return { ...facts, launch: { ...launch, runId } };
  }
  const sinceMs = launch.startedAt || null;
  const runEndedRecorded = launchRunEndedRecorded({ comments, engineLogins, runId });
  let runnerState;
  try {
    runnerState = await runner.status({
      runId,
      owner,
      repo,
      sinceMs,
      deps: { dispatchToken: token, restFn: io.restFn, ackWindowMin: config.limits?.ackWindowMin },
    });
  } catch {
    runnerState = 'running';
  }
  const doneVerdictSinceLaunch = doneVerdictSince({
    comments,
    config,
    engineLogins,
    sinceMs: sinceMs || 0,
  });
  return {
    ...facts,
    launch: {
      ...launch,
      runId,
      runnerState,
      doneVerdictSinceLaunch,
      runEndedRecorded,
    },
  };
}

function buildLaunchRunEnded({ runId, agent }) {
  const scope = agent ? ` agent=${agent}` : '';
  return [
    `<!-- v2:launch-run-ended run=${runId}${scope} -->`,
    'The previous delivery run ended without a recorded verdict; clearing `busy` and resuming.',
  ].join('\n');
}

async function maybeEnrichInProgressLaunch(
  facts,
  { runMode, canonical, owner, repo, token, config, comments, engineLogins, io },
) {
  if (runMode !== 'on' || canonical !== 'In progress') {
    return facts;
  }
  return enrichLaunchRunnerState(facts, { owner, repo, token, config, comments, engineLogins, io });
}

module.exports = {
  activeDeliveryRunId,
  launchEndedWithoutDelivery,
  launchRunEndedRecorded,
  enrichLaunchRunnerState,
  maybeEnrichInProgressLaunch,
  buildLaunchRunEnded,
  doneVerdictSince,
};
'use strict';

const { envVarsForCursorLaunch, workerLaunchEnvVars } = require('../../.github/scripts/execute-plan-launch');
const { resolveImplementationLaunchModel } = require('../lib/cursor_implementation_model');

const PUBLIC_RUN_ENV = [
  'PIPELINE_AGENT_ID',
  'PIPELINE_STAGE',
  'PIPELINE_RUN_NONCE',
  'PIPELINE_ISSUE',
];

function pipelineRunEnvVars({ issueNumber, agentId, stage, nonce, botToken, purpose, method }) {
  const vars = {
    PIPELINE_AGENT_ID: String(agentId),
    PIPELINE_ISSUE: String(issueNumber),
    PIPELINE_RUN_NONCE: String(nonce),
  };
  if (stage) {
    vars.PIPELINE_STAGE = String(stage);
  }
  if (purpose) {
    vars.PIPELINE_PURPOSE = String(purpose);
  }
  if (method) {
    vars.PIPELINE_METHOD = String(method);
  }
  if (purpose === 'doorbell') {
    vars.PIPELINE_DOORBELL_V2 = '1';
  }
  const token = botToken || process.env.EXECUTE_PLAN_BOT_TOKEN || process.env.GH_TOKEN;
  const worker = workerLaunchEnvVars(token);
  return envVarsForCursorLaunch({ ...worker, ...vars });
}

/**
 * @returns {Promise<{ runId: string, agentUrl: string|null }>}
 */
async function launch({
  agent,
  issue,
  owner,
  repo,
  stage,
  method,
  nonce,
  purpose,
  apiKey,
  config,
  mergeSha,
  mergedPrNumbers,
  scopeRelaunchSha,
  relaunchReason,
  deps = {},
}) {
  const launcher = deps.launcher || require('../../.github/scripts/launch-cursor-agent').launchAgent;
  const payloadLib = deps.payload || require('../../.github/scripts/agent-payload-lib');
  const { buildRunTask, stagePromptsForConfig } = require('../issue_pipeline_v2_launch');

  const repoUrl = `https://github.com/${owner}/${repo}`;
  const labels = (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
  const payload = payloadLib.buildAgentPayload(
    { number: issue.number, url: issue.html_url, title: issue.title, body: issue.body || '', labels },
    repoUrl,
  );
  const prompts = stagePromptsForConfig(config, agent);
  const prList = mergedPrNumbers ?? deps.mergedPrNumbers;
  const extra = buildRunTask({
    prompts,
    stage,
    method,
    purpose,
    number: issue.number,
    mergeSha,
    mergeDir: deps.mergeDir,
    mergedPrNumbers: prList,
    scopeRelaunchSha,
    relaunchReason,
  });
  const compact = method === 'PR' && (purpose === 'delivery' || purpose === 'resume');
  const promptText = [payloadLib.buildAgentPrompt(payload, { compact }), extra || ''].filter(Boolean).join('\n\n');

  const launched = await launcher({
    apiKey,
    repoUrl,
    promptText,
    model: resolveImplementationLaunchModel(agent.model),
    envVars: pipelineRunEnvVars({
      issueNumber: issue.number,
      agentId: agent.id,
      stage: stage || 'In progress',
      nonce,
      purpose,
      method,
    }),
    autoCreatePR: purpose !== 'doorbell' && purpose !== 'closeout',
  });

  const runId = launched.run?.id;
  if (!runId) {
    throw new Error('Cursor API response missing run id');
  }
  // `cursorAgentId` is the provider agent id (`GET /v1/agents/{id}`), distinct from the run id (#2905).
  return { runId, agentUrl: launched.agent?.url || null, cursorAgentId: launched.agent?.id || null };
}

/** Cursor runs are polled via the Agents API elsewhere; doorbell failure uses missing record or timeout. */
async function status() {
  return 'running';
}

module.exports = { launch, status, pipelineRunEnvVars, PUBLIC_RUN_ENV };

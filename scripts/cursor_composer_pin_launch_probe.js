#!/usr/bin/env node
'use strict';

/**
 * Live probe: POST composer-2.5 with fast=false, run assertCursorLaunchServedNotFast, cancel the agent.
 * Requires cursor_api_key (Actions automation secret). Do not log the key.
 *
 * Usage: CURSOR_LAUNCH_AUDIT_ATTEMPTS=6 CURSOR_LAUNCH_AUDIT_DELAY_MS=1000 node scripts/cursor_composer_pin_launch_probe.js
 */

const { launchAgent } = require('../.github/scripts/launch-cursor-agent');
const { abortLaunchedCursorAgent } = require('./lib/cursor_fast_model_ban_lib');

const REPO_URL = process.env.GITHUB_REPOSITORY
  ? `https://github.com/${process.env.GITHUB_REPOSITORY}`
  : 'https://github.com/AgathaTrack/AgathaTrack';

const PROMPT = [
  'Pin probe only. Do not edit files, commit, or open a PR.',
  'Reply with exactly one line: pin-probe-ok',
].join('\n');

async function main() {
  const apiKey = process.env.cursor_api_key || process.env.CURSOR_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    console.error('cursor_api_key or CURSOR_API_KEY is required');
    process.exit(1);
  }

  const launched = await launchAgent({
    apiKey,
    repoUrl: REPO_URL,
    promptText: PROMPT,
    model: 'composer-2.5',
    autoCreatePR: false,
    envVars: { PIPELINE_RUN_NONCE: 'pin-probe' },
  });

  const agentId = launched?.agent?.id;
  const runId = launched?.run?.id;
  console.log(
    JSON.stringify({
      event: 'cursor_composer_pin_probe_ok',
      agent: agentId,
      run: runId,
      url: launched?.agent?.url ?? null,
    }),
  );

  if (agentId) {
    await abortLaunchedCursorAgent({
      apiKey,
      agentId,
      runId,
      reason: 'pin-probe cleanup',
    });
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(JSON.stringify({ event: 'cursor_composer_pin_probe_failed', error: String(err?.message || err) }));
    process.exit(1);
  });
}
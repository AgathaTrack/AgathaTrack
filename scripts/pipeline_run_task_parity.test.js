'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRunTask, STAGE_PROMPTS, stagePromptsForConfig } = require('./issue_pipeline_v2_launch');
const { buildClaudePipelineExtra, buildClaudePipelineExtraFromDispatchEnv } = require('./pipeline_claude_prepare');
const { launch: cursorLaunch } = require('./pipeline_runners/cursor');
const { loadConfig } = require('./issue_pipeline_v2_config');

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const DIR = '/runner/merge-under-test';
const NUMBER = 2749;
const config = loadConfig();
const prompts = stagePromptsForConfig(config);

const CLAUDE_RUNNER_SOURCE = fs.readFileSync(path.join(__dirname, 'pipeline_runners/claude.js'), 'utf8');
const DELIVERY_DISPATCH_STAGE = CLAUDE_RUNNER_SOURCE.match(/purpose === 'delivery' \? '([^']+)'/)?.[1];

const MATRIX = [
  { label: 'delivery PR', args: { stage: DELIVERY_DISPATCH_STAGE, method: 'PR', purpose: 'delivery' } },
  { label: 'delivery light-plan', args: { stage: DELIVERY_DISPATCH_STAGE, method: 'light-plan', purpose: 'delivery' } },
  { label: 'delivery In progress', args: { stage: `${'In'} progress`, method: 'PR', purpose: 'delivery' } }, // pragma: allowlist secret
  { label: 'resume PR', args: { stage: DELIVERY_DISPATCH_STAGE, method: 'PR', purpose: 'resume' } },
  { label: 'resume light-plan', args: { stage: DELIVERY_DISPATCH_STAGE, method: 'light-plan', purpose: 'resume' } },
  {
    label: 'closeout',
    args: { stage: DELIVERY_DISPATCH_STAGE, method: 'PR', purpose: 'closeout', mergeSha: SHA, mergedPrNumbers: ['2767'] },
  },
  { label: 'babysit', args: { stage: 'babysit', method: 'light-plan', purpose: 'babysit' } },
  { label: 'doorbell To do', args: { stage: 'To do', method: 'PR', purpose: 'doorbell' } },
  { label: 'doorbell In analysis', args: { stage: 'In analysis', method: 'PR', purpose: 'doorbell' } },
  {
    label: 'doorbell acceptance',
    args: { stage: 'acceptance', method: 'PR', purpose: 'doorbell', mergeSha: SHA, mergeDir: DIR },
  },
  {
    label: 'scope relaunch quality',
    args: {
      stage: DELIVERY_DISPATCH_STAGE,
      method: 'PR',
      purpose: 'delivery',
      scopeRelaunchSha: SHA,
      relaunchReason: 'quality',
    },
  },
  {
    label: 'doorbell closeout ignored',
    args: { stage: 'To do', method: 'PR', purpose: 'closeout', mergeSha: SHA, mergedPrNumbers: ['1'] },
  },
];

function runTaskArgs(extra) {
  return {
    prompts,
    number: NUMBER,
    mergeSha: extra.mergeSha,
    mergeDir: extra.mergeDir,
    mergedPrNumbers: extra.mergedPrNumbers,
    scopeRelaunchSha: extra.scopeRelaunchSha,
    relaunchReason: extra.relaunchReason,
    stage: extra.stage,
    method: extra.method,
    purpose: extra.purpose,
  };
}

async function cursorRunnerExtra(extra) {
  const entry = config.agents.find((agent) => agent.runner === 'cursor' && (agent.tier || 'a') === 'a');
  const agent = { ...entry, model: 'composer-2.5' };
  const issue = { number: NUMBER, title: 't', body: 'b', labels: [], html_url: 'https://github.com/o/r/issues/2749' };
  let promptText = '';
  await cursorLaunch({
    agent,
    issue,
    owner: 'o',
    repo: 'r',
    apiKey: 'k',
    config,
    nonce: 'n',
    purpose: extra.purpose,
    stage: extra.stage,
    method: extra.method,
    mergeSha: extra.mergeSha,
    scopeRelaunchSha: extra.scopeRelaunchSha,
    relaunchReason: extra.relaunchReason,
    deps: {
      mergedPrNumbers: extra.mergedPrNumbers,
      mergeDir: extra.mergeDir,
      payload: { buildAgentPayload: () => ({}), buildAgentPrompt: () => 'PAYLOAD' },
      launcher: async ({ promptText: text }) => {
        promptText = text;
        return { run: { id: 'r' }, agent: {} };
      },
    },
  });
  assert.ok(promptText.startsWith('PAYLOAD\n\n'), promptText.slice(0, 40));
  return promptText.slice('PAYLOAD\n\n'.length);
}

function claudePrepareExtra(rowArgs) {
  const env = {
    INPUT_STAGE: rowArgs.stage,
    INPUT_METHOD: rowArgs.method,
    INPUT_ISSUE: String(NUMBER),
    INPUT_MERGE_SHA: rowArgs.mergeSha || '',
    INPUT_PURPOSE: rowArgs.purpose || 'delivery',
    INPUT_SCOPE_RELAUNCH_SHA: rowArgs.scopeRelaunchSha || '',
    INPUT_RELAUNCH_REASON: rowArgs.relaunchReason || '',
    MERGE_UNDER_TEST_DIR: rowArgs.mergeDir || '',
  };
  return buildClaudePipelineExtraFromDispatchEnv(env, {
    prompts,
    mergedPrNumbers: rowArgs.mergedPrNumbers,
  });
}

for (const row of MATRIX) {
  test(`run-task parity: ${row.label}`, async () => {
    const args = runTaskArgs(row.args);
    const expected = buildRunTask(args);
    const claudeOneShot =
      row.args.purpose === 'delivery' || row.args.purpose === 'resume'
        ? buildRunTask({ ...args, actionsOneShot: true })
        : expected;
    const claudeExtra = claudePrepareExtra(row.args);
    const cursorExtra = await cursorRunnerExtra(row.args);
    assert.equal(cursorExtra, expected, 'cursor runner extra');
    assert.equal(claudeExtra, claudeOneShot, 'claude prepare extra');
    assert.equal(buildClaudePipelineExtra(args), claudeOneShot, 'claude prepare direct');
  });
}

test('buildRunTask refuses malformed scope_relaunch_sha or relaunch_reason', () => {
  const base = { prompts: STAGE_PROMPTS, stage: DELIVERY_DISPATCH_STAGE, method: 'PR', number: 1, purpose: 'delivery' };
  assert.throws(
    () => buildRunTask({ ...base, scopeRelaunchSha: 'abc', relaunchReason: 'quality' }),
    /scope_relaunch_sha/,
  );
  assert.throws(
    () => buildRunTask({ ...base, scopeRelaunchSha: SHA, relaunchReason: 'typo' }),
    /relaunch_reason/,
  );
  assert.throws(() => buildRunTask({ ...base, relaunchReason: 'quality' }), /scope_relaunch_sha/);
});

test('scope relaunch scope reason names the programme', () => {
  const task = buildRunTask({
    prompts: STAGE_PROMPTS,
    stage: DELIVERY_DISPATCH_STAGE,
    method: 'PR',
    number: 1,
    purpose: 'delivery',
    scopeRelaunchSha: OTHER,
    relaunchReason: 'scope',
  });
  assert.match(task, new RegExp(`acceptance scope fail for merge ${OTHER}`));
});
#!/usr/bin/env node
'use strict';

const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');

const POLL_MS = 30_000;
const WAIT_MS = 45 * 60_000;
const SHA = /^[a-f0-9]{40}$/;
const POSITIVE = /^[1-9][0-9]*$/;

function decideWake(ci, review) {
  if (review.readyForTriage && review.threads?.length) {
    return { reason: 'review', evidence: review.threads.map(({ url, path, line, commentCount }) =>
      JSON.stringify([url, path, line, commentCount])).sort() };
  }
  if (ci.state === 'red') return { reason: 'ci', evidence: [...new Set(ci.failing)].sort() };
  if (ci.state === 'green' && review.mergeReady && review.secondaryGate?.pass) {
    return { reason: 'ready', evidence: [] };
  }
  return null;
}

// Mirrors the run-ID lookup in pr_review_request.js: the nested run is the primary shape.
function runIdFromAgent(agent) {
  const runId = agent?.run?.id || agent?.latestRunId || '';
  return /^run-[a-f0-9-]+$/.test(runId) ? runId : null;
}

function wakeKey(head, worker, wake) {
  return createHash('sha256').update(JSON.stringify([head, worker, wake.reason, wake.evidence])).digest('hex');
}

async function watch({ head, getTarget, getObservation, getRun, reserve, deliver, now = Date.now, pause = sleep }) {
  const started = now();
  const worker = await getTarget();
  if (!worker) return 'ineligible';
  const initial = await getRun(worker);
  if (!initial?.id) return 'worker-unavailable';

  while (now() - started < WAIT_MS) {
    const observation = await getObservation();
    if (!observation) return 'head-moved-or-closed';
    const wake = decideWake(observation.ci, observation.review);
    if (wake) {
      const current = await getRun(worker);
      if (current?.id !== initial.id) return 'different-worker-run';
      if (current.status === 'FINISHED') {
        if (await getTarget() !== worker) return 'handoff-changed';
        const fresh = await getObservation();
        if (!fresh) return 'head-moved-or-closed';
        const freshWake = decideWake(fresh.ci, fresh.review);
        if (!freshWake || wakeKey(head, worker, wake) !== wakeKey(head, worker, freshWake)) continue;
        const key = wakeKey(head, worker, freshWake);
        const receipt = await reserve(key);
        if (receipt) {
          await deliver(worker, freshWake.reason, receipt);
          return freshWake.reason;
        }
      } else if (['ERROR', 'CANCELLED', 'EXPIRED'].includes(current.status)) {
        return 'worker-ended-with-error';
      }
    }
    await pause(POLL_MS);
  }
  return 'timeout';
}

function gh(args, input) {
  return execFileSync('gh', args, { input, encoding: 'utf8', timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
}

function arm(args, env = process.env) {
  const { values } = parseArgs({ args, options: {
    pr: { type: 'string' }, issue: { type: 'string' }, head: { type: 'string' },
  } });
  if (!POSITIVE.test(values.pr || '') || !POSITIVE.test(values.issue || '') || !SHA.test(values.head || '') ||
    env.PIPELINE_ISSUE !== values.issue || !env.PIPELINE_AGENT_ID || env.PIPELINE_DOORBELL_V2) {
    throw new Error('an engine delivery worker, PR number, linked issue and full head SHA are required');
  }
  const { owner, repo } = require('./lib/execute_plan_project').resolveRepository();
  const slug = owner + '/' + repo;
  if (gh(['variable', 'get', 'PIPELINE_BABYSIT_WAIT_PR', '--repo', slug]).trim() !== values.pr) {
    throw new Error('PR is outside the Actions wait pilot');
  }
  // The dispatch endpoint returns an empty 204 unless return_run_details is requested.
  const result = JSON.parse(gh([
    'api', '--method', 'POST', '-H', 'X-GitHub-Api-Version: 2026-03-10',
    'repos/' + slug + '/actions/workflows/pipeline-babysit-wait.yml/dispatches',
    '--input', '-',
  ], JSON.stringify({ ref: 'main', return_run_details: true, inputs: {
    pr_number: values.pr, issue_number: values.issue, head_sha: values.head,
  } })));
  if (!Number.isSafeInteger(result.workflow_run_id) || result.workflow_run_id <= 0) {
    throw new Error('GitHub did not confirm the workflow run ID');
  }
  return { armed: true, runId: result.workflow_run_id, url: result.html_url };
}

async function watchFromEnv(env) {
  const { PR_NUMBER: pr, ISSUE_NUMBER: issue, EXPECTED_HEAD: head, GITHUB_REPOSITORY: repo,
    GH_TOKEN: token, CURSOR_API_KEY: apiKey, PILOT_PR: pilot } = env;
  if (pr !== pilot || !POSITIVE.test(pr) || !POSITIVE.test(issue) || !SHA.test(head) ||
    !/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !token || !apiKey) {
    throw new Error('missing or invalid pilot configuration');
  }

  const { createGitHubClient } = require('./lib/execute_plan_github');
  const { loadIssueWorkflowFacts } = require('./lib/github_issue_workflow_issue_facts');
  const { readAuthoritativePipelineConfig, resolveOwnershipFromConfig } = require('./lib/pipeline_authoritative_v2_config');
  const { loadConfig } = require('./issue_pipeline_v2_config');
  const { currentDeliveryWorker } = require('./issue_pipeline_v2_ship_status');
  const { deliveryMethod } = require('./issue_pipeline_v2_launch');
  const { parseLinkedIssueNumbers } = require('./lib/auto_babysit_scope');
  const { summarizeCiRollup } = require('./lib/babysit_merge_recheck_lib');
  const { isIntegrationHead } = require('./lib/babysit_merge_preflight_lib');
  const { CURSOR_API_BASE, getAgentRunStatus } = require('../.github/scripts/execute-plan-launch');
  const config = loadConfig();
  const client = createGitHubClient({ repo, token });
  const actor = await client.getAuthenticatedUser();
  const issueNumber = Number(issue);
  const number = Number(pr);
  const pullUrl = 'https://github.com/' + repo + '/pull/' + pr;

  async function pullStillEligible() {
    const pull = await client.getPull(number);
    const links = parseLinkedIssueNumbers((pull.title || '') + '\n' + (pull.body || ''));
    return pull.state === 'open' && !pull.draft && pull.head?.sha === head &&
      pull.head.repo?.full_name === repo && pull.base?.repo?.full_name === repo &&
      pull.base.ref === 'main' && !isIntegrationHead(pull.head.ref) &&
      !pull.labels?.some(({ name }) => ['do-not-merge', 'ci-loop'].includes(name)) &&
      links.length === 1 && links[0] === issueNumber;
  }

  async function getTarget() {
    if (!await pullStillEligible()) return null;
    const [facts, auth, comments] = await Promise.all([
      loadIssueWorkflowFacts({ client, issueNumber, config }),
      readAuthoritativePipelineConfig({
        fetchVariable: async (name) => (await client.getActionsVariable(name))?.value ?? '',
      }),
      client.listIssueComments(issueNumber),
    ]);
    if (resolveOwnershipFromConfig({ ...auth, issueLabels: facts.labels }).ownership !== 'live-v2' ||
      facts.stage !== 'In progress' || facts.state !== 'open' || facts.blocked || facts.manualOnly ||
      facts.labels.includes('blocked-by') || deliveryMethod(facts.body) !== 'PR') return null;
    const worker = currentDeliveryWorker({ comments, labels: facts.labels, engineLogins: config.engine.logins });
    return /^bc-[a-f0-9-]+$/.test(worker?.cursorAgentId || '') ? worker.cursorAgentId : null;
  }

  async function cursorRequest(worker, suffix = '', body) {
    const response = await fetch(CURSOR_API_BASE + '/v1/agents/' + worker + suffix, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error('Cursor API returned HTTP ' + response.status);
    return response.json();
  }

  return watch({
    head, getTarget,
    getObservation: async () => {
      if (!await pullStillEligible()) return null;
      const snapshot = JSON.parse(gh(['pr', 'view', pr, '--repo', repo, '--json', 'headRefOid,statusCheckRollup']));
      if (snapshot.headRefOid !== head) return null;
      const review = JSON.parse(execFileSync(process.execPath, [
        'scripts/babysit_pr_reviews.js', 'collect', '--pr', pullUrl,
      ], { encoding: 'utf8', timeout: 60_000, maxBuffer: 8 * 1024 * 1024 }));
      return await pullStillEligible() ? { ci: summarizeCiRollup(snapshot.statusCheckRollup), review } : null;
    },
    getRun: async (worker) => {
      const agent = await cursorRequest(worker);
      const runId = runIdFromAgent(agent);
      if (!runId) return null;
      const status = await getAgentRunStatus({ apiKey, agentId: worker, runId });
      return { id: runId, status };
    },
    reserve: async (key) => {
      const marker = '<!-- pipeline-babysit-wake ' + key + ' -->';
      const comments = await client.listIssueComments(number);
      if (comments.some((comment) => comment.user?.login === actor.login && comment.body?.startsWith(marker))) {
        return null;
      }
      return client.createComment(number, marker + '\nActions reserved a delivery-worker wake for head `' + head + '`.');
    },
    deliver: async (worker, reason, receipt) => {
      const steps = {
        review: 'Triage current unresolved review threads.',
        ci: 'Inspect the current failed checks and apply the existing CI retry policy.',
        ready: 'Run the existing /babysit-plus final review, merge and delivery closeout gates.',
      };
      const prompt = 'Continue /babysit-plus for ' + pullUrl + ' (issue #' + issue +
        ', expected head ' + head + '). Verify the live head before acting. ' + steps[reason] +
        ' Use the Actions wait pilot for another pending head. Apply the normal /babysit-plus gates on resumption.';
      const run = await cursorRequest(worker, '/runs', { prompt: { text: prompt } });
      const runId = run.id || run.run?.id;
      if (!/^run-[a-f0-9-]+$/.test(runId || '')) throw new Error('Cursor follow-up acceptance was not confirmed');
      await client.updateComment(receipt.id, receipt.body + '\nCursor resumed for ' + reason + ' as `' + runId + '`.');
    },
  });
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'arm') {
    console.log(JSON.stringify(arm(args)));
    return;
  }
  if (command !== 'watch' || args.length) throw new Error('expected arm or watch');
  const result = await watchFromEnv(process.env);
  if (['timeout', 'worker-unavailable', 'worker-ended-with-error'].includes(result)) {
    throw new Error(result + ': use normal babysit recovery');
  }
  console.log(JSON.stringify({ result }));
}

if (require.main === module) {
  main().catch((error) => {
    console.error('pipeline_babysit_wait: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { decideWake, runIdFromAgent, watch };

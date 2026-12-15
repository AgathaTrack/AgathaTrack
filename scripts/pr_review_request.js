#!/usr/bin/env node
'use strict';

/**
 * Automated review for agent-authored PRs to `main`:
 *   1. request Copilot with the owner's token (the ruleset requests it as the bot author, which has no licence);
 *   2. if Copilot has not started within PR_REVIEW_WAIT_MIN, launch a review-only Cursor agent.
 *
 *   node scripts/pr_review_request.js --pr <n> [--dry-run]
 *
 * Policy: docs/agent-efficiency/pr-review-cost-efficiency.md §Agent-authored PRs
 */

const { rest } = require('../.github/scripts/github-project-lib');
const {
  launchPlanAgent,
  getAgentRunStatus,
  workerLaunchEnvVars,
} = require('../.github/scripts/execute-plan-launch');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const {
  COPILOT_CANCEL_LOGINS,
  COPILOT_REVIEWER_LOGINS,
  DEFAULT_CURSOR_REVIEWER_LOGIN,
  STATES,
  buildCursorReviewPrompt,
  buildReviewLaunchKey,
  buildStateCommentBody,
  copilotRequested,
  copilotStarted,
  isConfigurationFailureReason,
  parseBotAuthors,
  parseStateMarker,
  shouldHandlePr,
} = require('./lib/pr_review_request_lib');

const DEFAULT_REVIEW_MODEL = 'composer-2.5';
const MAX_PAGES = 10;
// A launched review agent counts as launched once it is active or has finished: the posted review
// (assessed by assessCursorReviewStatus) decides the outcome. ERROR, CANCELLED and EXPIRED stay failed.
const LAUNCHED_RUN_STATUSES = new Set(['CREATING', 'RUNNING', 'FINISHED']);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function listAll(path, token) {
  const items = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await rest('GET', `${path}${sep}per_page=100&page=${page}`, token);
    items.push(...(batch || []));
    if (!batch || batch.length < 100) return items;
  }
  return items;
}

function positiveNumber(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

async function snapshot(ctx) {
  const { base, token } = ctx;
  const [pull, events, reviews, reviewComments] = await Promise.all([
    rest('GET', `${base}/pulls/${ctx.prNumber}`, token),
    listAll(`${base}/issues/${ctx.prNumber}/events`, token),
    listAll(`${base}/pulls/${ctx.prNumber}/reviews`, token),
    listAll(`${base}/pulls/${ctx.prNumber}/comments`, token),
  ]);
  return { pull, events, reviews, reviewComments };
}

async function writeState(ctx, state) {
  const body = buildStateCommentBody({ ...state, updated_at: new Date().toISOString() });
  console.log(`state -> ${state.state}${state.reason ? ` (${state.reason})` : ''}`);
  if (ctx.dryRun) return;
  if (ctx.stateCommentId) {
    await rest('PATCH', `${ctx.base}/issues/comments/${ctx.stateCommentId}`, ctx.token, { body });
    return;
  }
  const created = await rest('POST', `${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token, { body });
  ctx.stateCommentId = created?.id ?? null;
}

/** Tries both documented reviewer logins; returns null on success, else the last error message. */
async function requestCopilot(ctx) {
  let lastError = 'no reviewer login accepted';
  for (const login of COPILOT_REVIEWER_LOGINS) {
    try {
      await rest('POST', `${ctx.base}/pulls/${ctx.prNumber}/requested_reviewers`, ctx.ownerToken, {
        reviewers: [login],
      });
      return null;
    } catch (error) {
      lastError = error.message;
    }
  }
  return lastError;
}

async function cancelCopilotRequest(ctx) {
  for (const login of COPILOT_CANCEL_LOGINS) {
    try {
      await rest('DELETE', `${ctx.base}/pulls/${ctx.prNumber}/requested_reviewers`, ctx.ownerToken, {
        reviewers: [login],
      });
    } catch {
      // Best effort: babysit treats a leftover request as superseded once the fallback state is written.
    }
  }
}

async function resolveReviewerLogin(ctx) {
  if (!ctx.botToken) return DEFAULT_CURSOR_REVIEWER_LOGIN;
  try {
    return (await rest('GET', '/user', ctx.botToken))?.login || DEFAULT_CURSOR_REVIEWER_LOGIN;
  } catch {
    return DEFAULT_CURSOR_REVIEWER_LOGIN;
  }
}

async function listCursorAgents(apiKey, { limit = 40 } = {}) {
  const items = [];
  let cursor;
  const fetchFn = globalThis.fetch;
  do {
    const qs = new URLSearchParams({ limit: String(Math.min(limit, 50)), includeArchived: 'false' });
    if (cursor) qs.set('cursor', cursor);
    const response = await fetchFn(`https://api.cursor.com/v1/agents?${qs}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    if (!response.ok) break;
    const page = text ? JSON.parse(text) : {};
    items.push(...(page.items || []));
    cursor = page.nextCursor;
    if (items.length >= limit) break;
  } while (cursor);
  return items.slice(0, limit);
}

async function reconcileLaunchIntentFromCursorApi(ctx, markerState) {
  if (!ctx.cursorApiKey || ctx.dryRun) return null;
  const launchKey = markerState.launch_key || buildReviewLaunchKey(ctx.prNumber);
  const repoNeedle = String(ctx.repoSlug).toLowerCase();
  const prNeedle = `pull request #${ctx.prNumber}`;
  const summaries = await listCursorAgents(ctx.cursorApiKey);
  for (const summary of summaries) {
    const agentId = summary.id || summary.agent?.id;
    if (!agentId) continue;
    const detailRes = await fetch(`https://api.cursor.com/v1/agents/${agentId}`, {
      headers: { Authorization: `Bearer ${ctx.cursorApiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!detailRes.ok) continue;
    const agent = JSON.parse(await detailRes.text());
    const repos = agent.repos || [];
    const repoMatch = repos.some((entry) => String(entry?.url || entry || '').toLowerCase().includes(repoNeedle));
    const promptText = agent.prompt?.text || agent.lastPrompt || '';
    if (!repoMatch || (!promptText.includes(launchKey) && !promptText.toLowerCase().includes(prNeedle.toLowerCase()))) {
      continue;
    }
    const runId = agent.run?.id || summary.run?.id || agent.latestRunId;
    if (!runId) continue;
    return { agentId, runId, agentUrl: agent.url || summary.url || null };
  }
  return null;
}

async function reconcileCursorLaunchIntent(ctx, snap, markerState) {
  let agentId = markerState.agent_id;
  let runId = markerState.run_id;
  const intentHeadSha = markerState.head_sha;
  if (!agentId || !runId) {
    const reconciled = await reconcileLaunchIntentFromCursorApi(ctx, markerState);
    if (reconciled) {
      agentId = reconciled.agentId;
      runId = reconciled.runId;
      await writeState(ctx, {
        ...markerState,
        state: STATES.CURSOR_LAUNCH_INTENT,
        agent_id: agentId,
        run_id: runId,
        agent_url: reconciled.agentUrl,
      });
    } else {
      await writeState(ctx, { state: STATES.UNAVAILABLE, reason: 'cursor_launch_unknown_outcome' });
      process.exitCode = 1;
      return;
    }
  }
  if (intentHeadSha && snap.pull.head.sha !== intentHeadSha) {
    console.log('Head moved since launch intent; leaving marker for operator review');
    process.exitCode = 1;
    return;
  }
  const status = await getAgentRunStatus({
    apiKey: ctx.cursorApiKey,
    agentId,
    runId,
  });
  if (LAUNCHED_RUN_STATUSES.has(status)) {
    await writeState(ctx, {
      state: STATES.CURSOR_LAUNCHED,
      agent_url: markerState.agent_url || null,
      launched_at: markerState.intent_at || markerState.launched_at || new Date().toISOString(),
      reviewer_login: markerState.reviewer_login || (await resolveReviewerLogin(ctx)),
      agent_id: agentId,
      run_id: runId,
    });
    return;
  }
  if (status === 'UNKNOWN') {
    await writeState(ctx, { state: STATES.UNAVAILABLE, reason: 'cursor_launch_unknown_outcome' });
    process.exitCode = 1;
    return;
  }
  await writeState(ctx, { state: STATES.UNAVAILABLE, reason: 'cursor_launch_failed' });
  process.exitCode = 1;
}

async function launchCursorReview(ctx, pull) {
  if (!ctx.cursorApiKey) {
    await writeState(ctx, { state: STATES.UNAVAILABLE, reason: 'missing_cursor_api_key' });
    process.exitCode = 1;
    return;
  }
  const prompt = buildCursorReviewPrompt({
    repoSlug: ctx.repoSlug,
    prNumber: ctx.prNumber,
    prUrl: pull.html_url,
    headSha: pull.head.sha,
  });
  if (ctx.dryRun) {
    console.log(`[dry-run] would launch ${ctx.model} review agent on ${pull.head.ref}`);
    return;
  }

  const launchKey = buildReviewLaunchKey(ctx.prNumber);
  const intentAt = new Date().toISOString();
  await writeState(ctx, {
    state: STATES.CURSOR_LAUNCH_INTENT,
    launch_key: launchKey,
    intent_at: intentAt,
    head_sha: pull.head.sha,
  });

  let launched;
  try {
    launched = await launchPlanAgent({
      apiKey: ctx.cursorApiKey,
      repoUrl: `https://github.com/${ctx.repoSlug}`,
      startingRef: pull.head.ref,
      prompt,
      model: ctx.model,
      envVars: workerLaunchEnvVars(ctx.botToken),
      workOnCurrentBranch: false,
    });
  } catch (error) {
    console.error(`Cursor launch failed: ${error.message}`);
    await writeState(ctx, { state: STATES.UNAVAILABLE, reason: 'cursor_launch_failed' });
    process.exitCode = 1;
    return;
  }
  await writeState(ctx, {
    state: STATES.CURSOR_LAUNCH_INTENT,
    launch_key: launchKey,
    intent_at: intentAt,
    head_sha: pull.head.sha,
    agent_id: launched.agentId,
    run_id: launched.runId,
    agent_url: launched.agentUrl,
  });
  await writeState(ctx, {
    state: STATES.CURSOR_LAUNCHED,
    agent_url: launched.agentUrl,
    launched_at: intentAt,
    reviewer_login: await resolveReviewerLogin(ctx),
    launch_key: launchKey,
    agent_id: launched.agentId,
    run_id: launched.runId,
    head_sha: pull.head.sha,
  });
}

async function waitForCopilotOrFallback(ctx, initialSnap) {
  let latest = initialSnap;
  if (copilotStarted(latest)) {
    await writeState(ctx, { state: STATES.COPILOT });
    return;
  }

  const deadline = Date.now() + ctx.waitMs;
  do {
    await sleep(ctx.pollMs);
    latest = await snapshot(ctx);
    if (latest.pull.state !== 'open') {
      console.log('PR closed while waiting; stopping');
      return;
    }
    if (copilotStarted(latest)) {
      await writeState(ctx, { state: STATES.COPILOT });
      return;
    }
  } while (Date.now() < deadline);

  if (!ctx.dryRun) await cancelCopilotRequest(ctx);
  await launchCursorReview(ctx, latest.pull);
}

async function beginCopilotRequest(ctx, snap) {
  if (copilotStarted(snap)) {
    await writeState(ctx, { state: STATES.COPILOT });
    return false;
  }

  if (!ctx.ownerToken) {
    console.log('No OWNER_COPILOT_REQUEST_TOKEN; Copilot cannot review an agent PR');
    await launchCursorReview(ctx, snap.pull);
    return false;
  }

  if (!ctx.dryRun) {
    if (copilotRequested(snap.pull)) await cancelCopilotRequest(ctx);
    const error = await requestCopilot(ctx);
    if (error) {
      console.log(`Copilot request failed: ${error}`);
      await launchCursorReview(ctx, snap.pull);
      return false;
    }
  }
  await writeState(ctx, { state: STATES.REQUESTED, requested_at: new Date().toISOString() });
  return true;
}

async function run(ctx) {
  if (String(process.env.PR_REVIEW_FALLBACK || '').toLowerCase() === 'off') {
    console.log('PR_REVIEW_FALLBACK=off; nothing to do');
    return;
  }

  const first = await snapshot(ctx);
  const gate = shouldHandlePr(first.pull, ctx.botAuthors);
  if (!gate.ok) {
    console.log(`skip: ${gate.reason}`);
    return;
  }

  const issueComments = await listAll(`${ctx.base}/issues/${ctx.prNumber}/comments`, ctx.token);
  const marker = parseStateMarker(issueComments);
  ctx.stateCommentId = marker.commentId;
  const markerState = marker.state;

  if (markerState?.state === STATES.COPILOT) {
    console.log('skip: already handled (copilot)');
    return;
  }
  if (markerState?.state === STATES.CURSOR_LAUNCHED) {
    console.log('skip: already handled (cursor-launched)');
    return;
  }
  if (markerState?.state === STATES.UNAVAILABLE) {
    if (isConfigurationFailureReason(markerState.reason)) {
      console.log(`skip: configuration failure (${markerState.reason})`);
      process.exitCode = 1;
      return;
    }
    console.log(`skip: unavailable (${markerState.reason || 'unknown'})`);
    return;
  }
  if (markerState?.state === STATES.CURSOR_LAUNCH_INTENT) {
    return reconcileCursorLaunchIntent(ctx, first, markerState);
  }
  if (markerState?.state === STATES.REQUESTED) {
    console.log('resume: Copilot request already recorded; waiting without re-request');
    return waitForCopilotOrFallback(ctx, first);
  }

  const startedWait = await beginCopilotRequest(ctx, first);
  if (!startedWait) return;
  return waitForCopilotOrFallback(ctx, first);
}

function buildContext(flags, env = process.env) {
  const repoSlug = env.GITHUB_REPOSITORY;
  const prNumber = Number(flags.pr || env.PR_NUMBER);
  if (!repoSlug || !Number.isInteger(prNumber) || prNumber <= 0) {
    throw new Error('GITHUB_REPOSITORY and --pr <number> (or PR_NUMBER) are required');
  }
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is required');
  return {
    repoSlug,
    prNumber,
    base: `/repos/${repoSlug}`,
    token: env.GITHUB_TOKEN,
    ownerToken: env.OWNER_COPILOT_REQUEST_TOKEN || '',
    botToken: env.EXECUTE_PLAN_BOT_TOKEN || '',
    cursorApiKey: env.CURSOR_API_KEY || env.cursor_api_key || '',
    model: env.CURSOR_REVIEW_MODEL || DEFAULT_REVIEW_MODEL,
    botAuthors: parseBotAuthors(env.PR_REVIEW_BOT_AUTHORS),
    waitMs: positiveNumber(env.PR_REVIEW_WAIT_MIN, 8) * 60 * 1000,
    pollMs: positiveNumber(env.PR_REVIEW_POLL_SEC, 30) * 1000,
    dryRun: flags['dry-run'] === true || flags['dry-run'] === 'true' || env.DRY_RUN === 'true',
    stateCommentId: null,
  };
}

if (require.main === module) {
  const flags = parseFlags(process.argv.slice(2));
  Promise.resolve()
    .then(() => run(buildContext(flags)))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}

module.exports = { buildContext, run };
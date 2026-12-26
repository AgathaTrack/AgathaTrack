#!/usr/bin/env node
'use strict';

/**
 * Hourly watchdog for the Codex review of agent PRs to `main`.
 *   node scripts/codex_review_watchdog.js [--apply]
 *
 * Asks for a review (through secondary-review-request.yml) when a PR is ready and nobody asked, and posts one
 * alert per head when Codex does not answer or the request is blocked. Exits 1 when it posted an alert or failed
 * to check a PR. Dry run without `--apply`. Needs GITHUB_TOKEN and GITHUB_REPOSITORY.
 *
 * SSOT: docs/agent-efficiency/features/secondary-code-review.md (R-009, R-010)
 */

const { rest } = require('../.github/scripts/github-project-lib');
const { owners } = require('../.github/execute-plan.config.json');
const { parseFlags } = require('./lib/github_issue_workflow_lib');
const { getSecondaryReviewConfig } = require('./lib/secondary_review_config');
const { isSecondaryReviewHeadReady } = require('./lib/babysit_merge_ruleset_ci_lib');
const { listAll, readPrimaryReviewHold, readReviewHead, snapshot } = require('./secondary_review_request');
const {
  ALERTS,
  buildAlertComment,
  decideWatchdogAction,
  hasAlertForHead,
  hasSettled,
  isWatchedPull,
  requestRecordedSince,
} = require('./lib/codex_review_watchdog_lib');

const REQUEST_WORKFLOW = 'secondary-review-request.yml';
const CONFIRM_TIMEOUT_MS = 8 * 60 * 1000;
const CONFIRM_INTERVAL_MS = 20 * 1000;

function githubDeps({ repoSlug, token }) {
  const base = `/repos/${repoSlug}`;
  const ctx = (prNumber) => ({ base, token, prNumber, repoSlug });
  return {
    listPulls: () => listAll(`${base}/pulls?state=open&base=main`, token),
    snapshot: (n) => snapshot(ctx(n)),
    readHead: (n) => readReviewHead(ctx(n)),
    readHold: (n) => readPrimaryReviewHold(ctx(n)),
    dispatch: (n) => rest('POST', `${base}/actions/workflows/${REQUEST_WORKFLOW}/dispatches`, token, {
      ref: 'main', inputs: { pr_number: String(n) },
    }),
    comment: (n, body) => rest('POST', `${base}/issues/${n}/comments`, token, { body }),
    sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    now: () => Date.now(),
  };
}

/** Null when the head can be reviewed now, otherwise why not. Same conditions as the request script, plus settling. */
async function notReadyReason(deps, prNumber, headSha) {
  const head = await deps.readHead(prNumber);
  if (!isSecondaryReviewHeadReady(head, headSha)) return 'ci_not_green';
  if (!hasSettled(head.statusCheckRollup, deps.now())) return 'recently_changed';
  return deps.readHold(prNumber);
}

/** @returns {Promise<{ requested: number[], alerted: number[], errors: number[] }>} */
async function runWatchdog({ deps, apply = false, env = process.env, log = console.log }) {
  const result = { requested: [], alerted: [], errors: [] };
  const config = getSecondaryReviewConfig(env);
  if (config.effectiveMode === 'off' || String(env.SECONDARY_REVIEW_ACTUATOR || 'on').toLowerCase() === 'off') {
    log('Codex reviews are switched off; nothing to do');
    return result;
  }
  const runUrl = env.GITHUB_RUN_ID
    ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null;
  const prefix = apply ? '' : '[dry-run] ';

  const alertOnce = async (n, snap, alert, detail) => {
    const headSha = snap.pull.head.sha;
    if (hasAlertForHead(snap.issueComments, headSha)) {
      log(`#${n}: ${alert} (${detail}); already reported for this commit`);
      return;
    }
    log(`#${n}: ${prefix}alert ${alert} (${detail})`);
    if (apply) await deps.comment(n, buildAlertComment({ headSha, alert, detail, owners, runUrl }));
    result.alerted.push(n);
  };
  const guarded = async (n, fn) => {
    try {
      await fn();
    } catch (error) {
      log(`#${n}: check failed: ${error.message}`);
      result.errors.push(n);
    }
  };

  const pending = new Map();
  for (const { number: n } of (await deps.listPulls()).filter((pull) => isWatchedPull(pull, config))) {
    await guarded(n, async () => {
      const snap = await deps.snapshot(n);
      if (!isWatchedPull(snap.pull, config)) return;
      const action = decideWatchdogAction({ ...snap, env, now: deps.now() });
      const hold = action.request || action.alertWhenReady
        ? await notReadyReason(deps, n, snap.pull.head.sha) : null;
      if (action.alert && !(action.alertWhenReady && hold)) await alertOnce(n, snap, action.alert, action.detail);
      if (!action.request || hold) {
        log(`#${n}: no request (${hold || action.detail})`);
        return;
      }
      log(`#${n}: ${prefix}request Codex (${action.detail})`);
      const dispatchedAt = deps.now();
      if (apply) {
        await deps.dispatch(n);
        pending.set(n, { headSha: snap.pull.head.sha, dispatchedAt });
      }
      result.requested.push(n);
    });
  }

  // A dispatched request that dies early leaves no trace on the PR, so confirm each one was recorded.
  const deadline = deps.now() + CONFIRM_TIMEOUT_MS;
  while (pending.size > 0) {
    const expired = deps.now() >= deadline;
    for (const [n, { headSha, dispatchedAt }] of [...pending]) {
      await guarded(n, async () => {
        const snap = await deps.snapshot(n);
        const moved = !isWatchedPull(snap.pull, config) || snap.pull.head.sha !== headSha;
        if (moved || requestRecordedSince(snap.issueComments, dispatchedAt)) {
          pending.delete(n);
          if (moved) return;
          const { alert, alertWhenReady, detail } = decideWatchdogAction({ ...snap, env, now: deps.now() });
          if (alert && !alertWhenReady) await alertOnce(n, snap, alert, detail);
          return;
        }
        if (!expired) return;
        pending.delete(n);
        // The request script holds without a trace when the PR stopped being ready; that is not a failure.
        const hold = await notReadyReason(deps, n, headSha);
        if (hold) log(`#${n}: request held (${hold})`);
        else await alertOnce(n, snap, ALERTS.NOT_RECORDED, 'no_state_after_dispatch');
      });
      if (result.errors.includes(n)) pending.delete(n);
    }
    if (pending.size > 0) await deps.sleep(CONFIRM_INTERVAL_MS);
  }
  return result;
}

async function main(env = process.env) {
  const flags = parseFlags(process.argv.slice(2));
  const { GITHUB_REPOSITORY: repoSlug, GITHUB_TOKEN: token } = env;
  if (!repoSlug || !token) throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required');
  const apply = flags.apply === true || flags.apply === 'true';
  const result = await runWatchdog({ deps: githubDeps({ repoSlug, token }), apply, env });
  console.log(JSON.stringify(result));
  if (result.alerted.length > 0 || result.errors.length > 0) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { notReadyReason, runWatchdog };

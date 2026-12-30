#!/usr/bin/env node
'use strict';

/**
 * GitHub issue hygiene for autonomous agents (execute-plan, babysit-plus).
 *
 *   node scripts/github_issue_workflow.js comment --issue <n> --body "..."
 *   node scripts/github_issue_workflow.js start-work --issue <n> [--method light-plan] --body "..."
 *   node scripts/github_issue_workflow.js finish-work --issue <n> [--pr <m> | --no-work --reason "<text>"] [--force --reason "<text>"]
 *   node scripts/github_issue_workflow.js release-work --issue <n> [--reason "<text>"]
 *   node scripts/github_issue_workflow.js clear-queued --issue <n>
 *   node scripts/github_issue_workflow.js add-label --issue <n> --label <name> [--label <name> ...]
 *   node scripts/github_issue_workflow.js remove-label --issue <n> --label <name> [--label <name> ...]
 *   node scripts/github_issue_workflow.js aat-pass --issue <n> --body-file <path> [--merge <sha>]
 *   node scripts/github_issue_workflow.js aat-fail --issue <n> --body-file <path> --reason scope|implementation|quality [--merge <sha>]
 *   node scripts/github_issue_workflow.js aat-inconclusive --issue <n> --body-file <path> [--merge <sha>]
 */

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
}

const {
  postIssueComment,
  resolveRepository,
} = require('./lib/execute_plan_project');
const { createGitHubClient, resolveToken, MissingToken } = require('./lib/execute_plan_github');
const { parseFlags, readBody, repeatedFlag } = require('./lib/github_issue_workflow_lib');
const { appendAatMarker, normalizeAatFailReason } = require('./lib/github_issue_workflow_aat');
const { resolveAatMergeSha } = require('./lib/github_issue_workflow_aat_merge');
const { editIssueLabels } = require('./lib/github_issue_workflow_labels');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { unassignPoolAgents } = require('./issue_pipeline_v2_apply');
const {
  evaluateStartWorkClaim,
  callerContextFromEnv,
  buildForceOverrideComment,
} = require('./lib/github_issue_workflow_claim');
const { finishWork } = require('./lib/github_issue_workflow_closeout');
const { REMEDY, checkoutFreshness } = require('./lib/pipeline_checkout_freshness');
const { LIGHT_PLAN, buildHandStartMarker } = require('./lib/pipeline_light_plan_start');
const { releaseWork } = require('./lib/github_issue_workflow_release');
const {
  refusal,
  validateFinishWorkArgv,
  validateReleaseWorkArgv,
} = require('./lib/github_issue_workflow_strict_cli');

function usage() {
  console.error(`Usage:
  node scripts/github_issue_workflow.js comment --issue <n> [--body text | --body-file path]
  node scripts/github_issue_workflow.js start-work --issue <n> [--body text | --body-file path]
    [--method light-plan] [--lease-id <id>] [--force --reason "<text>"]
  node scripts/github_issue_workflow.js finish-work --issue <n>
    [--pr <merged-pr> | --no-work --reason "<text>"] [--force --reason "<text>"] [--by <login>] [--dry-run]
  node scripts/github_issue_workflow.js release-work --issue <n> [--reason "<text>"] [--by <login>] [--dry-run]
  node scripts/github_issue_workflow.js clear-queued --issue <n>
  node scripts/github_issue_workflow.js add-label --issue <n> --label <name> [--label <name> ...]
  node scripts/github_issue_workflow.js remove-label --issue <n> --label <name> [--label <name> ...]

  aat-pass | aat-inconclusive --issue <n> (--body | --body-file) [--merge <40-char-sha>]
  aat-fail --issue <n> (--body | --body-file) --reason scope|implementation|quality [--merge <40-char-sha>]

Agents do not write the Project Status field — use comments + the \`busy\` label. See .cursor/skills/agent-acceptance/SKILL.md
See docs/agent-efficiency/github-labels.md`);
  process.exit(1);
}

function printJson(obj) {
  console.log(JSON.stringify(obj, null, 2));
}

function exitRefusal(result, { stderrMessage } = {}) {
  if (stderrMessage) {
    console.error(stderrMessage);
  } else if (result?.message) {
    console.error(result.message);
  }
  printJson(result);
  process.exit(2);
}

function makeWorkflowClient() {
  const { owner, repo } = resolveRepository();
  // Link checks read the repository name from here to accept `Refs owner/repo#n`.
  process.env.GITHUB_REPOSITORY ||= `${owner}/${repo}`;
  const token = resolveToken();
  if (!token) {
    throw new MissingToken(
      'Set EXECUTE_PLAN_TOKEN, GH_TOKEN, PAWPET_CLAUDE_TOKEN (Claude Code), or GITHUB_TOKEN',
    );
  }
  return createGitHubClient({ repo: `${owner}/${repo}`, token });
}

async function startWork({
  issueNumber,
  body,
  client,
  config,
  flags = {},
  postComment = postIssueComment,
  listComments,
  now = Date.now(),
}) {
  const workflowConfig = config || loadConfig();
  const engineLogins = workflowConfig.engine?.logins || [];
  const limits = workflowConfig.limits;
  const me = await client.getAuthenticatedUser();
  const issue = await client.getIssue(issueNumber);
  const comments =
    typeof listComments === 'function'
      ? await listComments(issueNumber)
      : await client.listIssueComments(issueNumber);
  const labels = (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
  const force = Boolean(flags.force);
  const claim = evaluateStartWorkClaim({
    comments,
    now,
    config: workflowConfig,
    issueBody: issue.body || '',
    labels,
    engineLogins,
    limits,
    caller: callerContextFromEnv(),
    leaseId: flags['lease-id'],
    force,
  });
  if (!claim.ok) {
    const err = new Error(claim.reason);
    err.code = 'CLAIM_REFUSED';
    err.holder = claim.holder;
    throw err;
  }

  const current = (issue.assignees || []).map((user) => user.login);
  const assignees = unassignPoolAgents(current, workflowConfig);
  if (!assignees.includes(me.login)) {
    assignees.push(me.login);
  }

  const posts = [];
  if (force) {
    posts.push(await postComment(issueNumber, buildForceOverrideComment(flags.reason)));
  }
  const started = body || 'Work started.';
  // The record comes before `busy`: the label event wakes the engine, which must already see it.
  posts.push(await postComment(issueNumber, flags.method === LIGHT_PLAN ? `${buildHandStartMarker()}\n${started}` : started));
  const labelResult = await editIssueLabels(client, issueNumber, { add: ['busy'] });
  const assignResult = await client.updateIssue(issueNumber, { assignees });
  return {
    comment: posts.at(-1),
    forceComment: posts.length > 1 ? posts[0] : null,
    labels: labelResult,
    assignees: assignResult,
  };
}

/** Post comment with marker. Marker is authoritative for the engine. */
async function aatVerdict({ issueNumber, verdict, flags, reason }) {
  const body = readBody(flags);
  if (!body) {
    throw new Error('aat verdict requires --body or --body-file');
  }
  const { owner, repo } = resolveRepository();
  const mergeSha = await resolveAatMergeSha({
    issueNumber,
    owner,
    repo,
    merge: flags.merge,
  });
  const commentBody = appendAatMarker(body, verdict, mergeSha, reason);
  const commentResult = await postIssueComment(issueNumber, commentBody);
  return { mergeSha, comment: commentResult };
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) {
    usage();
  }

  switch (cmd) {
    case 'comment': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      const body = readBody(flags);
      if (!body) usage();
      printJson(await postIssueComment(issueNumber, body));
      break;
    }

    case 'start-work': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      if (flags.force && !flags.reason) {
        console.error('start-work: --force requires --reason');
        process.exit(1);
      }
      if (flags.method !== undefined && flags.method !== LIGHT_PLAN) {
        console.error(`start-work: --method accepts only ${LIGHT_PLAN}`);
        process.exit(1);
      }
      const body = readBody(flags) || 'Work started.';
      const client = makeWorkflowClient();
      try {
        printJson(
          await startWork({
            issueNumber,
            body,
            client,
            flags,
          }),
        );
      } catch (err) {
        if (err.code === 'CLAIM_REFUSED') {
          console.error(err.message);
          process.exit(2);
        }
        throw err;
      }
      break;
    }

    case 'finish-work': {
      const parsed = validateFinishWorkArgv(rest);
      if (!parsed.ok) {
        exitRefusal(parsed.refusal);
      }
      if (parsed.force && !String(parsed.reason || '').trim()) {
        console.error('finish-work: --force requires --reason');
        process.exit(2);
      }
      const freshness = checkoutFreshness();
      if (freshness.status === 'stale') {
        exitRefusal(refusal(
          'stale-checkout',
          `finish-work refused: main has ${freshness.missing} pipeline script commit(s) this checkout lacks. Run \`${REMEDY}\`, then retry.`,
          { remedy: REMEDY },
        ));
      }
      if (freshness.status === 'unverified') {
        console.error('finish-work: could not compare this checkout with origin/main; continuing with these scripts.');
      }
      const client = makeWorkflowClient();
      const result = await finishWork({
        issueNumber: parsed.issueNumber,
        prNumber: parsed.prNumber,
        noWork: parsed.noWork,
        reason: parsed.reason,
        body: parsed.body,
        by: parsed.by,
        dryRun: parsed.dryRun,
        force: parsed.force,
        client,
        postComment: postIssueComment,
      });
      if (result.refused) {
        exitRefusal(result);
      }
      printJson(result);
      break;
    }

    case 'release-work': {
      const parsed = validateReleaseWorkArgv(rest);
      if (!parsed.ok) {
        exitRefusal(parsed.refusal);
      }
      const client = makeWorkflowClient();
      const result = await releaseWork({
        issueNumber: parsed.issueNumber,
        reason: parsed.reason,
        body: parsed.body,
        by: parsed.by,
        dryRun: parsed.dryRun,
        client,
        postComment: postIssueComment,
      });
      if (result.refused) {
        exitRefusal(result);
      }
      printJson(result);
      break;
    }

    case 'clear-queued': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      const client = makeWorkflowClient();
      const labelResult = await editIssueLabels(client, issueNumber, { remove: ['queued'] });
      printJson({ labels: labelResult });
      break;
    }

    case 'add-label':
    case 'remove-label': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      const labels = repeatedFlag(rest, 'label');
      if (labels.length === 0) usage();
      const client = makeWorkflowClient();
      const change = cmd === 'add-label' ? { add: labels } : { remove: labels };
      printJson(await editIssueLabels(client, issueNumber, change));
      break;
    }

    case 'aat-pass': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      printJson(await aatVerdict({ issueNumber, verdict: 'pass', flags }));
      break;
    }

    case 'aat-fail': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      const reason = normalizeAatFailReason(flags.reason);
      printJson(await aatVerdict({ issueNumber, verdict: 'fail', flags, reason }));
      break;
    }

    case 'aat-inconclusive': {
      const flags = parseFlags(rest);
      const issueNumber = Number(flags.issue);
      if (!Number.isInteger(issueNumber) || issueNumber < 1) usage();
      printJson(await aatVerdict({ issueNumber, verdict: 'inconclusive', flags }));
      break;
    }

    default:
      usage();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { aatVerdict, finishWork, releaseWork, startWork };
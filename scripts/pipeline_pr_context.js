#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { summarizeCiRollup } = require('./lib/babysit_merge_recheck_lib');

const SHA = /^[a-f0-9]{40}$/;
const POSITIVE = /^[1-9][0-9]*$/;
const LIMITS = { files: 20, threads: 8, checks: 8, section: 3000, logLines: 16, logLine: 220 };
const SECTIONS = new Set(['summary', 'objective', 'scope', 'acceptance', 'current', 'expected', 'steps', 'environment']);
const PR_FIELDS = 'url,headRefOid,baseRefName,isDraft,state,changedFiles,files,statusCheckRollup';

function clip(value, limit) {
  const text = String(value ?? '');
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
}

function checkState(check) {
  return String(check.conclusion || check.state || check.status || '').toUpperCase();
}

function actionableChecks(checks) {
  return checks.filter((check) => summarizeCiRollup([check]).state === 'red');
}

function buildPrContext(pr, review, comparison) {
  const files = comparison?.files ?? pr.files ?? [];
  const threads = review.threads ?? [];
  const checks = actionableChecks(pr.statusCheckRollup ?? []);

  return {
    pr: { url: pr.url, head: pr.headRefOid, base: pr.baseRefName, draft: pr.isDraft, state: pr.state },
    changes: {
      since: comparison?.since ?? null,
      history: comparison?.history ?? null,
      listed: files.length,
      total: comparison ? null : pr.changedFiles,
      capped: files.length > LIMITS.files || Boolean(comparison?.possiblyIncomplete) ||
        (!comparison && pr.changedFiles > files.length),
      paths: files.slice(0, LIMITS.files).map(({ path, previousPath }) => ({
        path: clip(path, 240), ...(previousPath ? { previousPath: clip(previousPath, 240) } : {}),
      })),
    },
    review: {
      readyForTriage: review.readyForTriage,
      unresolved: threads.length,
      capped: threads.length > LIMITS.threads,
      threads: threads.slice(0, LIMITS.threads).map(({ reviewer, path, line, url }) => ({
        reviewer: clip(reviewer, 50), path: path == null ? null : clip(path, 240), line, url: clip(url, 240),
      })),
    },
    checks: {
      state: summarizeCiRollup(pr.statusCheckRollup).state,
      total: pr.statusCheckRollup?.length ?? 0,
      failed: checks.length,
      capped: checks.length > LIMITS.checks,
      failures: checks.slice(0, LIMITS.checks).map((check) => ({
        name: clip(check.name || check.context, 160),
        state: checkState(check),
        url: clip(check.detailsUrl || check.targetUrl, 240),
      })),
    },
  };
}

function excerptLog(log) {
  const lines = log.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').split(/\r?\n/).filter((line) => line.trim());
  const tail = lines.slice(-4);
  const seen = new Set(tail);
  const matches = [];
  for (const line of lines) {
    if (matches.length >= LIMITS.logLines - tail.length) break;
    if (seen.has(line) || !/##\[error\]|\bfail(?:ed|ure)?\b|\berror\b|exception|assertion|traceback/i.test(line)) continue;
    seen.add(line);
    matches.push(line);
  }
  return {
    lines: [...matches, ...tail].map((line) => clip(line, LIMITS.logLine)),
    omitted: Math.max(0, lines.length - matches.length - tail.length),
  };
}

function pickFailedJob(pr, repo, id) {
  const prefix = 'https://github.com/' + repo + '/actions/runs/';
  return actionableChecks(pr.statusCheckRollup ?? []).find((check) => {
    const url = check.detailsUrl || '';
    if (!url.startsWith(prefix)) return false;
    return /^\d+\/job\/\d+$/.test(url.slice(prefix.length)) && url.endsWith('/job/' + id);
  }) ?? null;
}

function issueSection(payload, section, offset) {
  if (!SECTIONS.has(section)) throw new Error('unknown task section');
  const original = payload[section] ?? payload.reproduction[section];
  if (offset > original.length) throw new Error('offset beyond the current section');
  const text = original.slice(offset, offset + LIMITS.section);
  const nextOffset = offset + text.length < original.length ? offset + text.length : null;
  return { issue: payload.issue.number, url: payload.issue.url, section, offset, nextOffset, text };
}

function gh(args) {
  return execFileSync('gh', args, {
    encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function readPr(repo, number) {
  const data = JSON.parse(gh(['pr', 'view', number, '--repo', repo, '--json', PR_FIELDS]));
  if (!SHA.test(data.headRefOid || '')) throw new Error('GitHub did not return a PR head');
  return data;
}

function verifyUnchangedHead(repo, number, before) {
  const { headRefOid } = JSON.parse(gh(['pr', 'view', number, '--repo', repo, '--json', 'headRefOid']));
  if (headRefOid !== before) throw new Error('PR head moved while reading context; rerun on the new head');
}

function readComparison(repo, since, head) {
  if (since === head) return { since, history: 'identical', files: [] };
  const comparison = JSON.parse(gh([
    'api', 'repos/' + repo + '/compare/' + since + '...' + head,
    '--jq', '{status, files: [.files[]? | {path: .filename, previousPath: .previous_filename}]}',
  ]));
  if (comparison.status !== 'ahead') {
    throw new Error('previous head is not an ancestor; use the current PR file summary after a rebase');
  }
  return { since, history: comparison.status, files: comparison.files, possiblyIncomplete: comparison.files.length >= 300 };
}

function requirePositive(value, label) {
  if (!POSITIVE.test(value || '') || !Number.isSafeInteger(Number(value))) {
    throw new Error(label + ' must be a positive number');
  }
  return value;
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!['pr', 'job', 'issue-section'].includes(command)) {
    throw new Error('expected pr --pr <number> [--since <sha>], job --pr <number> --job <id>, or issue-section --issue <number> --section <name> [--offset <n>]');
  }
  const options = command === 'pr'
    ? { pr: { type: 'string' }, since: { type: 'string' } }
    : command === 'job'
      ? { pr: { type: 'string' }, job: { type: 'string' } }
      : { issue: { type: 'string' }, section: { type: 'string' }, offset: { type: 'string', default: '0' } };
  const { values } = parseArgs({ args, options });
  const { resolveRepository } = require('./lib/execute_plan_project');
  const { owner, repo } = resolveRepository();
  const slug = owner + '/' + repo;

  if (command === 'issue-section') {
    const number = requirePositive(values.issue, 'issue');
    if (!/^\d+$/.test(values.offset) || !Number.isSafeInteger(Number(values.offset)) || !SECTIONS.has(values.section)) {
      throw new Error('provide a task section and an optional non-negative offset');
    }
    const issue = JSON.parse(gh(['api', 'repos/' + slug + '/issues/' + number]));
    if (issue.pull_request) throw new Error('issue-section requires an issue number');
    const { buildAgentPayload } = require('../.github/scripts/agent-payload-lib');
    const payload = buildAgentPayload({
      number: issue.number, title: issue.title, url: issue.html_url, body: issue.body,
      labels: (issue.labels || []).map(({ name }) => name),
    }, 'https://github.com/' + slug);
    console.log(JSON.stringify(issueSection(payload, values.section, Number(values.offset)), null, 2));
    return;
  }

  const number = requirePositive(values.pr, 'PR');
  if (values.since !== undefined && !SHA.test(values.since)) throw new Error('--since requires a full previous head SHA');
  const pr = readPr(slug, number);

  if (command === 'job') {
    const id = requirePositive(values.job, 'job');
    const target = pickFailedJob(pr, slug, id);
    if (!target) throw new Error('job is not a failed Actions check on the current PR head');
    const log = gh(['run', 'view', '--repo', slug, '--job', id, '--log-failed']);
    verifyUnchangedHead(slug, number, pr.headRefOid);
    console.log(JSON.stringify({ job: id, head: pr.headRefOid, url: target.detailsUrl, ...excerptLog(log) }, null, 2));
    return;
  }

  const review = JSON.parse(execFileSync(process.execPath, [
    require.resolve('./babysit_pr_reviews'), 'collect', '--pr', pr.url,
  ], { encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
  const comparison = values.since ? readComparison(slug, values.since, pr.headRefOid) : null;
  verifyUnchangedHead(slug, number, pr.headRefOid);
  console.log(JSON.stringify(buildPrContext(pr, review, comparison), null, 2));
}

if (require.main === module) {
  require('./lib/env_proxy_reexec').reexecWithEnvProxy();
  try {
    main();
  } catch (error) {
    // execFileSync errors can carry raw review output or complete CI logs.
    console.error('pipeline_pr_context: ' + (error.cmd ? 'GitHub context read failed; inspect the specific PR or job' : error.message));
    process.exitCode = 1;
  }
}

module.exports = { buildPrContext, excerptLog, issueSection, pickFailedJob };

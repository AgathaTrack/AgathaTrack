#!/usr/bin/env node
'use strict';

/**
 * Daily sweep: open issues that look done but are still open (report or optional auto-close).
 *
 * Usage:
 *   node scripts/issue_done_sweep.js [--mode report|close] [--report-issue <n>]
 */
const { parseRepo, rest } = require('../.github/scripts/github-project-lib');
const { listLinkedPrs } = require('./issue_pipeline_v2_release');
const { latestDeploySha, deployContains } = require('./issue_pipeline_v2_release');
const { classifyOpenIssue, labelNames } = require('./lib/issue_done_sweep_classify');
const { parseIssueFields } = require('./issue_pipeline_v2_fields');
const { loadOrgFields } = require('./issue_pipeline_v2_fields');

const SWEEP_MARKER = '<!-- issue-done-sweep-report -->';
const MAX_PAGES = 50;

function sweepModeFromEnv() {
  const raw = String(process.env.ISSUE_DONE_SWEEP_MODE || 'report').trim().toLowerCase();
  return raw === 'close' ? 'close' : 'report';
}

async function listOpenIssues({ owner, repo, token, restFn }) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await restFn(
      'GET',
      `/repos/${owner}/${repo}/issues?state=open&per_page=100&page=${page}`,
      token,
    );
    out.push(...(batch || []).filter((item) => !item.pull_request));
    if (!batch || batch.length < 100) {
      break;
    }
  }
  return out;
}

function buildReportBody({ generatedAt, ready, needsReview, mode }) {
  const section = (title, rows) => {
    if (!rows.length) {
      return `### ${title}\n\n_None._\n`;
    }
    const lines = rows.map((r) => `- #${r.number} — ${r.title} — _${r.reason || r.bucket}_`);
    return `### ${title}\n\n${lines.join('\n')}\n`;
  };
  return [
    SWEEP_MARKER,
  `# Done-but-open sweep (${generatedAt})`,
    '',
    `Mode: \`${mode}\` (set repo variable \`ISSUE_DONE_SWEEP_MODE=close\` to auto-close ready issues).`,
    '',
    section('Ready to close', ready),
    section('Needs review', needsReview),
  ].join('\n');
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!repository || !token) {
    throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required');
  }
  const { owner, repo } = parseRepo(repository);
  const mode = sweepModeFromEnv();
  const reportIssue = Number(process.env.ISSUE_DONE_SWEEP_REPORT_ISSUE || process.argv.find((a, i) => process.argv[i - 1] === '--report-issue') || 0) || null;
  const prodSha = await latestDeploySha({ owner, repo, environment: 'PROD', token });
  const fields = await loadOrgFields({ token });
  const issues = await listOpenIssues({ owner, repo, token, restFn: rest });
  const ready = [];
  const needsReview = [];
  for (const issue of issues) {
    if (reportIssue && issue.number === reportIssue) {
      continue;
    }
    let parsed = { stage: '' };
    try {
      parsed = parseIssueFields(issue, fields);
    } catch {
      needsReview.push({ number: issue.number, title: issue.title, bucket: 'needs_review', reason: 'unreadable fields' });
      continue;
    }
    let linkedPrs = [];
    try {
      const linked = await listLinkedPrs({ owner, repo, issueNumber: issue.number, token, issue, stage: parsed.stage });
      linkedPrs = linked.mergedIntoMain || linked.merged || [];
    } catch {
      needsReview.push({ number: issue.number, title: issue.title, bucket: 'needs_review', reason: 'unreadable linked PRs' });
      continue;
    }
    const openLinked = (linkedPrs || []).filter((pr) => pr.state === 'open').length;
    let prodContainsMerge = false;
    const titleLinked = linkedPrs.find((pr) => pr.merged_at && /\(#\d+\)/.test(pr.title || ''));
    if (titleLinked?.merge_commit_sha && prodSha) {
      prodContainsMerge = await deployContains({
        owner,
        repo,
        mergeSha: titleLinked.merge_commit_sha,
        deploySha: prodSha,
        token,
      });
    }
    const bucket = classifyOpenIssue({
      issue,
      stage: parsed.stage,
      linkedPrs,
      prodContainsMerge,
      openLinkedPrs: openLinked,
      blocked: parsed.blocked,
      acceptanceFailed: String(parsed.acceptance || '').toLowerCase() === 'fail',
      blockedByOpen: [],
      subIssuesOpen: 0,
    });
    if (bucket === 'ready_to_close') {
      ready.push({ number: issue.number, title: issue.title, bucket });
    } else if (bucket === 'needs_review') {
      needsReview.push({ number: issue.number, title: issue.title, bucket, reason: parsed.stage || 'checklist or link' });
    }
  }
  const body = buildReportBody({
    generatedAt: new Date().toISOString(),
    ready,
    needsReview,
    mode,
  });
  console.log(JSON.stringify({ mode, ready: ready.length, needs_review: needsReview.length }));
  if (reportIssue) {
    const { upsertMarkerComment } = require('../.github/scripts/github-project-lib');
    await upsertMarkerComment({
      owner,
      repo,
      issueNumber: reportIssue,
      marker: SWEEP_MARKER,
      body,
      token,
    });
  } else {
    console.log(body);
  }
  if (mode === 'close') {
    for (const row of ready) {
      const issue = issues.find((i) => i.number === row.number);
      if (!issue) continue;
      const recheck = classifyOpenIssue({
        issue,
        stage: parseIssueFields(issue, fields).stage,
        linkedPrs: [],
        prodContainsMerge: true,
        openLinkedPrs: 0,
      });
      if (recheck !== 'ready_to_close') {
        continue;
      }
      await rest('POST', `/repos/${owner}/${repo}/issues/${row.number}/comments`, token, {
        body: `${SWEEP_MARKER}\nAuto-closed by issue-done sweep: delivery in production and checklist complete.`,
      });
      await rest('PATCH', `/repos/${owner}/${repo}/issues/${row.number}`, token, { state: 'closed', state_reason: 'completed' });
    }
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { main, buildReportBody, sweepModeFromEnv };
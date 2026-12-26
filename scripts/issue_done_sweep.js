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
const { classifyOpenIssue, prTitleDeliversIssue } = require('./lib/issue_done_sweep_classify');
const { parseIssueFields } = require('./issue_pipeline_v2_fields');
const { loadOrgFields } = require('./issue_pipeline_v2_fields');
const { fetchIssueBlockedBy } = require('./issue_pipeline_v2_graphql');
const { listSubIssues } = require('./issue_pipeline_v2_umbrella');

const SWEEP_MARKER = '<!-- issue-done-sweep-report -->';
const MAX_PAGES = 50;

/** The acceptance engine writes the Acceptance org field as `Failed` (issue_pipeline_v2_acceptance.js). */
function isAcceptanceFailed(parsed) {
  return String(parsed.acceptance || '').trim().toLowerCase() === 'failed';
}

/**
 * `listLinkedPrs` returns normalized fields (mergedAt, mergeSha) without title or body. Classification
 * needs the REST shape, so each linked PR is read once more. A failed read throws; the caller fails closed.
 */
async function readLinkedPrEvidence({ owner, repo, token, linkedPrs }) {
  const evidence = [];
  for (const pr of linkedPrs) {
    const raw = await rest('GET', `/repos/${owner}/${repo}/pulls/${pr.number}`, token);
    const mergedAt = raw.merged_at || null;
    const mergeSha = raw.merge_commit_sha || null;
    // A PR title can be edited after merge; the squash subject on `main` is the immutable delivery declaration.
    let title = raw.title || '';
    if (mergedAt && mergeSha) {
      const commit = await rest('GET', `/repos/${owner}/${repo}/commits/${mergeSha}`, token);
      title = String(commit?.commit?.message || '').split('\n')[0];
    }
    evidence.push({
      number: pr.number,
      state: raw.state,
      title,
      body: raw.body || '',
      merged_at: mergedAt,
      merge_commit_sha: mergeSha,
    });
  }
  return evidence;
}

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
  const fields = await loadOrgFields({ org: owner, token });
  const issues = await listOpenIssues({ owner, repo, token, restFn: rest });
  const ready = [];
  const needsReview = [];
  const evidenceByNumber = new Map();
  for (const issue of issues) {
    if (reportIssue && issue.number === reportIssue) {
      continue;
    }
    let parsed;
    try {
      parsed = parseIssueFields(issue, fields);
    } catch {
      needsReview.push({ number: issue.number, title: issue.title, bucket: 'needs_review', reason: 'unreadable fields' });
      continue;
    }
    let linkedPrs;
    try {
      const linked = await listLinkedPrs({ owner, repo, issueNumber: issue.number, token, issue, stage: parsed.stage });
      // An unreadable linked PR is missing from the list; close decisions must not rest on an incomplete list.
      if (linked.incomplete) throw new Error('linked PR evidence incomplete');
      linkedPrs = await readLinkedPrEvidence({ owner, repo, token, linkedPrs: linked.prs || [] });
    } catch {
      needsReview.push({ number: issue.number, title: issue.title, bucket: 'needs_review', reason: 'unreadable linked PRs' });
      continue;
    }
    // Blockers and sub-issues fail closed: an unreadable list is never read as "none open".
    const blockers = await fetchIssueBlockedBy({ owner, repo, issueNumber: issue.number, token });
    if (blockers.error) {
      needsReview.push({ number: issue.number, title: issue.title, bucket: 'needs_review', reason: 'unreadable blockers' });
      continue;
    }
    let subIssues;
    try {
      subIssues = await listSubIssues({ owner, repo, issueNumber: issue.number, token });
    } catch {
      needsReview.push({ number: issue.number, title: issue.title, bucket: 'needs_review', reason: 'unreadable sub-issues' });
      continue;
    }
    const openLinked = linkedPrs.filter((pr) => pr.state === 'open').length;
    let prodContainsMerge = false;
    // The latest delivery merge decides containment: an earlier deployed merge does not cover a later one.
    const titleLinked = linkedPrs
      .filter((pr) => prTitleDeliversIssue(pr, issue.number))
      .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at))[0];
    if (titleLinked?.merge_commit_sha && prodSha) {
      prodContainsMerge = await deployContains({
        owner,
        repo,
        mergeSha: titleLinked.merge_commit_sha,
        deploySha: prodSha,
        token,
      });
    }
    const evidence = {
      issue,
      stage: parsed.stage,
      linkedPrs,
      prodContainsMerge,
      openLinkedPrs: openLinked,
      blocked: parsed.blocked,
      acceptanceFailed: isAcceptanceFailed(parsed),
      blockedByOpen: blockers.open,
      subIssuesOpen: subIssues.filter((sub) => sub.state === 'open').length,
    };
    const bucket = classifyOpenIssue(evidence);
    if (bucket === 'ready_to_close') {
      ready.push({ number: issue.number, title: issue.title, bucket });
      evidenceByNumber.set(issue.number, evidence);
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
      const evidence = evidenceByNumber.get(row.number);
      if (!evidence) continue;
      // Re-read the issue itself (labels, Stage, Blocked, Acceptance) right before closing; the
      // linked-PR, deploy and blocker evidence from the sweep is reused as read.
      const current = await rest('GET', `/repos/${owner}/${repo}/issues/${row.number}`, token);
      if (current.state !== 'open') continue;
      const currentFields = parseIssueFields(current, fields);
      const recheck = classifyOpenIssue({
        ...evidence,
        issue: current,
        stage: currentFields.stage,
        blocked: currentFields.blocked,
        acceptanceFailed: isAcceptanceFailed(currentFields),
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
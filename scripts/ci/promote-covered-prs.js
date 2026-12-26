#!/usr/bin/env node
'use strict';
// Covered PRs for a UAT promotion (promote-uat.yml, promote-tag job).
//
// A coalesced Pre-UAT run can cover several merges, but the tag names only the
// PR on the tested commit. This lists the PRs merged between the previous green
// Pre-UAT head and the promoted commit, so the promotion manifest can record them.
//
// Approximation: the window starts at the previous green Pre-UAT head, not the
// previous promoted tag. A green run that was not promoted can move the window
// start forward. Treat covered_pr_numbers as "PRs since the last green Pre-UAT".
//
// Never fails the promotion: on any error it prints an empty list and a reason.
//
// Environment:
//   GITHUB_REPOSITORY, GITHUB_TOKEN, COMMIT_SHA, PRE_UAT_RUN_ID (optional)
// Stdout: JSON {"covered_pr_numbers":[...],"window_base_sha":"...","note":"..."}

const WORKFLOW_FILE = 'pre-uat-e2e.yml';
const SQUASH_SUBJECT = /\(#(\d+)\)\s*$/;
const MERGE_SUBJECT = /^Merge pull request #(\d+)\b/;

// Pure: PR numbers from commit messages (squash subjects end "(#N)", merge commits start "Merge pull request #N").
function extractPrNumbers(commitMessages) {
  const seen = new Set();
  const numbers = [];
  for (const message of commitMessages) {
    const subject = String(message || '').split('\n')[0].trim();
    const match = SQUASH_SUBJECT.exec(subject) || MERGE_SUBJECT.exec(subject);
    if (match && !seen.has(match[1])) {
      seen.add(match[1]);
      numbers.push(Number(match[1]));
    }
  }
  return numbers;
}

// Pure: the newest green Pre-UAT head that is not the commit being promoted.
function pickPreviousGreenHead(runs, { preUatRunId, headSha }) {
  for (const run of runs) {
    if (String(run.id) === String(preUatRunId)) continue;
    if (run.head_sha === headSha) continue;
    if (run.conclusion !== 'success') continue;
    return run.head_sha;
  }
  return '';
}

async function apiGet(repo, token, path) {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) {
    throw new Error(`GET ${path} failed: HTTP ${response.status}`);
  }
  return response.json();
}

async function coveredPrs({ repo, token, headSha, preUatRunId }) {
  if (!preUatRunId) {
    return { covered_pr_numbers: [], window_base_sha: '', note: 'no Pre-UAT run id (manual dispatch)' };
  }
  const runs = await apiGet(
    repo,
    token,
    `/actions/workflows/${WORKFLOW_FILE}/runs?branch=main&status=success&per_page=20`,
  );
  const baseSha = pickPreviousGreenHead(runs.workflow_runs || [], { preUatRunId, headSha });
  if (!baseSha) {
    return { covered_pr_numbers: [], window_base_sha: '', note: 'no previous green Pre-UAT head' };
  }
  const compare = await apiGet(repo, token, `/compare/${baseSha}...${headSha}`);
  const messages = (compare.commits || []).map((commit) => commit.commit.message);
  const truncated = (compare.total_commits || messages.length) > messages.length;
  return {
    covered_pr_numbers: extractPrNumbers(messages),
    window_base_sha: baseSha,
    note: truncated ? 'compare truncated; list may be partial' : 'ok',
  };
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const headSha = process.env.COMMIT_SHA;
  const preUatRunId = process.env.PRE_UAT_RUN_ID || '';
  let result;
  try {
    if (!repo || !token || !headSha) throw new Error('GITHUB_REPOSITORY, GITHUB_TOKEN and COMMIT_SHA are required');
    result = await coveredPrs({ repo, token, headSha, preUatRunId });
  } catch (error) {
    result = { covered_pr_numbers: [], window_base_sha: '', note: `lookup failed: ${error.message}` };
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (require.main === module) {
  main();
}

module.exports = { extractPrNumbers, pickPreviousGreenHead };

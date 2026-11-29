'use strict';

const { rest } = require('../../.github/scripts/github-project-lib');
const { listLinkedPrs, normalizeListLinkedPrsResult } = require('../issue_pipeline_v2_release');
const { fetchAllPages } = require('../issue_pipeline_v2_comments');
const { lastMainMergeShaFromLinkedPrs, validateMergeSha } = require('./github_issue_workflow_aat');
const { resolveToken } = require('./execute_plan_github');

function resolveGhToken(env = process.env) {
  return resolveToken(null, env);
}

/**
 * @param {{ issueNumber: number, owner: string, repo: string, merge?: string, token?: string|null, listLinkedPrs?: typeof listLinkedPrs }} opts
 */
async function resolveAatMergeSha(opts) {
  if (opts.merge) {
    return validateMergeSha(opts.merge);
  }
  const token = Object.prototype.hasOwnProperty.call(opts, 'token')
    ? opts.token
    : resolveGhToken();
  if (!token) {
    throw new Error(
      'merge SHA required (--merge) or set GH_TOKEN / PAWPET_CLAUDE_TOKEN to resolve from linked PRs',
    );
  }
  const listFn = opts.listLinkedPrs || listLinkedPrs;
  const restFn = opts.restFn || rest;
  const base = `/repos/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.repo)}`;
  const comments =
    opts.comments ||
    (await fetchAllPages({
      path: `${base}/issues/${opts.issueNumber}/comments`,
      token,
      restFn,
    }));
  const linked = await listFn({
    owner: opts.owner,
    repo: opts.repo,
    issueNumber: opts.issueNumber,
    token,
    restFn,
    comments,
    stage: opts.stage || 'In Main',
    searchMemo: opts.searchMemo,
  });
  const { prs } = normalizeListLinkedPrsResult(linked);
  return lastMainMergeShaFromLinkedPrs(prs);
}

module.exports = { resolveAatMergeSha, resolveGhToken };
'use strict';

/**
 * Reads open issues marked `busy` and the agent ids their engine launch markers name.
 * Used by scripts/cursor_archive_idle_agents.js so an agent running an issue is never archived.
 * Needs a GitHub token with `issues: read` (Actions: github.token with `permissions: issues: read`).
 */

const { launchAgentIdsFromCommentBodies } = require('./cursor_archive_idle_agents_lib');

const GITHUB_API = 'https://api.github.com';
const MAX_PAGES = 50;

/**
 * @param {string} token
 * @param {string} pathAndQuery
 */
async function githubGet(token, pathAndQuery) {
  const response = await fetch(`${GITHUB_API}${pathAndQuery}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub ${pathAndQuery.split('?')[0]} failed (${response.status})`);
  }
  return response.json();
}

/**
 * Page through a GitHub list endpoint (per_page=100, page=N) until a short page.
 * @param {string} token
 * @param {string} path
 * @param {Record<string, string>} query
 */
async function githubList(token, path, query) {
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ ...query, per_page: '100', page: String(page) });
    const items = await githubGet(token, `${path}?${params.toString()}`);
    rows.push(...items);
    if (items.length < 100) {
      return rows;
    }
  }
  throw new Error(`GitHub ${path} exceeded ${MAX_PAGES} pages; refusing to guess the busy set`);
}

/**
 * @param {{ token: string, repo: string }} opts  repo as owner/name
 * @returns {Promise<Array<{ number: number, agentIds: string[] }>>}
 */
async function loadBusyIssueAgentIds({ token, repo }) {
  const issues = await githubList(token, `/repos/${repo}/issues`, { state: 'open', labels: 'busy' });
  const busy = issues.filter((issue) => !issue.pull_request);
  const out = [];
  for (const issue of busy) {
    const comments = await githubList(token, `/repos/${repo}/issues/${issue.number}/comments`, {});
    const agentIds = [...launchAgentIdsFromCommentBodies(comments.map((c) => c.body))];
    out.push({ number: issue.number, agentIds });
  }
  return out;
}

module.exports = { loadBusyIssueAgentIds };

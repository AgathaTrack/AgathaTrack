'use strict';

/**
 * Execute-plan v2 GitHub client (REST + GraphQL), Node built-ins only.
 * The only path for GitHub access in v2 code — no `gh`. Tests inject `fetchImpl`
 * (scripts/test/helpers/execute_plan_fake_fetch.js) and `sleep`.
 *
 * Claude Code cloud sessions (`CLAUDE_CODE_REMOTE=true`, or `opts.ccr`) cannot reach GraphQL.
 * There the three GraphQL methods use the CCR routes instead: review threads from
 * `GET …/pulls/{n}/ccr/review_threads` joined to the REST review comments (fails closed, see
 * scripts/lib/ccr_gh_shim_lib.js), auto-merge via `PUT` / `DELETE …/pulls/{n}/ccr/auto_merge`.
 */

const { ShimError, buildReviewThreadsResponse } = require('./ccr_gh_shim_lib');
const { listOpenPullsStrict: listOpenPullsStrictImpl } = require('./github_pulls_strict');

const DEFAULT_BASE_URL = 'https://api.github.com';
const RETRY_DELAYS_MS = [2000, 4000, 8000];
const RETRY_STATUSES = new Set([502, 503, 504]);
const REQUEST_TIMEOUT_MS = 30_000; // a hung call must not hold the driver until the job timeout
const PULL_FILES_LIMIT = 3000;
const REVIEW_THREAD_PAGE_CAP = 20;
const FILE_SHA_CONCURRENCY = 8;

class MissingToken extends Error {
  constructor(
    message = 'No GitHub token: set EXECUTE_PLAN_TOKEN, GH_TOKEN, PAWPET_CLAUDE_TOKEN, or GITHUB_TOKEN',
  ) {
    super(message);
    this.name = 'MissingToken';
  }
}

class RateLimited extends Error {
  constructor(message, resetAt) {
    super(message);
    this.name = 'RateLimited';
    /** @type {string} ISO time of x-ratelimit-reset */
    this.resetAt = resetAt;
  }
}

class PullFilesOverflow extends Error {
  constructor(message) {
    super(message);
    this.name = 'PullFilesOverflow';
  }
}

class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'GitHubError';
    /** @type {number} */
    this.status = status;
  }
}

function resolveToken(explicit, env = process.env) {
  return (
    explicit ||
    env.EXECUTE_PLAN_TOKEN ||
    env.GH_TOKEN ||
    env.PAWPET_CLAUDE_TOKEN ||
    env.GITHUB_TOKEN ||
    null
  );
}

/** Claude Code cloud session: the session proxy blocks GitHub GraphQL. */
function isClaudeCodeSession(env = process.env) {
  return env.CLAUDE_CODE_REMOTE === 'true';
}

function parseNextLink(header) {
  if (!header) return null;
  for (const part of header.split(',')) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="next"/);
    if (m) return m[1];
  }
  return null;
}

function resetAtFrom(headers) {
  const reset = Number(headers.get('x-ratelimit-reset'));
  return Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toISOString() : null;
}

function buildQuery(query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

async function mapWithConcurrency(items, limit, fn) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await fn(items[i]);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

async function readBody(res) {
  const text = await res.text();
  if (!text) return { text, data: null };
  try {
    return { text, data: JSON.parse(text) };
  } catch {
    return { text, data: null };
  }
}

/**
 * @param {{ repo: string, token?: string, fetchImpl?: typeof fetch, baseUrl?: string, sleep?: (ms:number)=>Promise<void>, ccr?: boolean }} opts
 *   `ccr` — use the CCR routes instead of GraphQL (default: on in a Claude Code cloud session).
 */
function createGitHubClient(opts) {
  const { repo, token: explicitToken } = opts || {};
  if (!/^[^/\s]+\/[^/\s]+$/.test(repo || '')) {
    throw new Error(`createGitHubClient: repo must be 'owner/name' (got ${JSON.stringify(repo)})`);
  }
  const [owner, name] = repo.split('/');
  const ccr = opts.ccr ?? isClaudeCodeSession();
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const baseUrl = (opts.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const sleep = opts.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const repoPath = `/repos/${owner}/${name}`;

  function headers(token) {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'execute-plan/2',
    };
  }

  /**
   * One HTTP exchange with retries. `target` is an API path or an absolute URL (Link pages).
   * @returns {Promise<{ status: number, headers: Headers, data: any, text: string }>}
   */
  async function send(method, target, { body, nullOn404 = false, redirect } = {}) {
    const token = resolveToken(explicitToken);
    if (!token) throw new MissingToken();
    const url = /^https?:\/\//.test(target) ? target : `${baseUrl}${target}`;
    const label = `${method} ${new URL(url).pathname}`;
    // Absolute targets come from Link headers; the token only ever goes to the API origin.
    if (new URL(url).origin !== new URL(baseUrl).origin) {
      throw new GitHubError(0, `${label}: refusing to send the token to another origin`);
    }
    const init = { method, headers: headers(token) };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers['Content-Type'] = 'application/json';
    }
    if (redirect) init.redirect = redirect;

    for (let attempt = 0; ; attempt += 1) {
      // Timeouts reject and propagate; they are never retried.
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (res.status >= 300 && res.status < 400 && redirect === 'manual') {
        return { status: res.status, headers: res.headers, data: null, text: '' };
      }
      const { text, data } = await readBody(res);
      if (res.ok) return { status: res.status, headers: res.headers, data, text };
      if (res.status === 404 && nullOn404) return { status: 404, headers: res.headers, data: null, text };

      if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
        const resetAt = resetAtFrom(res.headers);
        throw new RateLimited(`${label}: rate limit exhausted (resets ${resetAt || 'unknown'})`, resetAt);
      }
      const secondary =
        (res.status === 403 || res.status === 429) && /secondary rate limit/i.test(text);
      if ((RETRY_STATUSES.has(res.status) || secondary) && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      const detail = data && typeof data.message === 'string' ? data.message : res.statusText;
      throw new GitHubError(res.status, `${label} failed with ${res.status}${detail ? `: ${detail}` : ''}`);
    }
  }

  async function rest(method, path, options) {
    return (await send(method, `${repoPath}${path}`, options)).data;
  }

  /** Follows `Link: rel="next"`; `itemsKey` unwraps `{ total_count, <key>: [] }` pages. */
  async function paginate(path, { query, pages, itemsKey } = {}) {
    const items = [];
    let target = `${repoPath}${path}${buildQuery({ per_page: 100, ...query })}`;
    for (let page = 0; target && (pages === undefined || page < pages); page += 1) {
      const res = await send('GET', target);
      const chunk = itemsKey ? (res.data && res.data[itemsKey]) || [] : res.data || [];
      items.push(...chunk);
      target = parseNextLink(res.headers.get('link'));
    }
    return items;
  }

  async function graphql(query, variables) {
    const res = await send('POST', '/graphql', { body: { query, variables } });
    const errors = res.data && res.data.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      throw new GitHubError(res.status, `POST /graphql failed: ${errors.map((e) => e.message).join('; ')}`);
    }
    return res.data && res.data.data;
  }

  const enc = encodeURIComponent;

  /** GraphQL-shaped thread nodes from the CCR route (every thread in one response; it ignores paging). */
  async function ccrReviewThreads(n) {
    const route = `/pulls/${Number(n)}/ccr/review_threads`;
    const threads = await rest('GET', route);
    const comments = await paginate(`/pulls/${Number(n)}/comments`);
    try {
      return buildReviewThreadsResponse({ threads, comments }).data.repository.pullRequest.reviewThreads.nodes.map((t) => ({
        isResolved: t.isResolved,
        path: t.comments.nodes[0].path,
        comments: { nodes: t.comments.nodes.slice(0, 1) },
      }));
    } catch (e) {
      if (e instanceof ShimError) throw new GitHubError(422, `GET ${repoPath}${route}: ${e.message}`);
      throw e;
    }
  }

  async function graphqlReviewThreads(n) {
    const nodes = [];
    let after = null;
    for (let page = 0; ; page += 1) {
      if (page >= REVIEW_THREAD_PAGE_CAP) {
        throw new GitHubError(422, `POST /graphql: PR #${n} has more than ${REVIEW_THREAD_PAGE_CAP * 100} review threads`);
      }
      const data = await graphql(
        `query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){pullRequest(number:$number){reviewThreads(first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{isResolved path comments(first:1){nodes{url author{login}}}}}}}}`,
        { owner, name, number: Number(n), after },
      );
      const pr = data && data.repository && data.repository.pullRequest;
      if (!pr) throw new GitHubError(404, `POST /graphql: pull request #${n} not found`);
      nodes.push(...pr.reviewThreads.nodes);
      const info = pr.reviewThreads.pageInfo;
      if (!info || !info.hasNextPage) return nodes;
      after = info.endCursor;
    }
  }

  /** The CCR auto-merge route is keyed by PR number; GraphQL by node id. */
  function ccrPullNumber(caller, number) {
    if (!Number.isInteger(Number(number)) || Number(number) <= 0) {
      throw new Error(`${caller}: { number } is required in a Claude Code cloud session (CCR route)`);
    }
    return Number(number);
  }

  return {
    repo,
    /** True when GraphQL calls go to the CCR routes. */
    usesCcrRoutes: ccr,

    /** The account the token belongs to (`GET /user`). */
    getAuthenticatedUser: async () => (await send('GET', '/user')).data,

    // Issues, comments, labels
    getIssue: (n) => rest('GET', `/issues/${n}`),
    createIssue: ({ title, body, labels }) => rest('POST', '/issues', { body: { title, body, labels } }),
    updateIssue: (n, { title, body, state, state_reason, labels, assignees } = {}) => {
      const patch = { title, body, state, state_reason, labels, assignees };
      for (const key of Object.keys(patch)) if (patch[key] === undefined) delete patch[key];
      return rest('PATCH', `/issues/${n}`, { body: patch });
    },
    listOpenPullsStrict: (opts) => listOpenPullsStrictImpl(send, repoPath, opts),
    closeIssue: (n) => rest('PATCH', `/issues/${n}`, { body: { state: 'closed' } }),
    listIssueComments: (n, { pages } = {}) => paginate(`/issues/${n}/comments`, { pages }),
    getIssueComment: (id) => rest('GET', `/issues/comments/${id}`),
    createComment: (n, body) => rest('POST', `/issues/${n}/comments`, { body: { body } }),
    updateComment: (id, body) => rest('PATCH', `/issues/comments/${id}`, { body: { body } }),
    addLabels: (n, labels) => rest('POST', `/issues/${n}/labels`, { body: { labels } }),
    getActionsVariable: (name) =>
      rest('GET', `/actions/variables/${enc(name)}`, { nullOn404: true }),
    async ensureLabel(name, { color = 'FEF2C0', description = 'Execute-plan owner drill hold' } = {}) {
      const existing = await rest('GET', `/labels/${enc(name)}`, { nullOn404: true });
      if (existing) return existing;
      return rest('POST', '/labels', { body: { name, color, description } });
    },
    async removeLabel(n, label) {
      await rest('DELETE', `/issues/${n}/labels/${enc(label)}`, { nullOn404: true });
    },
    /** Issues only (items carrying `pull_request` are dropped); `labels` is an array joined with commas. */
    async listIssues({ labels, state = 'open', pages } = {}) {
      const query = { state, labels: Array.isArray(labels) ? labels.join(',') : labels };
      const items = await paginate('/issues', { pages, query });
      return items.filter((item) => !item.pull_request);
    },
    listIssueTimeline: (n, { pages } = {}) => paginate(`/issues/${n}/timeline`, { pages }),

    // Pull requests
    listPulls: ({ head, base, state, sort, direction, pages } = {}) =>
      paginate('/pulls', {
        pages,
        query: {
          head: head ? `${owner}:${head}` : undefined,
          base,
          state,
          sort,
          direction,
        },
      }),
    getPull: (n) => rest('GET', `/pulls/${n}`),
    listPullsForCommit: (sha) => rest('GET', `/commits/${encodeURIComponent(sha)}/pulls`),
    listPullCommits: (n, { pages } = {}) => paginate(`/pulls/${n}/commits`, { pages }),
    listPullReviews: (n, { pages } = {}) => paginate(`/pulls/${n}/reviews`, { pages }),
    async listPullFiles(n) {
      const files = await paginate(`/pulls/${n}/files`);
      // The API stops at 3000 files; at the cap, the PR's own count says whether some are missing.
      if (files.length >= PULL_FILES_LIMIT) {
        const pull = await rest('GET', `/pulls/${n}`);
        const total = Math.max(files.length, Number(pull && pull.changed_files) || 0);
        if (total > PULL_FILES_LIMIT) {
          throw new PullFilesOverflow(`PR #${n} changes ${total} files; the API lists at most ${PULL_FILES_LIMIT}`);
        }
      }
      return files;
    },
    createPull: ({ title, head, base, body, draft = false }) =>
      rest('POST', '/pulls', { body: { title, head, base, body, draft } }),
    mergePull: (n, { method = 'squash' } = {}) =>
      rest('PUT', `/pulls/${n}/merge`, { body: { merge_method: method } }),
    updateBranch: (n) => rest('PUT', `/pulls/${n}/update-branch`, { body: {} }),

    /**
     * Every thread: an unresolved thread past the first 100 must still block merge (GraphQL fails closed
     * past the cap; the CCR route fails closed when any review comment belongs to no thread).
     */
    async listUnresolvedThreads(n) {
      const nodes = ccr ? await ccrReviewThreads(n) : await graphqlReviewThreads(n);
      return nodes
        .filter((t) => !t.isResolved)
        .map((t) => {
          const first = (t.comments && t.comments.nodes && t.comments.nodes[0]) || {};
          return { url: first.url || null, path: t.path || null, author: (first.author && first.author.login) || null };
        });
    },
    /** `number` is required on the CCR route; GraphQL uses `nodeId`. */
    async enableAutoMerge(nodeId, method = 'SQUASH', { number } = {}) {
      const mergeMethod = String(method).toUpperCase();
      if (mergeMethod !== 'SQUASH' && mergeMethod !== 'MERGE') {
        throw new Error(`enableAutoMerge: method must be SQUASH or MERGE (got ${method})`);
      }
      if (ccr) {
        const n = ccrPullNumber('enableAutoMerge', number);
        return rest('PUT', `/pulls/${n}/ccr/auto_merge`, { body: { merge_method: mergeMethod.toLowerCase() } });
      }
      return graphql(
        `mutation($id:ID!,$method:PullRequestMergeMethod!){enablePullRequestAutoMerge(input:{pullRequestId:$id,mergeMethod:$method}){clientMutationId}}`,
        { id: nodeId, method: mergeMethod },
      );
    },
    async disableAutoMerge(nodeId, { number } = {}) {
      if (ccr) return rest('DELETE', `/pulls/${ccrPullNumber('disableAutoMerge', number)}/ccr/auto_merge`);
      return graphql(
        `mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}`,
        { id: nodeId },
      );
    },

    // Checks
    listCheckRuns: (sha, { pages } = {}) =>
      paginate(`/commits/${sha}/check-runs`, { pages, itemsKey: 'check_runs' }),
    listCommitStatuses: (sha, { pages } = {}) => paginate(`/commits/${sha}/statuses`, { pages }),
    createCommitStatus: (sha, { state, context, description, target_url }) =>
      rest('POST', `/statuses/${sha}`, { body: { state, context, description, ...(target_url ? { target_url } : {}) } }),

    // Commits, refs, contents
    async compare(base, head) {
      const data = await rest('GET', `/compare/${enc(base)}...${enc(head)}`);
      const commits = data.commits || [];
      return {
        status: data.status,
        ahead_by: data.ahead_by,
        behind_by: data.behind_by,
        merge_base_commit: data.merge_base_commit ? { sha: data.merge_base_commit.sha } : null,
        files: (data.files || []).map((f) => ({
          filename: f.filename,
          status: f.status,
          ...(f.previous_filename ? { previous_filename: f.previous_filename } : {}),
        })),
        commits: commits.map((c) => ({ sha: c.sha })),
        files_truncated: (data.files || []).length >= 300,
        commits_truncated: commits.length >= 250 && (data.ahead_by || 0) > commits.length,
      };
    },
    /** Commit SHA a branch, tag (annotated tags are peeled) or SHA resolves to. */
    getCommitSha: async (ref) => (await rest('GET', `/commits/${String(ref).split('/').map(enc).join('/')}`)).sha,
    getCommit: (ref) => rest('GET', `/commits/${String(ref).split('/').map(enc).join('/')}`),
    listTags: ({ pages } = {}) => paginate('/tags', { pages }),
    getBranch: (branch) => rest('GET', `/branches/${enc(branch)}`, { nullOn404: true }),
    createRef: (ref, sha) => rest('POST', '/git/refs', { body: { ref, sha } }),
    async getFileAtRef(path, ref) {
      const encodedPath = path.split('/').map(enc).join('/');
      const data = await rest('GET', `/contents/${encodedPath}${buildQuery({ ref })}`, { nullOn404: true });
      if (!data) return null;
      if (Array.isArray(data) || data.type !== 'file') {
        throw new GitHubError(422, `GET contents/${path}: not a file`);
      }
      return { content: Buffer.from(data.content || '', data.encoding || 'base64').toString('utf8'), sha: data.sha };
    },
    async blobShaMapForRef(ref) {
      const commitSha = await this.getCommitSha(ref);
      const tree = await rest('GET', `/git/trees/${enc(commitSha)}${buildQuery({ recursive: '1' })}`);
      if (!tree || tree.truncated) return null;
      const map = new Map();
      for (const entry of tree.tree || []) {
        if (entry.type === 'blob') map.set(entry.path, entry.sha);
      }
      return map;
    },

    /** Blob SHAs for many paths at one ref (git tree when possible; capped per-file fallback). */
    async getFileShasAtRef(paths, ref) {
      if (!paths.length) return new Map();
      const treeMap = await this.blobShaMapForRef(ref);
      if (treeMap) {
        const out = new Map();
        for (const path of paths) out.set(path, treeMap.get(path) ?? null);
        return out;
      }
      const pairs = await mapWithConcurrency(paths, FILE_SHA_CONCURRENCY, async (path) => {
        const file = await this.getFileAtRef(path, ref);
        return [path, file?.sha ?? null];
      });
      return new Map(pairs);
    },

    // Actions
    listWorkflowRuns: (file, { branch, event, status, per_page = 100, pages } = {}) =>
      paginate(`/actions/workflows/${enc(file)}/runs`, {
        pages,
        itemsKey: 'workflow_runs',
        query: { branch, event, status, per_page },
      }),
    getWorkflowRun: (runId) => rest('GET', `/actions/runs/${enc(runId)}`),
    listRunJobs: (runId, { pages } = {}) => paginate(`/actions/runs/${runId}/jobs`, { pages, itemsKey: 'jobs' }),
    async getJobLog(jobId) {
      const first = await send('GET', `${repoPath}/actions/jobs/${jobId}/logs`, { redirect: 'manual' });
      if (first.status < 300) return first.text;
      const location = first.headers.get('location');
      if (!location) throw new GitHubError(first.status, `GET job ${jobId} logs: redirect without location`);
      // The signed log URL must not receive the token.
      const res = await fetchImpl(new URL(location, baseUrl).toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new GitHubError(res.status, `GET job ${jobId} logs (download) failed with ${res.status}`);
      return res.text();
    },
    async dispatchWorkflow(file, ref, inputs = {}) {
      await rest('POST', `/actions/workflows/${enc(file)}/dispatches`, { body: { ref, inputs } });
    },
    getWorkflow: (file) => rest('GET', `/actions/workflows/${enc(file)}`),
  };
}

module.exports = {
  createGitHubClient,
  MissingToken,
  RateLimited,
  PullFilesOverflow,
  GitHubError,
  resolveToken,
  isClaudeCodeSession,
  parseNextLink,
  DEFAULT_BASE_URL,
  RETRY_DELAYS_MS,
  REQUEST_TIMEOUT_MS,
};

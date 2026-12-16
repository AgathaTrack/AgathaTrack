'use strict';

/**
 * `gh` wrapper for Claude Code cloud sessions, where the session proxy blocks GitHub GraphQL.
 *
 * The babysit scripts no longer need this wrapper: they read PRs, rollups and review threads through
 * REST (scripts/lib/babysit_rest_snapshot_lib.js) and fall back to the CCR review-thread route only
 * when GraphQL is refused. This wrapper remains for other callers that still spawn `gh` with the
 * old calls. Put `scripts/ccr-bin` first on PATH to use it.
 *
 * Answers these GraphQL-backed calls from REST and the CCR review-thread route:
 *   1. `gh api graphql` with the reviewThreads query of scripts/babysit_pr_reviews.js
 *   2. `gh pr view <pr> --json baseRefName,headRefName [--jq expr]` (scripts/babysit_sync_base.sh --pr)
 *   3. The merge-preflight reads (scripts/babysit_merge_preflight.mjs): `gh repo view --json nameWithOwner`,
 *      `gh pr view <pr> --json <snapshot fields>`, `gh pr list --state open --base <b> --limit <n> --json <snapshot fields>`
 *      (snapshot fields: number, url, baseRefName, headRefName, labels, updatedAt, title, mergeable, statusCheckRollup)
 * Every other call goes to the real gh untouched, so other GraphQL calls still fail loudly.
 *
 * Fails closed: an unknown query shape, a malformed thread, or a review comment that no thread
 * accounts for exits 1 — the scripts read that as an error, never as "no threads".
 * Policy: docs/agent-efficiency/autonomous-pr-policy.md §Automatic reviews.
 * The REST translation lives in scripts/lib/babysit_rest_snapshot_lib.js (shared with the scripts).
 * @module scripts/lib/ccr_gh_shim_lib
 */

const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');
const {
  RestSnapshotError,
  buildReviewThreadsResponse,
  checkRollupFromRest,
  fetchOpenPullSnapshots,
  fetchPullSnapshot,
  graphqlLogin,
  mergeableFromRest,
  pullSnapshot,
  slugFromRemote,
} = require('./babysit_rest_snapshot_lib');

/** Field set scripts/babysit_pr_reviews.js asks for (whitespace-insensitive match). */
const REVIEW_THREADS_QUERY = `query($owner: String!, $repo: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
    reviewThreads(first: 100, after: $after) { pageInfo { hasNextPage endCursor }
      nodes { isResolved comments(first: 10) { nodes { author { login } body path line url } } } } } } }`;

const PR_VIEW_FIELDS = Object.freeze({ baseRefName: '.base.ref', headRefName: '.head.ref' });

/** Same error class as the shared lib, so `instanceof ShimError` holds for its throws. */
const ShimError = RestSnapshotError;

const squash = (text) => String(text || '').replace(/\s+/g, '');

function isBabysitReviewThreadsQuery(query) {
  return squash(query) === squash(REVIEW_THREADS_QUERY);
}

/** `-f key=value` / `-F key=value` pairs of a `gh api` call. */
function parseFieldFlags(args) {
  const fields = {};
  for (let i = 0; i < args.length; i += 1) {
    if ((args[i] === '-f' || args[i] === '-F') && args[i + 1] !== undefined) {
      const pair = args[i + 1];
      const eq = pair.indexOf('=');
      if (eq > 0) fields[pair.slice(0, eq)] = pair.slice(eq + 1);
      i += 1;
    }
  }
  return fields;
}

/**
 * REST call that replaces `gh pr view <pr> --json <fields> [--jq expr]`, or null when the call
 * asks for anything this wrapper does not translate (it then goes to the real gh).
 */
function planPrView(args, { remoteUrl = null } = {}) {
  if (args[0] !== 'pr' || args[1] !== 'view') return null;
  const ref = args[2];
  const jsonAt = args.indexOf('--json');
  const jqAt = args.indexOf('--jq');
  const known = new Set([ref, '--json', args[jsonAt + 1], '--jq', args[jqAt + 1]]);
  if (!ref || ref.startsWith('-') || jsonAt < 0 || args.slice(2).some((a) => !known.has(a))) return null;
  const fields = String(args[jsonAt + 1] || '').split(',').filter(Boolean);
  if (fields.length === 0 || fields.some((f) => !PR_VIEW_FIELDS[f])) return null;

  let slug;
  let number;
  const url = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(ref);
  if (url) {
    [, slug, number] = url;
  } else if (/^\d+$/.test(ref)) {
    slug = slugFromRemote(remoteUrl);
    number = ref;
    if (!slug) throw new ShimError('cannot resolve owner/repo from the origin remote');
  } else {
    return null;
  }
  const projection = `{${fields.map((f) => `${f}: ${PR_VIEW_FIELDS[f]}`).join(', ')}}`;
  const jq = jqAt > 0 ? `${projection} | (${args[jqAt + 1]})` : projection;
  return ['api', `repos/${slug}/pulls/${number}`, '--jq', jq];
}

/** Fields of `gh pr view` / `gh pr list --json` the merge preflight reads (no --jq). */
const SNAPSHOT_FIELDS = Object.freeze(new Set([
  'number',
  'url',
  'baseRefName',
  'headRefName',
  'labels',
  'updatedAt',
  'title',
  'body',
  'mergeable',
  'statusCheckRollup',
  'state',
  'isDraft',
  'headRefOid',
]));
const SNAPSHOT_LIST_LIMIT_MAX = 100;

function snapshotFields(raw) {
  const fields = String(raw || '').split(',').filter(Boolean);
  if (fields.length === 0 || fields.some((field) => !SNAPSHOT_FIELDS.has(field))) return null;
  return fields;
}

/**
 * Plans the merge-preflight reads, or returns null when the call is not one of them. `--jq` pr-view calls
 * belong to planPrView (sync base); anything with other flags goes to the real gh.
 */
function planPrSnapshot(args, { remoteUrl = null } = {}) {
  if (args[0] === 'repo' && args[1] === 'view') {
    if (args.length !== 4 || args[2] !== '--json' || args[3] !== 'nameWithOwner') return null;
    const slug = slugFromRemote(remoteUrl);
    if (!slug) throw new ShimError('cannot resolve owner/repo from the origin remote');
    return { kind: 'repo', slug };
  }
  if (args[0] !== 'pr') return null;

  if (args[1] === 'view') {
    if (args.length !== 5 || args[3] !== '--json' || args.includes('--jq')) return null;
    const ref = args[2];
    const fields = snapshotFields(args[4]);
    if (!ref || ref.startsWith('-') || !fields) return null;
    const url = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(ref);
    if (url) return { kind: 'view', slug: url[1], number: url[2], fields };
    if (!/^\d+$/.test(ref)) return null;
    const slug = slugFromRemote(remoteUrl);
    if (!slug) throw new ShimError('cannot resolve owner/repo from the origin remote');
    return { kind: 'view', slug, number: ref, fields };
  }

  if (args[1] === 'list') {
    // Exact shape the preflight uses: pr list --state open --base <b> --limit <n> --json <fields>
    if (args.length !== 10 || args[2] !== '--state' || args[3] !== 'open' || args[4] !== '--base' ||
        args[6] !== '--limit' || args[8] !== '--json') return null;
    const base = args[5];
    const limit = Number(args[7]);
    const fields = snapshotFields(args[9]);
    if (!base || base.startsWith('-') || !fields) return null;
    if (!Number.isInteger(limit) || limit < 1 || limit > SNAPSHOT_LIST_LIMIT_MAX) return null;
    const slug = slugFromRemote(remoteUrl);
    if (!slug) throw new ShimError('cannot resolve owner/repo from the origin remote');
    return { kind: 'list', slug, base, limit, fields };
  }
  return null;
}

/** The same REST reads the babysit scripts make, through the real gh. */
function restApiFor(realGh) {
  return (apiPath) => runRealGh(realGh, ['api', apiPath]);
}

/** Runs a plan from planPrSnapshot against REST and returns the value gh would have printed as JSON. */
function runPrSnapshot(realGh, plan) {
  if (plan.kind === 'repo') return { nameWithOwner: plan.slug };
  if (plan.kind === 'view') {
    return fetchPullSnapshot({ api: restApiFor(realGh), repoPath: plan.slug, number: plan.number, fields: plan.fields });
  }
  return fetchOpenPullSnapshots({
    api: restApiFor(realGh),
    repoPath: plan.slug,
    base: plan.base,
    limit: plan.limit,
    fields: plan.fields,
  });
}

function isExecutable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** The real gh: `$REAL_GH`, else the first `gh` on PATH that is not this wrapper. */
function findRealGh({ env = process.env, selfPath } = {}) {
  if (env.REAL_GH) return env.REAL_GH;
  const self = selfPath ? fs.realpathSync(selfPath) : null;
  for (const dir of String(env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, 'gh');
    if (isExecutable(candidate) && fs.realpathSync(candidate) !== self) return candidate;
  }
  throw new ShimError('real gh not found on PATH (set REAL_GH)');
}

/** Runs the real gh; non-zero exit becomes a ShimError carrying its output. */
function runRealGh(realGh, args, { json = true } = {}) {
  const result = spawnSync(realGh, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new ShimError(`gh ${args.slice(0, 2).join(' ')} failed: ${(result.stderr || result.stdout || '').trim()}`);
  }
  return json ? JSON.parse(result.stdout || 'null') : result.stdout;
}

function reviewThreadsFromGitHub(realGh, fields) {
  if (fields.after) throw new ShimError('pagination cursor received, but this wrapper returns every thread in one page');
  const number = Number(fields.number);
  if (!fields.owner || !fields.repo || !Number.isInteger(number)) throw new ShimError('missing owner, repo or number');
  const slug = `${fields.owner}/${fields.repo}`;
  const threads = runRealGh(realGh, ['api', `repos/${slug}/pulls/${number}/ccr/review_threads`]);
  const pages = runRealGh(realGh, ['api', '--paginate', '--slurp', `repos/${slug}/pulls/${number}/comments?per_page=100`]);
  return buildReviewThreadsResponse({ threads, comments: (pages || []).flat() });
}

function readOriginRemote() {
  try {
    return execSync('git remote get-url origin', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/** Entry point for scripts/ccr-bin/gh. Returns the process exit code. */
function main(args, { env = process.env, selfPath, stdout = process.stdout, stderr = process.stderr } = {}) {
  try {
    const realGh = findRealGh({ env, selfPath });
    if (args[0] === 'api' && args[1] === 'graphql') {
      const fields = parseFieldFlags(args.slice(2));
      if (/reviewThreads/.test(fields.query || '')) {
        if (!isBabysitReviewThreadsQuery(fields.query)) {
          throw new ShimError('unrecognised reviewThreads query; update scripts/lib/ccr_gh_shim_lib.js to match');
        }
        stdout.write(JSON.stringify(reviewThreadsFromGitHub(realGh, fields)));
        return 0;
      }
    }
    const snapshotPlan = planPrSnapshot(args, { remoteUrl: readOriginRemote() });
    if (snapshotPlan) {
      stdout.write(JSON.stringify(runPrSnapshot(realGh, snapshotPlan)));
      return 0;
    }
    const restPrView = args[0] === 'pr' && args[1] === 'view' ? planPrView(args, { remoteUrl: readOriginRemote() }) : null;
    if (restPrView) {
      stdout.write(runRealGh(realGh, restPrView, { json: false }));
      return 0;
    }
    return spawnSync(realGh, args, { stdio: 'inherit' }).status ?? 1;
  } catch (error) {
    stderr.write(`ccr-gh: ${error.message}\n`);
    return 1;
  }
}

module.exports = {
  REVIEW_THREADS_QUERY,
  ShimError,
  buildReviewThreadsResponse,
  findRealGh,
  graphqlLogin,
  isBabysitReviewThreadsQuery,
  main,
  checkRollupFromRest,
  mergeableFromRest,
  parseFieldFlags,
  planPrSnapshot,
  planPrView,
  pullSnapshot,
  runPrSnapshot,
  slugFromRemote,
};

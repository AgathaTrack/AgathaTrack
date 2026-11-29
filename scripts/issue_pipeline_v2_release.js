'use strict';

/**
 * Pipeline v2 release readers (#2385 run B, P5): facts for the stages after Ready. Everything is
 * read, nothing is written: linked pull requests, the definition-of-done checklist, the engine's
 * own resume / intent-review markers, and what UAT and production have deployed.
 *
 * A pull request is "linked" to an issue when its body says `Refs|Closes|Fixes|Resolves #<n>`.
 * Candidates come from two places: the issue's timeline (cross-references) and a repo search of PR
 * bodies. GitHub does not always record a cross-reference, so the timeline alone can miss a merged
 * PR; the search closes that gap. Every candidate is still checked against its body. The merge that
 * counts is a merge into `main`; a phase PR merged into an integration branch is only open or closed work.
 */

const { rest } = require('../.github/scripts/github-project-lib');
const { PullFilesOverflow } = require('./lib/execute_plan_github');
const { fetchAllPages } = require('./issue_pipeline_v2_comments');
const { parseLaunchComment } = require('./issue_pipeline_v2_launch');

const PULL_FILES_LIMIT = 3000;

const RESUME = 'v2:resume';
const REOPENED = 'v2:reopened';
const INTENT_REVIEW = 'v2:intent-review';

/** Does `body` link to the issue with a closing or `Refs` keyword? */
function linksIssue(body, issueNumber) {
  const pattern = new RegExp(`\\b(?:fixes|closes|resolves|refs)\\s+#${issueNumber}\\b`, 'i');
  return pattern.test(String(body || ''));
}

const SEARCH_RESULTS_LIMIT = 50;

/**
 * Numbers of PRs in the repo whose body mentions `#<issueNumber>`. The caller checks each body with
 * `linksIssue`, so this only has to be a superset. A failed or rate-limited search returns nothing,
 * and the timeline candidates still stand: an unknown search must not block the issue.
 */
async function searchPrNumbersMentioning({ owner, repo, issueNumber, token, restFn }) {
  const query = `repo:${owner}/${repo} is:pr in:body "#${issueNumber}"`;
  try {
    const result = await restFn(
      'GET',
      `/search/issues?q=${encodeURIComponent(query)}&per_page=${SEARCH_RESULTS_LIMIT}`,
      token,
    );
    return (result?.items || []).map((item) => item.number).filter(Number.isInteger);
  } catch {
    return [];
  }
}

/**
 * Open pull requests that link the issue, and the merges into `main`. `restFn` is injected for tests.
 * @returns {Promise<Array<{number, state, merged, mergedAt, mergeSha, base, author, updatedAt}>>}
 */
async function listLinkedPrs({ owner, repo, issueNumber, token, restFn = rest }) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const timeline = await fetchAllPages({ path: `${base}/issues/${issueNumber}/timeline`, token, restFn });
  const numbers = new Set();
  for (const event of timeline) {
    const source = event.event === 'cross-referenced' ? event.source?.issue : null;
    if (
      source?.pull_request &&
      source.repository?.name === repo &&
      (source.repository?.owner?.login || owner) === owner
    ) {
      numbers.add(source.number);
    }
  }
  for (const number of await searchPrNumbersMentioning({ owner, repo, issueNumber, token, restFn })) {
    numbers.add(number);
  }
  const prs = [];
  for (const number of [...numbers].sort((a, b) => a - b)) {
    const pr = await restFn('GET', `${base}/pulls/${number}`, token);
    if (!linksIssue(pr.body, issueNumber)) {
      continue;
    }
    prs.push({
      number,
      state: pr.state,
      merged: Boolean(pr.merged),
      mergedAt: pr.merged_at || null,
      mergeSha: pr.merge_commit_sha || null,
      base: pr.base?.ref,
      author: pr.user?.login,
      updatedAt: pr.updated_at,
    });
  }
  return prs;
}

/**
 * Deferred live soaks may stay unticked in delivery DoD without blocking In Main (PIPE-V2-D-SOAK-010).
 * Only the explicit engine marker at the start of the checkbox line counts (not SOAK-REG-* ids — those are catalog metadata).
 */
const DEFERRED_SOAK_DOOD_UNTICKED =
  /^\s*[-*]\s+\[ \]\s*<!--\s*soak-dod:defer\s*-->/i;

function isDeferredSoakDoDLine(line) {
  return DEFERRED_SOAK_DOOD_UNTICKED.test(String(line || ''));
}

/** True when the checklist sections have no unticked box; no boxes at all counts as complete. */
function dodComplete(body) {
  const lines = String(body || '').split(/\r?\n/);
  let inSection = false;
  for (const line of lines) {
    const heading = /^#{1,4}\s*(.+?)\s*$/.exec(line);
    if (heading) {
      inSection = /definition of done|checklist/i.test(heading[1]);
      continue;
    }
    if (inSection && /^\s*[-*]\s+\[ \]/.test(line)) {
      if (isDeferredSoakDoDLine(line)) {
        continue;
      }
      return false;
    }
  }
  return true;
}

/** An intent review counts only for the merge it was requested for (a later merge needs a new one). */
function deriveIntentReviewFacts(comments, engineLogins, mergeSha) {
  if (!mergeSha) {
    return { requested: false };
  }
  const engine = new Set(engineLogins || []);
  let latest = null;
  const marker = new RegExp(`<!--\\s*${INTENT_REVIEW}\\b[^>]*\\bmerge=${mergeSha}\\b`);
  for (const comment of comments || []) {
    if (!engine.has(comment.user?.login)) {
      continue;
    }
    const body = comment.body || '';
    if (!marker.test(body)) {
      continue;
    }
    const at = Date.parse(comment.created_at);
    if (!Number.isFinite(at)) {
      continue;
    }
    const agentMatch = body.match(/\bagent=([^\s>]+)/);
    if (!latest || at > latest.requestedAt) {
      latest = { requested: true, agent: agentMatch?.[1] || null, requestedAt: at };
    }
  }
  return latest || { requested: false };
}

function intentReviewRequested(comments, engine, mergeSha) {
  return deriveIntentReviewFacts(comments, [...engine], mergeSha).requested;
}

function markerNote(comment, engine, marker) {
  return (
    engine.has(comment.user?.login) &&
    new RegExp(`<!--\\s*${marker}\\b`).test(comment.body || '')
  );
}

/**
 * A delivery run the engine started: `v2:launch-pending`, `v2:launch`, or `v2:launch-acked` with
 * `purpose=delivery` (or a legacy record with no purpose, treated as delivery). Doorbells and
 * `v2:launch-failed` do not count.
 */
function engineStartedRun(comment, engine) {
  if (!engine.has(comment.user?.login)) {
    return false;
  }
  const record = parseLaunchComment(comment);
  if (!record || record.purpose !== 'delivery') {
    return false;
  }
  return ['launch', 'launch-pending', 'launch-acked'].includes(record.kind);
}

/**
 * Delivery facts for In progress, In Main and In UAT.
 * `lastActivityAt` is the newest linked-PR update or non-engine comment: the engine's own
 * comments must not keep a stalled issue looking alive.
 */
function deriveDeliveryFacts({ issue, prs, comments, engineLogins }) {
  const engine = new Set(engineLogins || []);
  const merges = prs
    .filter((pr) => pr.merged && pr.base === 'main')
    .sort((a, b) => String(a.mergedAt).localeCompare(String(b.mergedAt)));
  const times = [
    ...prs.map((pr) => Date.parse(pr.updatedAt)),
    ...(comments || []).filter((c) => !engine.has(c.user?.login)).map((c) => Date.parse(c.created_at)),
  ].filter(Number.isFinite);
  const labels = (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name));
  const resumes = resumeRecords(comments, engine);
  const failedResumes = resumes.filter((record) => !record.ok);
  return {
    delivery: {
      busy: labels.includes('busy'),
      dodComplete: dodComplete(issue.body),
      openLinkedPrs: prs.filter((pr) => pr.state === 'open').length,
      mergedIntoMain: merges.length,
      mergedPrNumbers: merges.map((pr) => pr.number),
      lastMergeSha: merges.at(-1)?.mergeSha || null,
      lastActivityAt: times.length > 0 ? Math.max(...times) : null,
      // Only a resume that started uses the one resume; one that failed to start is retried on the backoff.
      resumed: resumes.some((record) => record.ok),
      failedResumes: failedResumes.length,
      lastResumeFailureAt: failedResumes.at(-1)?.at ?? null,
      // Only a run the engine started is the engine's to resume; a hand-driven issue has no record.
      engineLaunched: (comments || []).some((c) => engineStartedRun(c, engine)),
    },
    intentReview: deriveIntentReviewFacts(comments, engineLogins, merges.at(-1)?.mergeSha),
    prAuthors: [...new Set(prs.filter((pr) => pr.merged).map((pr) => pr.author).filter(Boolean))],
  };
}

/** Engine `v2:resume` records, oldest first: `{ ok, at }`. A record without `ok=0` started. */
function resumeRecords(comments, engine) {
  return (comments || [])
    .filter((c) => markerNote(c, engine, RESUME))
    .map((c) => ({ ok: !/<!--\s*v2:resume\b[^>]*\bok=0\b/.test(c.body || ''), at: Date.parse(c.created_at) }))
    .sort((a, b) => a.at - b.at);
}

/** The engine reopened this issue once; a second close is then taken as deliberate. */
function reopenedByEngine(comments, engineLogins) {
  const engine = new Set(engineLogins || []);
  return (comments || []).some((comment) => markerNote(comment, engine, REOPENED));
}

function buildReopened({ stage }) {
  return [
    `<!-- ${REOPENED} -->`,
    `This issue was closed while its \`Stage\` was **${stage}**, before Done. An issue stays open until production has the merge, so it was reopened. If the close was deliberate, set \`Stage\` to Backlog or Done, or label it \`manual-only\`; the engine does not reopen it a second time.`,
  ].join('\n');
}

function buildResume({ agent, ok }) {
  return [
    `<!-- ${RESUME} agent=${agent} ok=${ok ? 1 : 0} -->`,
    ok
      ? `The run on this issue went quiet, so ${agent} was started again. If it goes quiet again the issue is marked \`Blocked: stalled\`.`
      : `The run on this issue went quiet and restarting ${agent} failed. It is retried on the launch backoff.`,
  ].join('\n');
}

const DEPLOY_WORKFLOWS = { UAT: 'deploy-uat.yml', PROD: 'deploy-prod.yml' };

/**
 * The commit the newest successful run of a deploy workflow ran for, or null. The `UAT` / `PROD`
 * environments are also used by smoke, reset and gate jobs, so a deployment record there does not
 * mean "deployed"; a green run of the deploy workflow itself does. Its `head_sha` is the `main`
 * commit being promoted (checked against the real runs). `status=success&per_page=1` also means
 * there is nothing to page through.
 */
async function latestDeploySha({ owner, repo, environment, token, restFn = rest }) {
  const file = DEPLOY_WORKFLOWS[environment];
  if (!file) {
    throw new Error(`No deploy workflow for environment ${environment}`);
  }
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const runs = await restFn('GET', `${base}/actions/workflows/${file}/runs?status=success&branch=main&per_page=1`, token);
  return runs?.workflow_runs?.[0]?.head_sha || null;
}

/** Does `deploySha` contain `mergeSha`? Compare reports `ahead` or `identical` when it does. */
async function deployContains({ owner, repo, mergeSha, deploySha, token, restFn = rest }) {
  if (!mergeSha || !deploySha) {
    return false;
  }
  if (mergeSha === deploySha) {
    return true;
  }
  try {
    const compare = await restFn(
      'GET',
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/compare/${mergeSha}...${deploySha}`,
      token,
    );
    return compare.status === 'ahead' || compare.status === 'identical';
  } catch {
    return false;
  }
}

/**
 * Every changed file of every merged PR linked to the issue (#2514 P3). Fail closed on overflow or API errors.
 */
async function loadMergedPrChangedPaths({ owner, repo, prNumbers, token, restFn = rest, listPullFiles }) {
  if (!prNumbers?.length) {
    return { changedPaths: [], changedPathsError: 'no-merged-prs' };
  }
  const list = listPullFiles || (async (number) => {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const files = await fetchAllPages({ path: `${base}/pulls/${number}/files`, token, restFn });
    if (files.length >= PULL_FILES_LIMIT) {
      const pull = await restFn('GET', `${base}/pulls/${number}`, token);
      const total = Math.max(files.length, Number(pull?.changed_files) || 0);
      if (total > PULL_FILES_LIMIT) {
        throw new PullFilesOverflow(
          `PR #${number} changes ${total} files; the API lists at most ${PULL_FILES_LIMIT}`,
        );
      }
    }
    return files;
  });
  try {
    const paths = new Set();
    for (const number of prNumbers) {
      const files = await list(number);
      for (const file of files) {
        if (file?.filename) paths.add(file.filename);
        if (file?.previous_filename) paths.add(file.previous_filename);
      }
    }
    return { changedPaths: [...paths] };
  } catch (error) {
    if (error instanceof PullFilesOverflow || error?.name === 'PullFilesOverflow') {
      return { changedPathsError: 'overflow' };
    }
    return { changedPathsError: String(error?.message || error || 'files-api-error') };
  }
}

module.exports = {
  RESUME,
  engineStartedRun,
  INTENT_REVIEW,
  linksIssue,
  listLinkedPrs,
  loadMergedPrChangedPaths,
  dodComplete,
  isDeferredSoakDoDLine,
  deriveDeliveryFacts,
  buildResume,
  reopenedByEngine,
  buildReopened,
  latestDeploySha,
  deployContains,
};

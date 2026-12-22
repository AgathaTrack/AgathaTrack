'use strict';

const { spawnSync } = require('child_process');
const { parseRepo, rest } = require('../../.github/scripts/github-project-lib');
const { prLinksIssue } = require('./list_linked_prs');
const { DOORBELL_STAGES } = require('../issue_pipeline_v2_run_task');

const HANDOFF_REFUSAL =
  'done handoff refused: this branch has commits ahead of main but no open pull request links ' +
  'this issue with head matching this branch. Push if needed, run ' +
  '`node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base main --title "<title>" --role delivery-worker`, ' +
  'open a Refs PR, then record done handoff (or done complete after merge).';

function runGit(args, { git = 'git', cwd = process.cwd(), allowFailure = false } = {}) {
  const result = spawnSync(git, args, { encoding: 'utf8', cwd });
  if (result.status !== 0 && !allowFailure) {
    throw new Error(result.stderr?.trim() || `git ${args.join(' ')} failed`);
  }
  return { status: result.status ?? 1, stdout: (result.stdout || '').trim() };
}

function resolveMainRef({ git = 'git', cwd = process.cwd() } = {}) {
  for (const ref of ['origin/main', 'main']) {
    const probe = spawnSync(git, ['rev-parse', '--verify', ref], { encoding: 'utf8', cwd });
    if (probe.status === 0 && probe.stdout?.trim()) {
      return ref;
    }
  }
  throw new Error('cannot resolve main or origin/main');
}

/**
 * Commits on HEAD not reachable from main. Uses merge-base when available; falls back to
 * `${mainRef}..HEAD` when merge-base fails (shallow `main` in pipeline-claude-run.yml).
 * @returns {{ head: string, mainRef: string, ahead: number | null, aheadUnknown?: boolean }}
 */
function uniqueCommitsAheadOfMain({ branch, git, cwd } = {}) {
  const { stdout: head } = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], { git, cwd });
  if (head === 'HEAD') {
    throw new Error('detached HEAD; cannot evaluate delivery handoff');
  }
  const branchName = branch || head;
  const mainRef = resolveMainRef({ git, cwd });
  const mergeBase = runGit(['merge-base', mainRef, 'HEAD'], { git, cwd, allowFailure: true });
  let ahead;
  if (mergeBase.status === 0 && mergeBase.stdout) {
    const count = runGit(['rev-list', '--count', `${mergeBase.stdout}..HEAD`], { git, cwd, allowFailure: true });
    if (count.status !== 0) {
      return { head: branchName, mainRef, ahead: null, aheadUnknown: true };
    }
    ahead = Number(count.stdout);
  } else {
    const count = runGit(['rev-list', '--count', `${mainRef}..HEAD`], { git, cwd, allowFailure: true });
    if (count.status !== 0) {
      return { head: branchName, mainRef, ahead: null, aheadUnknown: true };
    }
    ahead = Number(count.stdout);
  }
  return { head: branchName, mainRef, ahead };
}

function handoffGuardExempt(env = process.env) {
  const purpose = String(env.PIPELINE_PURPOSE || env.INPUT_PURPOSE || '').trim();
  if (purpose === 'closeout' || purpose === 'doorbell' || purpose === 'babysit') {
    return true;
  }
  if (String(env.PIPELINE_DOORBELL_V2 || '') === '1') {
    return true;
  }
  const stage = String(env.PIPELINE_STAGE || '').trim();
  if (stage && DOORBELL_STAGES.has(stage)) {
    return true;
  }
  const method = String(env.PIPELINE_METHOD || env.INPUT_METHOD || 'PR').trim();
  if (method !== 'PR') {
    return true;
  }
  if (purpose && purpose !== 'delivery' && purpose !== 'resume') {
    return true;
  }
  return false;
}

/** True when `done handoff` must have an open linked PR into `main` on the run head. */
function handoffGuardApplies(env = process.env) {
  return !handoffGuardExempt(env);
}

async function listOpenLinkedPrsForHead({ owner, repo, issueNumber, headBranch, token, restFn = rest }) {
  const head = `${owner}:${headBranch}`;
  const path =
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls` +
    `?state=open&head=${encodeURIComponent(head)}&per_page=100`;
  const pulls = await restFn('GET', path, token);
  if (!Array.isArray(pulls)) {
    throw new Error('open PR lookup failed');
  }
  return pulls.filter((pr) => {
    const baseRef = pr.base?.ref || pr.base_ref || '';
    return baseRef === 'main' && prLinksIssue(pr, issueNumber);
  });
}

/**
 * Refuse done handoff when the run branch carries unique commits and no open linked PR uses that head.
 * @returns {Promise<{ ok: true, reason: string }>}
 */
async function evaluateDoneHandoffGuard({
  repo,
  issueNumber,
  token,
  env = process.env,
  git,
  cwd,
  restFn,
  gitInfo,
  openLinkedPrsForHead,
} = {}) {
  if (!handoffGuardApplies(env)) {
    return { ok: true, reason: 'exempt' };
  }
  if (!repo || !issueNumber || !token) {
    throw new Error('done handoff guard needs GITHUB_REPOSITORY, PIPELINE_ISSUE and a token');
  }
  const gitResult = gitInfo || uniqueCommitsAheadOfMain({ git, cwd });
  const { head, ahead, aheadUnknown } = gitResult;
  const { owner, repo: name } = parseRepo(repo);
  const loadLinked = async () =>
    openLinkedPrsForHead ||
    (await listOpenLinkedPrsForHead({
      owner,
      repo: name,
      issueNumber,
      headBranch: head,
      token,
      restFn,
    }));
  if (aheadUnknown) {
    const linked = await loadLinked();
    if (linked.length > 0) {
      return { ok: true, reason: 'open-linked-pr' };
    }
    const error = new Error(HANDOFF_REFUSAL);
    error.code = 'done-handoff-refused';
    throw error;
  }
  if (!Number.isFinite(ahead) || ahead <= 0) {
    return { ok: true, reason: 'no-unique-commits' };
  }
  const linked = await loadLinked();
  if (linked.length > 0) {
    return { ok: true, reason: 'open-linked-pr' };
  }
  const error = new Error(HANDOFF_REFUSAL);
  error.code = 'done-handoff-refused';
  throw error;
}

module.exports = {
  HANDOFF_REFUSAL,
  DOORBELL_STAGES,
  handoffGuardExempt,
  handoffGuardApplies,
  uniqueCommitsAheadOfMain,
  listOpenLinkedPrsForHead,
  evaluateDoneHandoffGuard,
};
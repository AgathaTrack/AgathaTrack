#!/usr/bin/env node
'use strict';

// Duplicate open-PR guard (#2907). Fixtures are the six historical pairs, with titles and branches from the GitHub REST API.

const test = require('node:test');
const assert = require('node:assert/strict');
const { runCheck } = require('./check_duplicate_open_pr');
const { titleSimilarity, normaliseTitle, refsIssueNumbers, taskIdPattern, classifyPull } = require('./lib/duplicate_open_pr');

const REPO = 'AgathaTrack/AgathaTrack';

function pr(number, title, headRef, baseRef, body = '') {
  return { number, title, body, head: { ref: headRef }, base: { ref: baseRef } };
}

// The six historical pairs (the newer PR is the caller, the older is still open then).
const P2678 = pr(2678, 'feat(care): D-CIE-031 completion requirement registry (DEBT-D-FAM P0, Refs #1541)', 'cursor/debt-d-fam-completion-registry-e413', 'main');
const P2683 = pr(2683, 'Shared care-family completion requirement registry (DEBT-D-FAM P0)', 'cursor/issue-1541-tech-debt-debt-d-fam-family-completion-r-7a9a', 'main');
const P2680 = pr(2680, 'feat(calendar): planned absence overlay on care-calendar (D-CAL-010)', 'cursor/calendar-absence-overlay-3601', 'main');
const P2685 = pr(2685, 'feat(care-calendar): planned absence overlay (D-CAL-010)', 'cursor/issue-2418-tech-debt-debt-d-cal-v2-calendar-planned-7a9a', 'main');
const P2688 = pr(2688, 'Wire planned vet completion health-issue prompt (D-CIE-046)', 'cursor/planned-vet-completion-prompt-5605', 'main');
const P2689 = pr(2689, 'Wire planned vet health-issue prompt on CareCompletionFlow (Refs #2419)', 'cursor/issue-2419-wire-planned-vet-health-issue-prompt-on--7a9a', 'main', 'D-CIE-046 planned vet prompt.\n\nRefs #2419');
const P2775 = pr(2775, 'Refactor issue pipeline helpers, label-only CLI, split handler (S13, #2752)', 'cursor/issue-2752-2717-s13-claude-a', 'main');
const P2795 = pr(2795, 'Refactor issue pipeline helpers, label-only CLI, split handler (S13, #2752)', 'cursor/issue-2752-2717-s13-3f89', 'main');
const P2794 = pr(2794, 'fix(pipeline): keep delivery assignee on ready.launched (#2696)', 'cursor/issue-2696-pipeline-v2-the-issue-assignee-does-not--7a9a', 'main', 'Refs #2696');
const P2800 = pr(2800, 'fix(pipeline): keep delivery assignee on ready.launched set-stage', 'cursor/fix-2764-ready-launched-assignee-1ac3', 'main', 'Refs #2764');
const P2841 = pr(2841, 'P8: landing display font and contextual missing-pet state (§24)', 'cursor/issue-2835-ui-ux-audit-phase-3-secondary-surfaces-a-7a9a', 'cursor/ui-ux-phase-3-integration-7a9a');
const P2852 = pr(2852, 'P8: landing display font and contextual missing-pet state (§24)', 'cursor/issue-2835-ui-ux-audit-phase-3-secondary-surfaces-a-7a9a', 'main');

function callerFrom(p, tasks = [], issues = []) {
  return { head: p.head.ref, base: p.base.ref, title: p.title, tasks, issues };
}

/** Runs the real CLI decision with the caller's title, task ids and refs passed as flags, as the CLI receives them. */
function check(caller, pulls) {
  const argv = [];
  if (caller.title) argv.push('--title', caller.title);
  for (const task of caller.tasks || []) argv.push('--task', task);
  for (const issue of caller.issues || []) argv.push('--refs', String(issue));
  return runCheck({ argv, pulls, repoFull: REPO, head: caller.head, base: caller.base });
}

function withArgs(argv, pulls, head, base = 'main') {
  return runCheck({ argv, pulls, repoFull: REPO, head, base });
}

test('title normalisation drops a conventional prefix and a trailing PR number', () => {
  assert.deepEqual(normaliseTitle('fix(pipeline): keep delivery assignee on ready.launched (#2696)'), [
    'keep', 'delivery', 'assignee', 'on', 'ready', 'launched',
  ]);
});

test('task-id match is whole-token: S1 does not match S13, D-CAL-010 does not match D-CAL-0100', () => {
  assert.equal(taskIdPattern('S1').test('S13 pipeline refactor'), false);
  assert.equal(taskIdPattern('S13').test('(S13, #2752)'), true);
  assert.equal(taskIdPattern('D-CAL-010').test('D-CAL-0100'), false);
  assert.equal(taskIdPattern('DEBT-D-FAM P0').test('(DEBT-D-FAM P0, Refs #1541)'), true);
});

test('Refs parsing reads each Refs line only', () => {
  assert.deepEqual([...refsIssueNumbers('Refs #2419\nno #9999 here')], [2419]);
  assert.deepEqual([...refsIssueNumbers('Refs #1, #2 and AgathaTrack/AgathaTrack#3')], [1, 2, 3]);
});

test('historical pair 1 (#2678 / #2683, DEBT-D-FAM P0): blocked by the shared task id', () => {
  const result = check(callerFrom(P2683, ['DEBT-D-FAM P0']), [P2678]);
  assert.equal(result.code, 2);
  assert.match(result.lines.join('\n'), /BLOCK: PR #2678.*shares task id DEBT-D-FAM P0/);
});

test('historical pair 2 (#2680 / #2685, D-CAL-010): blocked by the shared task id', () => {
  const result = check(callerFrom(P2685, ['D-CAL-010']), [P2680]);
  assert.equal(result.code, 2);
});

test('historical pair 3 (#2688 / #2689, D-CIE-046): blocked by the task id in the other PR body', () => {
  const result = check(callerFrom(P2688, ['D-CIE-046']), [P2689]);
  assert.equal(result.code, 2);
  assert.match(result.lines.join('\n'), /BLOCK: PR #2689/);
});

test('historical pair 4 (#2775 / #2795, S13, one Claude agent and one Cursor agent): blocked', () => {
  const result = check(callerFrom(P2795, ['S13']), [P2775]);
  assert.equal(result.code, 2);
  assert.match(result.lines.join('\n'), /shares task id S13/);
});

test('historical pair 5 (#2794 / #2800, keep delivery assignee on ready.launched): blocked by title similarity', () => {
  assert.ok(titleSimilarity(P2800.title, P2794.title) >= 0.6, 'similarity meets the 0.6 threshold');
  const result = check(callerFrom(P2800), [P2794]);
  assert.equal(result.code, 2);
  assert.match(result.lines.join('\n'), /title similarity 0\.75/);
});

test('historical pair 6 (#2841 / #2852, same branch, different base): blocked; the same-branch-and-base skip does not apply', () => {
  const fromMain = check(callerFrom(P2852), [P2841]);
  assert.equal(fromMain.code, 2, 'caller on main, other PR on the integration base');
  const fromIntegration = check(callerFrom(P2841), [P2852]);
  assert.equal(fromIntegration.code, 2, 'caller on the integration base, other PR on main');
});

test('the caller\'s own PR (same head and base) is not a duplicate of itself', () => {
  const result = check(callerFrom(P2852, ['P8']), [P2852]);
  assert.equal(result.code, 0);
});

test('a fork PR with the same branch name and base is not the caller\'s own PR (head repository decides)', () => {
  const fork = {
    number: 3010,
    title: P2852.title,
    body: '',
    head: { ref: P2852.head.ref, repo: { full_name: 'someone-else/AgathaTrack' } },
    base: { ref: 'main' },
  };
  const sameRepo = { ...fork, number: 3011, head: { ref: P2852.head.ref, repo: { full_name: REPO } } };
  const caller = { head: P2852.head.ref, base: 'main', headRepo: REPO, title: P2852.title, tasks: ['P8'], issues: [] };
  assert.equal(classifyPull(fork, caller).verdict, 'block', 'a fork duplicate blocks');
  assert.equal(classifyPull(sameRepo, caller).verdict, 'ignore', 'the same repository is still the own PR');
});

test('a second light-plan phase PR on one integration branch with the same Refs does not block', () => {
  const integration = 'cursor/light-plan-x-integration-7a9a';
  const phaseOne = pr(2900, 'light-plan P1: add the guard (S13)', 'cursor/x-p1', integration, 'Refs #2900');
  const phaseTwo = pr(2901, 'light-plan P2: wire the guard (S13)', 'cursor/x-p2', integration, 'Refs #2900');
  const result = check({ head: 'cursor/x-p2', base: integration, title: phaseTwo.title, tasks: ['S13'], issues: [2900] }, [phaseOne]);
  assert.equal(result.code, 0);
  assert.equal(result.lines.some((line) => /WARN|BLOCK/.test(line)), false, 'not even a warning');
});

test('a different branch with the same task id blocks, even when it targets main', () => {
  const other = pr(3001, 'S13 pipeline helper split', 'cursor/other-branch', 'main');
  const result = check({ head: 'cursor/mine', base: 'main', title: 'Refactor pipeline (S13)', tasks: ['S13'], issues: [] }, [other]);
  assert.equal(result.code, 2);
});

test('Refs alone only warns (exit 0) on main: an unrelated PR that also Refs the same issue', () => {
  const other = pr(3002, 'docs: clarify the guard', 'cursor/docs-guard', 'main', 'Refs #2907');
  const result = check({ head: 'cursor/mine', base: 'main', title: 'Add duplicate guard script', tasks: [], issues: [2907] }, [other]);
  assert.equal(result.code, 0);
  assert.match(result.lines.join('\n'), /WARN: PR #3002.*Refs #2907/);
});

test('unrelated titles and no shared task id: no duplicate', () => {
  const other = pr(3003, 'Vet visit reminder copy', 'cursor/vet-copy', 'main');
  const result = check({ head: 'cursor/mine', base: 'main', title: 'Pet passport export', tasks: [], issues: [] }, [other]);
  assert.equal(result.code, 0);
  assert.match(result.lines.join('\n'), /No duplicate open PR/);
});

test('--allow-duplicate needs --reason, and prints it for the PR body', () => {
  const pulls = [P2678];
  assert.throws(
    () => withArgs(['--title', P2683.title, '--task', 'DEBT-D-FAM P0', '--allow-duplicate'], pulls, P2683.head.ref),
    /requires --reason/,
  );
  const allowed = withArgs(
    ['--title', P2683.title, '--task', 'DEBT-D-FAM P0', '--allow-duplicate', '--reason', 'split scope, owner approved'],
    pulls,
    P2683.head.ref,
  );
  assert.equal(allowed.code, 0);
  assert.match(allowed.lines.join('\n'), /ALLOWED duplicate \(put this in the PR body\): split scope, owner approved/);
});

test('CLI input: with no --title, --task or --refs, the check refuses to run', () => {
  assert.throws(() => withArgs([], [], 'cursor/mine'), /Usage/);
});

test('classifyPull: the integration-base exclusion needs the same non-main base on both PRs', () => {
  const integrationPhase = pr(4001, 'S13 phase one', 'cursor/a', 'cursor/int-1');
  const sameIntegration = { head: 'cursor/b', base: 'cursor/int-1', title: 'S13 phase two', tasks: ['S13'], issues: [] };
  assert.equal(classifyPull(integrationPhase, sameIntegration).verdict, 'ignore');
  // A main-based caller is not inside the integration programme, so the same S13 task id blocks.
  const mainCaller = { head: 'cursor/b', base: 'main', title: 'S13 phase two', tasks: ['S13'], issues: [] };
  assert.equal(classifyPull(integrationPhase, mainCaller).verdict, 'block');
});

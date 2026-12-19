'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildAgentPayload, buildAgentPrompt } = require('../.github/scripts/agent-payload-lib');
const { buildPrContext, excerptLog, issueSection, pickFailedJob } = require('./pipeline_pr_context');

const repo = 'AgathaTrack/AgathaTrack';
const repoUrl = 'https://github.com/' + repo;
const pr = {
  url: repoUrl + '/pull/1',
  headRefOid: 'd'.repeat(40),
  baseRefName: 'main',
  state: 'OPEN',
  changedFiles: 50,
  files: Array.from({ length: 31 }, (_, i) => ({ path: 'file-' + i, patch: 'unwanted patch' })),
  statusCheckRollup: [
    { name: 'CI unit tests', conclusion: 'FAILURE', detailsUrl: repoUrl + '/actions/runs/10/job/20' },
    { name: 'CI lint', conclusion: 'SUCCESS', detailsUrl: repoUrl + '/actions/runs/10/job/21' },
  ],
};

test('PR snapshot contains bounded paths, unresolved links and failed checks without bodies or patches', () => {
  const review = {
    readyForTriage: true,
    threads: Array.from({ length: 12 }, (_, line) => ({
      path: 'file-0', line, body: 'unwanted discussion', url: pr.url + '#discussion-' + line,
    })),
  };
  const report = buildPrContext(pr, review);
  assert.equal(report.pr.head, pr.headRefOid);
  assert.equal(report.changes.total, 50);
  assert.equal(report.changes.paths.length, 20);
  assert.equal(report.changes.capped, true);
  assert.equal(report.review.unresolved, 12);
  assert.equal(report.review.threads.length, 8);
  assert.equal(report.checks.failed, 1);
  assert.match(report.checks.failures[0].url, /\/job\/20$/);
  assert.doesNotMatch(JSON.stringify(report), /unwanted/);
});

test('delta snapshot uses changed and renamed paths from a known previous head', () => {
  const since = 'a'.repeat(40);
  const files = [{ path: 'new-path', previousPath: 'old-path' }];
  const context = buildPrContext(pr, { threads: [] }, { since, history: 'ahead', files });
  assert.equal(context.changes.since, since);
  assert.equal(context.changes.history, 'ahead');
  assert.deepEqual(context.changes.paths, files);
  assert.equal(context.changes.capped, false);
});

test('only a failed Actions job linked to the current PR head is selectable', () => {
  assert.equal(pickFailedJob(pr, repo, '20')?.name, 'CI unit tests');
  assert.equal(pickFailedJob(pr, repo, '21'), null);
  assert.equal(pickFailedJob(pr, 'other/repository', '20'), null);
  assert.equal(pickFailedJob(pr, repo, '2'), null);
});

test('failed log excerpt reserves room for diagnostic matches and final lines', () => {
  const log = ['prelude', '\x1b[31mAssertion failed: expected 1\x1b[0m',
    ...Array.from({ length: 40 }, () => 'noise'), 'x'.repeat(2000), 'final line'].join('\n');
  const result = excerptLog(log);
  assert(result.lines.some((line) => line === 'Assertion failed: expected 1'));
  assert.equal(result.lines.at(-1), 'final line');
  assert(result.lines.every((line) => line.length <= 220));
  assert(result.omitted > 0);
});

test('compact launch clips long fields and exact original text remains available in pages', () => {
  const scope = 'Scope line for implementation. '.repeat(141).trimEnd() + ' FINAL REQUIREMENT';
  const compactPayload = buildAgentPayload({
    number: 7, url: repoUrl + '/issues/7', title: 'Delivery scope', labels: [],
    body: '### Scope\n' + scope + '\n\n### Acceptance criteria\nUse the existing verification.',
  }, repoUrl);
  const compact = buildAgentPrompt(compactPayload, { compact: true });
  assert.match(compact, /pipeline_pr_context\.js issue-section --issue 7 --section scope/);
  assert.match(compact, /Use the existing verification/);
  assert.doesNotMatch(compact, /FINAL REQUIREMENT/);
  assert.match(buildAgentPrompt(compactPayload), /FINAL REQUIREMENT/);
  const page = issueSection(compactPayload, 'scope', 0);
  assert(page.nextOffset > 0);
  const tail = issueSection(compactPayload, 'scope', page.nextOffset);
  assert.equal(page.text + tail.text, scope);
  assert.equal(tail.nextOffset, null);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertDoneHandoffAllowed,
  findOpenLinkedPrForHead,
} = require('./pipeline_done_handoff_guard');

test('findOpenLinkedPrForHead matches head and Refs line', () => {
  const pr = findOpenLinkedPrForHead({
    openPrs: [
      { number: 1, headRefName: 'other', title: 'Refs #9', body: '' },
      { number: 2, headRefName: 'feature', title: 'Fix', body: 'Refs #9\n' },
    ],
    issueNumber: 9,
    headBranch: 'feature',
  });
  assert.equal(pr?.number, 2);
});

test('assertDoneHandoffAllowed skips doorbell stages', () => {
  const out = assertDoneHandoffAllowed({
    issueNumber: 1,
    stage: 'To do',
    deps: {
      countCommitsAhead: () => 3,
      currentBranch: () => 'feature',
      listOpenPrs: () => [],
      findOpenLinkedPrForHead: () => null,
    },
  });
  assert.equal(out.skipped, true);
});

test('assertDoneHandoffAllowed allows handoff with no unique commits', () => {
  const out = assertDoneHandoffAllowed({
    issueNumber: 1,
    stage: 'In progress',
    deps: {
      countCommitsAhead: () => 0,
      currentBranch: () => 'main',
      listOpenPrs: () => [],
      findOpenLinkedPrForHead: () => null,
    },
  });
  assert.equal(out.allowed, true);
  assert.equal(out.reason, 'no-unique-commits');
});

test('assertDoneHandoffAllowed allows handoff when open linked PR matches head', () => {
  const out = assertDoneHandoffAllowed({
    issueNumber: 3136,
    stage: 'In progress',
    deps: {
      countCommitsAhead: () => 2,
      currentBranch: () => 'cursor/issue-3136',
      listOpenPrs: () => [{ number: 99, headRefName: 'cursor/issue-3136', title: 'Refs #3136' }],
      findOpenLinkedPrForHead: findOpenLinkedPrForHead,
    },
  });
  assert.equal(out.allowed, true);
  assert.equal(out.pr, 99);
});

test('assertDoneHandoffAllowed refuses when branch is ahead without a linked open PR', () => {
  assert.throws(
    () =>
      assertDoneHandoffAllowed({
        issueNumber: 3136,
        stage: 'babysit',
        deps: {
          countCommitsAhead: () => 1,
          currentBranch: () => 'orphan-branch',
          listOpenPrs: () => [],
          findOpenLinkedPrForHead: findOpenLinkedPrForHead,
        },
      }),
  );
});
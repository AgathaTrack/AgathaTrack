'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { handleMergedPr } = require('./issue-agent-handlers');

function mergeArgs(body, io) {
  return {
    owner: 'AgathaTrack',
    repo: 'AgathaTrack',
    prNumber: 2916,
    prBody: body,
    mergeSha: 'a'.repeat(40),
    token: 't',
    io,
  };
}

test('deferred [DEBT] without Delivery plan skips legacy merge tracking', async (t) => {
  const mod = require('../../scripts/lib/uat_queue_apply');
  const original = mod.syncEnqueueAfterMerge;
  const saved = [];
  t.after(() => {
    mod.syncEnqueueAfterMerge = original;
  });
  mod.syncEnqueueAfterMerge = async (input) => {
    saved.push(input);
    return { issueNumber: 313 };
  };

  const calls = [];
  const debtNumber = 3083;
  const deliveryNumber = 2800;
  const io = {
    resolveReference: async ({ number }) => ({ kind: 'issue', number }),
    fetchIssue: async (_o, _r, number) => {
      calls.push(`fetch:${number}`);
      if (number === debtNumber) {
        return {
          number: debtNumber,
          title: '[DEBT] Remove rollout flag',
          body: '### Summary\n\nDeferred.\n',
          labels: { nodes: [] },
        };
      }
      return { number, title: `Ticket ${number}`, body: 'DoD ✓', labels: { nodes: [] } };
    },
    setLabels: async (_o, _r, number) => calls.push(`labels:${number}`),
    reopenIssue: async (_o, _r, number) => calls.push(`reopen:${number}`),
    upsertMarkerComment: async ({ issueNumber }) => calls.push(`comment:${issueNumber}`),
    mayEnterInMain: async () => true,
    umbrellaClear: async () => true,
    // The squash commit on main names the delivery issue in its title (#3088 binding).
    fetchCommitMessage: async () => `Roll out (#${deliveryNumber})\n\nRefs #${deliveryNumber}\nRefs #${debtNumber}`,
  };

  const result = await handleMergedPr(mergeArgs(`Refs #${deliveryNumber}\nRefs #${debtNumber}`, io));
  assert.equal(result.outcome, 'issue_processed');
  assert.deepEqual(
    calls.filter((c) => !c.startsWith('fetch:')),
    [`labels:${deliveryNumber}`, `reopen:${deliveryNumber}`, `comment:${deliveryNumber}`],
  );
  // The title binding makes the debt issue contextual before eligibility runs; still no write (#3088).
  assert.equal(result.references.find((ref) => ref.number === debtNumber)?.outcome, 'reference_contextual');
  assert.equal(saved[0].enqueuedBy, `issue-${deliveryNumber}`);
});
'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildRunTask } = require('./issue_pipeline_v2_run_task');
const { buildShipStatus, shipIssueStatus } = require('./issue_pipeline_v2_ship_status');

const ENGINE = 'pawpet-engine';
const AUTHOR = 'pawpet-bot';
const facts = {
  stage: 'In progress', state: 'open', body: '## Delivery plan\nMethod: PR', labels: ['ship-issue', 'busy', 'soak'],
};
const auth = {
  authoritativeMode: 'on', authoritativeModeReadable: true, scopeLabel: 'soak', scopeReadable: true,
};

function comment(id, body, login = ENGINE) {
  return { id, body, user: { login }, created_at: `2026-12-15T20:00:${String(id).padStart(2, '0')}Z` };
}

const lease = comment(1, '<!-- v2:ship lease=ship-1 at=2026-12-15T20:00:01Z next=wait -->', AUTHOR);
const delivery = comment(3, '<!-- v2:launch v=2 run=run-1 agent=cursor-a purpose=delivery -->');
const acknowledgement = comment(4, '<!-- v2:launch-acked run=run-1 -->');
// Every scenario starts from a fully confirmed handoff so each override isolates one route condition.
const inputs = { facts, auth, engineLogins: [ENGINE], comments: [lease, delivery, acknowledgement], leaseId: 'ship-1' };

test('returns a compact handoff for a current recorded PR or light-plan delivery', () => {
  for (const method of ['PR', 'light-plan']) {
    const status = buildShipStatus({
      ...inputs,
      facts: { ...facts, body: `## Delivery plan\nMethod: ${method}` },
      comments: [lease, comment(2, 'lengthy thread text', 'maintainer'), delivery, acknowledgement],
    });
    assert.equal(status.action, 'engine-handoff');
    assert.equal(status.method, method);
    assert.deepEqual(status.delivery, { runId: 'run-1', agent: 'cursor-a', commentId: 3 });
    assert.doesNotMatch(JSON.stringify(status), /lengthy thread text|v2:launch/);
  }
});

test('keeps the normal route when each handoff condition is missing', () => {
  const scenarios = [
    { facts: { ...facts, stage: 'Ready' } },
    { facts: { ...facts, blocked: 'question' } },
    { facts: { ...facts, state: 'closed' } },
    { facts: { ...facts, body: '## Delivery plan\nMethod: execute-plan' } },
    { facts: { ...facts, labels: ['busy', 'soak'] } },
    { facts: { ...facts, labels: ['ship-issue', 'soak'] } },
    { facts: { ...facts, labels: ['ship-issue', 'busy'] } },
    { auth: { ...auth, authoritativeMode: 'off' } },
    { auth: { ...auth, authoritativeMode: 'dry-run' } },
    { comments: [lease] },
    { comments: [lease, { ...delivery, user: { login: AUTHOR } }, acknowledgement] },
    { comments: [lease, comment(2, '<!-- v2:launch-pending agent=cursor-a purpose=delivery -->'), acknowledgement] },
    { comments: [lease, delivery, acknowledgement, comment(5, '<!-- v2:launch-failed agent=cursor-a -->')] },
    { comments: [lease, delivery, acknowledgement, comment(5, '<!-- v2:delivered pr=123 -->')] },
    { comments: [lease, delivery, acknowledgement, comment(5, '<!-- v2:launch run=other agent=cursor-a purpose=babysit -->')] },
    { comments: [lease, delivery, comment(5, '<!-- v2:launch-acked run=other -->')] },
    { comments: [lease, delivery, acknowledgement, comment(5, '<!-- v2:resume agent=cursor-a ok=1 run=other -->')] },
  ];
  for (const scenario of scenarios) {
    assert.equal(buildShipStatus({ ...inputs, ...scenario }).action, 'route', JSON.stringify(scenario));
  }
});

test('analysis stages cannot hand off even when delivery evidence is present', () => {
  for (const stage of ['', 'To do', 'in analysis']) {
    const status = buildShipStatus({ ...inputs, facts: { ...facts, stage } });
    assert.equal(status.action, 'analyse');
    assert.equal(status.delivery, undefined);
  }
});

test('unreadable configuration and unrecognized stages park instead of routing delivery', () => {
  for (const scenario of [
    { auth: { ...auth, scopeReadable: false } },
    { facts: { ...facts, stage: 'Unknown' } },
  ]) {
    assert.equal(buildShipStatus({ ...inputs, ...scenario }).action, 'park');
  }
});

test('stale queued wakes stop before a new claim even with an active delivery', () => {
  const released = { ...lease, body: lease.body.replace('next=wait', 'next=released') };
  const newer = comment(6, '<!-- v2:ship lease=ship-2 at=2026-12-15T20:00:06Z next=wait -->', AUTHOR);
  for (const [comments, reason] of [
    [[released, delivery, acknowledgement], 'released'],
    [[delivery, acknowledgement], 'unknown-lease'],
    [[lease, delivery, acknowledgement, newer], 'superseded'],
  ]) {
    const status = buildShipStatus({ ...inputs, comments });
    assert.equal(status.action, 'stop-wake');
    assert.equal(status.reason, reason);
  }
});

test('refuses retire when a newer lease superseded the wake before write', async () => {
  const newer = comment(6, '<!-- v2:ship lease=ship-2 at=2026-12-15T20:00:06Z next=wait -->', AUTHOR);
  let calls = 0;
  const client = {
    listIssueComments: async () => {
      calls += 1;
      return calls === 1 ? [lease, delivery] : [lease, delivery, newer];
    },
    getIssueComment: async () => lease,
    getAuthenticatedUser: async () => ({ login: AUTHOR }),
    updateComment: async () => {},
  };
  const result = await shipIssueStatus({
    issueNumber: 3096, leaseId: 'ship-1', retire: true, client,
    config: { engine: { logins: [ENGINE] } }, readFacts: async () => facts, readConfig: async () => auth,
  });
  assert.equal(result.action, 'stop-wake');
  assert.equal(result.reason, 'superseded');
});

test('retires only the coordinator lease on handoff and ignores a queued replay', async () => {
  const writes = [];
  let current = lease;
  const client = {
    listIssueComments: async () => [current, delivery, acknowledgement],
    getIssueComment: async () => current,
    getAuthenticatedUser: async () => ({ login: AUTHOR }),
    updateComment: async (id, body) => {
      writes.push({ id, body });
      current = { ...current, body };
    },
  };
  const args = {
    issueNumber: 3096, leaseId: 'ship-1', retire: true, client,
    config: { engine: { logins: [ENGINE] } }, readFacts: async () => facts, readConfig: async () => auth,
  };
  assert.equal((await shipIssueStatus({ ...args, retire: false })).action, 'engine-handoff');
  assert.equal(writes.length, 0);
  assert.equal((await shipIssueStatus(args)).leaseRetired, true);
  assert.equal((await shipIssueStatus(args)).reason, 'released');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].id, lease.id);
  assert.match(writes[0].body, /next=released/);
  assert.match(writes[0].body, /Engine delivery run-1 owns #3096/);
});

test('does not retire a lease superseded between the status snapshot and the write', async () => {
  const writes = [];
  const newer = comment(7, '<!-- v2:ship lease=ship-2 at=2026-12-15T20:00:07Z next=wait -->', AUTHOR);
  let reads = 0;
  const client = {
    listIssueComments: async () => (++reads === 1 ? [lease, delivery, acknowledgement] : [lease, delivery, acknowledgement, newer]),
    getIssueComment: async () => lease,
    getAuthenticatedUser: async () => ({ login: AUTHOR }),
    updateComment: async (id, body) => writes.push({ id, body }),
  };
  const status = await shipIssueStatus({
    issueNumber: 3096, leaseId: 'ship-1', retire: true, client,
    config: { engine: { logins: [ENGINE] } }, readFacts: async () => facts, readConfig: async () => auth,
  });
  assert.equal(status.action, 'stop-wake');
  assert.equal(status.reason, 'superseded');
  assert.equal(writes.length, 0);
});

test('delivery and resume prompts point to targeted context and keep the normal gate instructions', () => {
  for (const purpose of ['delivery', 'resume']) {
    const task = buildRunTask({ purpose, method: 'PR', number: 3096 });
    assert.match(task, /issue_pipeline_v2_ship_status\.js --issue 3096/);
    assert.match(task, /existing workflow gates/);
    assert.match(task, /babysit-plus/);
  }
});

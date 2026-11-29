'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { expectedHolder, projectFacts } = require('./issue_pipeline_v2_holder');
const { loadConfig } = require('./issue_pipeline_v2_config');

const config = loadConfig();
const MIN = 60 * 1000;
const NOW = Date.parse('2026-11-29T12:00:00Z');
const timeoutMs = config.limits.reviewTimeoutMin * MIN;
const startableAgent = config.agents.find((entry) => config.launchRunners.includes(entry.runner));
const actsAs = startableAgent.actsAs || startableAgent.login || startableAgent.id;
const agentId = startableAgent.id || startableAgent.login;

test('a paused or sensitive hold gives the owner login, whatever else is in flight', () => {
  const launch = { busy: true, deliveryAgentId: agentId };
  assert.equal(expectedHolder({ now: NOW, blocked: 'paused', launch }, config), config.limits.ownerAssignee || 'KanopeeKa');
  assert.equal(expectedHolder({ now: NOW, blocked: 'Sensitive' }, config), config.limits.ownerAssignee || 'KanopeeKa');
});

test('a released or other hold does not name the owner', () => {
  assert.equal(expectedHolder({ now: NOW, blocked: 'stalled' }, config), null);
  assert.equal(expectedHolder({ now: NOW, blocked: '' }, config), null);
});

test('a delivery run in flight names the agent that started it', () => {
  const facts = { now: NOW, stage: 'In progress', launch: { busy: true, deliveryAgentId: agentId } };
  assert.equal(expectedHolder(facts, config), actsAs);
});

test('busy with no known agent is unknown, not nobody', () => {
  assert.equal(expectedHolder({ now: NOW, stage: 'In progress', launch: { busy: true } }, config), undefined);
});

test('a spec doorbell awaiting its verdict inside the timeout names its agent', () => {
  const facts = { now: NOW, stage: 'To do', spec: { assignedTo: agentId, requestedAt: NOW - MIN, timedOut: [] } };
  assert.equal(expectedHolder(facts, config), actsAs);
});

test('a spec doorbell past its timeout, or already passed, names nobody', () => {
  const late = { now: NOW, stage: 'To do', spec: { assignedTo: agentId, requestedAt: NOW - timeoutMs - MIN, timedOut: [] } };
  assert.equal(expectedHolder(late, config), null);
  const passed = { now: NOW, stage: 'To do', spec: { assignedTo: agentId, requestedAt: NOW - MIN, passedBy: actsAs } };
  assert.equal(expectedHolder(passed, config), null);
});

test('a review doorbell stops naming its agent once that agent has voted on the requested hash', () => {
  const awaiting = {
    now: NOW,
    stage: 'In analysis',
    review: { assignedTo: agentId, requestedAt: NOW - MIN, requestedHash: 'h1', timedOut: [], votes: [] },
  };
  assert.equal(expectedHolder(awaiting, config), actsAs);
  const voted = {
    ...awaiting,
    review: { ...awaiting.review, votes: [{ login: actsAs, vote: 'approve', hash: 'h1' }] },
  };
  assert.equal(expectedHolder(voted, config), null);
});

test('an intent review awaiting its verdict names its agent only while requested', () => {
  const facts = { now: NOW, stage: 'In Main', intentReview: { requested: true, agent: agentId, requestedAt: NOW - MIN } };
  assert.equal(expectedHolder(facts, config), actsAs);
  assert.equal(expectedHolder({ ...facts, intentReview: { requested: false } }, config), null);
});

test('an intent review whose agent has posted its done verdict holds nobody', () => {
  const facts = { now: NOW, stage: 'In Main', intentReview: { requested: true, agent: agentId, requestedAt: NOW - MIN, doneAt: NOW - MIN / 2 } };
  assert.equal(expectedHolder(facts, config), null);
});

test('a new intent request starts unanswered, even after an earlier done verdict', () => {
  const before = { stage: 'In Main', intentReview: { requested: true, agent: agentId, requestedAt: NOW - 9 * MIN, doneAt: NOW - 8 * MIN } };
  const after = projectFacts(before, { type: 'request-intent-review', agent: agentId, stage: 'In Main' }, [`doorbell:${agentId}`], NOW);
  assert.equal(expectedHolder(after, config), actsAs);
});

test('a doorbell rung to an agent the engine cannot start names nobody', () => {
  const unstartable = config.agents.find((entry) => !config.launchRunners.includes(entry.runner));
  if (!unstartable) return;
  const id = unstartable.id || unstartable.login;
  const facts = { now: NOW, stage: 'To do', spec: { assignedTo: id, requestedAt: NOW - MIN, timedOut: [] } };
  assert.equal(expectedHolder(facts, config), null);
});

test('a queued doorbell (no run started) names nobody', () => {
  const facts = {
    now: NOW,
    stage: 'To do',
    labels: ['queued'],
    spec: { assignedTo: agentId, requestedAt: NOW - MIN, timedOut: [] },
  };
  assert.equal(expectedHolder(facts, config), null);
});

test('a pending AAT names the agent that started it; a verdict or a failed start settles it', () => {
  const launch = { sha: 'abc', createdAt: NOW - MIN, failed: false, agentId };
  const pending = { now: NOW, stage: 'In Main', aat: { launches: [launch], verdicts: [], resets: [], relaunches: [] } };
  assert.equal(expectedHolder(pending, config), actsAs);

  const passed = {
    ...pending,
    aat: { ...pending.aat, verdicts: [{ sha: 'abc', createdAt: NOW, verdict: 'pass' }] },
  };
  assert.equal(expectedHolder(passed, config), null);

  const failed = { ...pending, aat: { ...pending.aat, launches: [{ ...launch, failed: true }] } };
  assert.equal(expectedHolder(failed, config), null);

  const reset = { ...pending, aat: { ...pending.aat, resets: [{ sha: 'abc', createdAt: NOW }] } };
  assert.equal(expectedHolder(reset, config), null);
});

test('a pending AAT relaunch counts as the newest run', () => {
  const launches = [{ sha: 'abc', createdAt: NOW - 2 * MIN, failed: false, agentId }];
  const relaunches = [{ sha: 'abc', createdAt: NOW - MIN, failed: false, agentId }];
  assert.equal(expectedHolder({ now: NOW, aat: { launches, relaunches, verdicts: [], resets: [] } }, config), actsAs);
});

test('nothing in flight names nobody', () => {
  assert.equal(expectedHolder({ now: NOW, stage: 'Done' }, config), null);
  assert.equal(expectedHolder({}, config), null);
});

test('projectFacts: a launch that started holds the issue; a finished run does not', () => {
  const facts = { now: NOW, stage: 'In progress', launch: { busy: false } };
  const started = projectFacts(facts, { type: 'launch', agent: agentId }, [`launch:${agentId}`], NOW);
  assert.equal(expectedHolder(started, config), actsAs);
  const finished = projectFacts(started, { type: 'set-stage', to: 'In Main' }, ['labels:busy-removed'], NOW);
  assert.equal(expectedHolder(finished, config), null);
});

test('projectFacts: a doorbell that rang holds its stage; one that did not holds nothing', () => {
  const facts = { now: NOW, stage: 'To do', labels: ['queued'], spec: { timedOut: [] } };
  const rang = projectFacts(
    facts,
    { type: 'ring-doorbell', agent: agentId, stage: 'To do' },
    [`doorbell:${agentId}`, 'labels:queued-removed'],
    NOW,
  );
  assert.equal(expectedHolder(rang, config), actsAs);
  const queued = projectFacts(facts, { type: 'ring-doorbell', agent: agentId, stage: 'To do' }, [`runner-queued:${agentId}`], NOW);
  assert.equal(expectedHolder(queued, config), null);
});

test('projectFacts: a hold sets or releases the owner login', () => {
  const owner = config.limits.ownerAssignee || 'KanopeeKa';
  const paused = projectFacts({ now: NOW, blocked: '' }, { type: 'set-blocked', reason: 'paused' }, ['labels:busy-removed'], NOW);
  assert.equal(expectedHolder(paused, config), owner);
  const released = projectFacts(paused, { type: 'release-hold' }, [], NOW);
  assert.equal(expectedHolder(released, config), null);
});

test('a doorbell whose ring the engine could not start holds nothing, even inside the timeout', () => {
  const facts = {
    now: NOW,
    stage: 'To do',
    spec: { assignedTo: agentId, requestedAt: NOW - MIN, timedOut: [], ringFailed: true },
  };
  assert.equal(expectedHolder(facts, config), null);
});

test('projectFacts: a reset after a pending launch settles it for the final sync', () => {
  const launch = { sha: 'abc', createdAt: NOW - MIN, failed: false, agentId };
  const pending = { now: NOW, stage: 'In Main', aat: { launches: [launch], verdicts: [], resets: [], relaunches: [] } };
  assert.equal(expectedHolder(pending, config), actsAs);
  const reset = projectFacts(pending, { type: 'aat-reset', mergeSha: 'abc' }, ['comment:aat-reset'], NOW);
  assert.equal(expectedHolder(reset, config), null);
});

test('projectFacts: a finished delivery run that reaches Done releases the holder', () => {
  const facts = { now: NOW, stage: 'In progress', launch: { busy: true, deliveryAgentId: agentId } };
  const done = projectFacts(facts, { type: 'set-stage', to: 'Done' }, ['labels:busy-removed'], NOW);
  assert.equal(expectedHolder(done, config), null);
});

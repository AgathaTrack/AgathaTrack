'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateClaim, callerAgentIds, latestLaunchAgent, describeHold } = require('./issue_claim_lib');

const ENGINE = ['pawpet-engine'];
const launch = (agent) => ({
  user: { login: 'pawpet-engine' },
  body: `<!-- v2:launch run=r1 agent=${agent} -->`,
});

test('an issue without busy is free', () => {
  const claim = evaluateClaim({ labels: [], assignees: ['someone'], callerLogin: 'pawpet-claude' });
  assert.equal(claim.held, false);
  assert.equal(claim.reason, 'free');
});

test('busy with no caller link is held by another run', () => {
  const claim = evaluateClaim({
    labels: ['busy'],
    assignees: ['pawpet-bot'],
    comments: [launch('cursor-a')],
    callerLogin: 'pawpet-claude',
    callerIds: ['claude-a'],
    engineLogins: ENGINE,
  });
  assert.equal(claim.held, true);
  assert.equal(claim.holder, 'cursor-a');
  assert.match(describeHold(2907, claim), /held by agent cursor-a/);
});

test('caller already assigned to a busy issue may continue', () => {
  const claim = evaluateClaim({ labels: ['busy'], assignees: ['pawpet-claude'], callerLogin: 'pawpet-claude' });
  assert.equal(claim.held, false);
  assert.equal(claim.reason, 'caller-assigned');
});

test('caller is the agent the engine launched for the busy run', () => {
  const claim = evaluateClaim({
    labels: ['busy'],
    assignees: [],
    comments: [launch('claude-a')],
    callerLogin: 'pawpet-claude',
    callerIds: ['claude-a'],
    engineLogins: ENGINE,
  });
  assert.equal(claim.held, false);
  assert.equal(claim.reason, 'caller-launched');
});

test('a launch comment from a non-engine login does not name the holder', () => {
  const spoof = { user: { login: 'someone-else' }, body: '<!-- v2:launch run=x agent=claude-a -->' };
  assert.equal(latestLaunchAgent([spoof], ENGINE), null);
  assert.equal(latestLaunchAgent([spoof], []), 'claude-a');
});

test('failed and acked launches are not holders', () => {
  const failed = { user: { login: 'pawpet-engine' }, body: '<!-- v2:launch-failed agent=claude-a -->' };
  const acked = { user: { login: 'pawpet-engine' }, body: '<!-- v2:launch-acked run=r1 -->' };
  assert.equal(latestLaunchAgent([failed, acked], ENGINE), null);
});

test('a later resume replaces the holder', () => {
  const resume = { user: { login: 'pawpet-engine' }, body: '<!-- v2:resume agent=claude-a ok=1 -->' };
  assert.equal(latestLaunchAgent([launch('cursor-a'), resume], ENGINE), 'claude-a');
});

test('callerAgentIds maps a login to its agent ids', () => {
  const config = {
    agents: [
      { id: 'claude-a', login: 'pawpet-claude', actsAs: 'pawpet-claude' },
      { id: 'cursor-a', login: 'pawpet-bot', actsAs: 'pawpet-bot' },
    ],
  };
  assert.deepEqual(callerAgentIds(config, 'pawpet-claude'), ['claude-a']);
  assert.deepEqual(callerAgentIds(config, 'nobody'), []);
  assert.deepEqual(callerAgentIds(null, 'pawpet-claude'), []);
});

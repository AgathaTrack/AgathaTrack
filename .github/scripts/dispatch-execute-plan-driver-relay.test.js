'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { GitHubError } = require('../../scripts/lib/execute_plan_github');
const {
  relaySkipReason,
  isUiDisabledDispatchError,
  runDriverRelayDispatch,
} = require('./dispatch-execute-plan-driver-relay');

test('relaySkipReason: kill switch off', () => {
  assert.equal(relaySkipReason({ killSwitch: 'off', workflowState: 'active' }), 'kill-switch-off');
  assert.equal(relaySkipReason({ killSwitch: '', workflowState: 'active' }), 'kill-switch-off');
});

test('relaySkipReason: workflow disabled', () => {
  assert.equal(relaySkipReason({ killSwitch: 'on', workflowState: 'disabled' }), 'workflow-disabled');
});

test('relaySkipReason: dispatch allowed', () => {
  assert.equal(relaySkipReason({ killSwitch: 'on', workflowState: 'active' }), null);
  assert.equal(relaySkipReason({ killSwitch: 'dry-run', workflowState: 'active' }), null);
});

test('isUiDisabledDispatchError matches GitHub 422 wording', () => {
  const err = new GitHubError(422, "Cannot trigger a 'workflow_dispatch' on a disabled workflow");
  assert.equal(isUiDisabledDispatchError(err), true);
  assert.equal(isUiDisabledDispatchError(new GitHubError(403, 'Forbidden')), false);
});

test('runDriverRelayDispatch skips when workflow disabled', async () => {
  const logs = [];
  const client = {
    getWorkflow: async () => ({ state: 'disabled' }),
    dispatchWorkflow: async () => {
      throw new Error('should not dispatch');
    },
  };
  const result = await runDriverRelayDispatch(client, {
    killSwitch: 'on',
    headRef: 'cursor/foo',
    baseRef: 'main',
    log: (m) => logs.push(m),
  });
  assert.equal(result.dispatched, false);
  assert.equal(result.skip, 'workflow-disabled');
});

test('runDriverRelayDispatch dispatches on active workflow', async () => {
  let dispatched = false;
  const client = {
    getWorkflow: async () => ({ state: 'active' }),
    dispatchWorkflow: async (file, ref, inputs) => {
      dispatched = true;
      assert.equal(file, 'execute-plan-driver.yml');
      assert.equal(ref, 'main');
      assert.equal(inputs.head_ref, 'cursor/foo');
    },
  };
  const result = await runDriverRelayDispatch(client, {
    killSwitch: 'on',
    headRef: 'cursor/foo',
    baseRef: 'main',
    log: () => {},
  });
  assert.equal(result.dispatched, true);
  assert.ok(dispatched);
});

test('runDriverRelayDispatch treats 422 disabled as skip', async () => {
  const client = {
    getWorkflow: async () => ({ state: 'active' }),
    dispatchWorkflow: async () => {
      throw new GitHubError(422, "Cannot trigger a 'workflow_dispatch' on a disabled workflow");
    },
  };
  const result = await runDriverRelayDispatch(client, {
    killSwitch: 'dry-run',
    headRef: 'a',
    baseRef: 'main',
    log: () => {},
  });
  assert.equal(result.skip, 'workflow-disabled');
  assert.equal(result.dispatched, false);
});

test('runDriverRelayDispatch rethrows unexpected dispatch errors', async () => {
  const client = {
    getWorkflow: async () => ({ state: 'active' }),
    dispatchWorkflow: async () => {
      throw new GitHubError(403, 'Resource not accessible by integration');
    },
  };
  await assert.rejects(
    () => runDriverRelayDispatch(client, {
      killSwitch: 'on',
      headRef: 'a',
      baseRef: 'main',
      log: () => {},
    }),
    (e) => e instanceof GitHubError && e.status === 403,
  );
});
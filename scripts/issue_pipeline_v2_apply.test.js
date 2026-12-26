'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  applyAction,
  buildWrites,
  doorbellAssignees,
  poolAssigneesOnly,
  unassignPoolAgents,
  ownerHoldAssignees,
} = require('./issue_pipeline_v2_apply');
const { launchIssue } = require('./issue_pipeline_v2_launch');
const claudeRunner = require('./pipeline_runners/claude');
const { checkEngineIdentity, writesAllowed } = require('./issue_pipeline_v2_identity');
const { STAGES } = require('./issue_pipeline_v2_decide');

const IN_PROGRESS_STAGE = STAGES[4];

const { validateConfig, loadConfig } = require('./issue_pipeline_v2_config');
const config = validateConfig({
  agents: [
    { login: 'pawpet-bot', runner: 'cursor', methods: ['PR', 'light-plan', 'execute-plan'] },
    { login: 'pawpet-claude', runner: 'claude', methods: ['PR'] },
  ],
  engine: { logins: ['engine'] },
  launchRunners: ['cursor'],
  limits: loadConfig().limits,
  aat: { enabled: false, timeoutMin: 120, maxInconclusive: 2 },
});
const prodConfig = loadConfig();
const fields = {
  stage: { id: 1, name: 'Stage', options: ['Ready', 'Done'] },
  blocked: { id: 2, name: 'Blocked', options: ['stalled'] },
  attempts: { id: 3, name: 'Attempts', options: [] },
};

function ctx(extra = {}) {
  return {
    owner: 'o', repo: 'r', issueNumber: 7, token: 'pat', config, fields,
    parsed: { attempts: 0 }, assignees: ['human', 'pawpet-bot'], counters: {}, facts: {},
    dryRun: false, ...extra,
  };
}

function issueFromParsed(parsed = {}) {
  const issue_field_values = [];
  if (parsed.stage) {
    issue_field_values.push({ field_id: fields.stage.id, single_select_option: { name: parsed.stage } });
  }
  if (parsed.blocked) {
    issue_field_values.push({ field_id: fields.blocked.id, single_select_option: { name: parsed.blocked } });
  }
  if (parsed.attempts) {
    issue_field_values.push({ field_id: fields.attempts.id, value: parsed.attempts });
  }
  return { number: 7, issue_field_values };
}

function recorder(getIssueSnapshot) {
  const sent = [];
  const issuePath = '/repos/o/r/issues/7';
  return {
    sent,
    restFn: async (method, path, token, body) => {
      sent.push({ method, path, token, body });
      if (method === 'GET' && path === issuePath) {
        const snap = typeof getIssueSnapshot === 'function' ? getIssueSnapshot() : getIssueSnapshot;
        return { ...issueFromParsed(snap), ...snap?.issue };
      }
      return { id: 1 };
    },
  };
}

test('doorbell keeps humans and replaces agents', () => {
  assert.deepEqual(doorbellAssignees(['human', 'pawpet-bot'], 'pawpet-claude', config), ['human', 'pawpet-claude']);
  assert.deepEqual(doorbellAssignees(undefined, 'pawpet-bot', config), ['pawpet-bot']);
});

test('request-spec posts the marker comment; non-startable runners are not assigned', async () => {
  const { sent, restFn } = recorder();
  const result = await applyAction({
    action: { type: 'request-spec', agent: 'pawpet-claude' },
    ctx: ctx({ restFn, assignees: ['human'], launchFn: async () => ({ runId: 'r0' }) }),
  });
  assert.equal(sent[0].method, 'POST');
  assert.match(sent[0].body.body, /v2:spec-request/);
  assert.ok(!sent.some((call) => call.method === 'PATCH' && call.body?.assignees));
  assert.ok(!result.applied.some((entry) => entry.startsWith('doorbell')));
});

test('request-spec also starts a Cursor run for an agent whose runner the engine can launch', async () => {
  const { restFn } = recorder();
  const launches = [];
  const withRunners = config;
  const launchFn = async (args) => { launches.push(args); return { runId: 'r' }; };
  const bot = await applyAction({ action: { type: 'request-spec', agent: 'pawpet-bot' }, ctx: ctx({ restFn, launchFn, config: withRunners }) });
  assert.equal(launches[0].agent, 'pawpet-bot');
  assert.equal(launches[0].purpose, 'doorbell');
  assert.ok(bot.applied.includes('doorbell:pawpet-bot'));
  const claude = await applyAction({ action: { type: 'request-spec', agent: 'pawpet-claude' }, ctx: ctx({ restFn, launchFn, config: withRunners }) });
  assert.equal(launches.length, 1, 'a runner the engine cannot start is not rung');
  assert.ok(!claude.applied.some((entry) => entry.startsWith('doorbell')));
  assert.ok(!claude.applied.some((entry) => entry.startsWith('assign:')));
  const dry = await applyAction({ action: { type: 'request-review', agent: 'pawpet-bot', hash: 'h' }, ctx: ctx({ restFn, launchFn, config: withRunners, dryRun: true }) });
  assert.equal(launches.length, 1, 'a dry run sends nothing');
  assert.ok(dry.calls.some((call) => call.path === 'cursor:/v1/agents' && call.body.stage === 'In analysis'));
  assert.ok(
    dry.calls.some((call) => call.method === 'POST' && call.path.endsWith('/labels') && call.body?.labels?.includes('busy')),
    'dry-run plan includes the busy label handoff',
  );
});

test('request-intent-review also rings a launchable agent, for the In Main stage', async () => {
  const { restFn } = recorder();
  const launches = [];
  const withRunners = { ...config, launchRunners: ['cursor'], agents: [{ login: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }] };
  const result = await applyAction({
    action: { type: 'request-intent-review', agent: 'pawpet-bot' },
    ctx: ctx({
      restFn,
      config: withRunners,
      launchFn: async (args) => {
        launches.push(args);
        return { runId: 'r-main' };
      },
      facts: { stage: 'In Main', delivery: {} },
    }),
  });
  assert.equal(launches[0].agent, 'pawpet-bot');
  assert.equal(launches[0].stage, 'In Main');
  assert.equal(launches[0].purpose, 'doorbell');
  assert.ok(result.applied.includes('doorbell:pawpet-bot'));
});

test('an In Main intent doorbell stops holding once its agent has posted done', async () => {
  const withRunners = { ...config, launchRunners: ['cursor'], agents: [{ login: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }] };
  const now = Date.parse('2026-11-29T12:00:00Z');
  const intent = (doneAt) => ({ requested: true, agent: 'pawpet-bot', requestedAt: now - 60000, doneAt });
  const assigneesAfterNone = async (intentReview) => {
    const { restFn, sent } = recorder();
    await applyAction({
      action: { type: 'none' },
      ctx: ctx({ restFn, config: withRunners, assignees: ['human', 'pawpet-bot'], facts: { stage: 'In Main', delivery: {}, now, intentReview } }),
    });
    return sent.filter((call) => call.method === 'PATCH' && call.body?.assignees).at(-1)?.body.assignees;
  };
  const awaiting = await assigneesAfterNone(intent(null));
  assert.ok(awaiting === undefined || awaiting.includes('pawpet-bot'), 'still awaiting its verdict: the agent is not removed');
  assert.deepEqual(await assigneesAfterNone(intent(now - 30000)), ['human'], 'the done verdict releases the agent');
});

test('a failed doorbell launch never fails the tick', async () => {
  const { restFn } = recorder();
  const withRunners = { ...config, launchRunners: ['cursor'], agents: [{ login: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }] };
  const result = await applyAction({
    action: { type: 'request-spec', agent: 'pawpet-bot' },
    ctx: ctx({ restFn, config: withRunners, launchFn: async () => { throw new Error('cursor down'); } }),
  });
  assert.ok(result.applied.includes('doorbell-failed:pawpet-bot:cursor down'), 'the reason is kept');
});

test('a request that fails after others went out carries what was applied', async () => {
  let assignAttempts = 0;
  const restFn = async (method, path, token, body) => {
    if (method === 'PATCH' && path === '/repos/o/r/issues/7' && body?.assignees) {
      assignAttempts += 1;
      throw new Error('assign failed');
    }
    if (method === 'GET' && path === '/repos/o/r/issues/7') {
      return issueFromParsed();
    }
    return { id: 1 };
  };
  const withRunners = { ...config, launchRunners: ['cursor'], agents: [{ login: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }] };
  await assert.rejects(
    applyAction({
      action: { type: 'request-spec', agent: 'pawpet-bot' },
      ctx: ctx({ restFn, config: withRunners, assignees: ['human'], launchFn: async () => ({ runId: 'r1' }) }),
    }),
    (error) =>
      error.message === 'assign failed' &&
      error.applied.includes('comment:spec-request') &&
      error.applied.includes('doorbell:pawpet-bot'),
  );
  assert.equal(assignAttempts, 1);
});

test('runner WIP cap queues the issue instead of doorbell-failed', async () => {
  const { restFn, sent } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['claude'],
    agents: [{ id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'] }],
  };
  const queued = Object.assign(new Error('claude runner at WIP cap (1/1)'), { code: 'RUNNER_QUEUED' });
  const result = await applyAction({
    action: { type: 'request-spec', agent: 'claude-a' },
    ctx: ctx({
      restFn,
      config: withRunners,
      launchFn: async () => {
        throw queued;
      },
    }),
  });
  assert.ok(result.applied.includes('runner-queued:claude-a'));
  assert.ok(!result.applied.some((line) => line.startsWith('doorbell-failed:')));
  assert.ok(sent.some((call) => call.method === 'POST' && call.path.endsWith('/labels') && call.body?.labels?.includes('queued')));
});

test('ring-doorbell success clears queued', async () => {
  const { restFn, sent } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['cursor'],
    agents: [{ id: 'cursor-a', actsAs: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }],
  };
  const result = await applyAction({
    action: { type: 'ring-doorbell', agent: 'cursor-a', stage: 'In analysis' },
    ctx: ctx({
      restFn,
      config: withRunners,
      launchFn: async () => ({ runId: 'r1' }),
    }),
  });
  assert.ok(result.applied.includes('doorbell:cursor-a'));
  assert.ok(result.applied.includes('labels:queued-removed'));
  assert.ok(sent.some((call) => call.method === 'DELETE' && call.path.endsWith('/labels/queued')));
});

test('a doorbell that rejects with a non-Error keeps its reason', async () => {
  const { restFn } = recorder();
  const withRunners = { ...config, launchRunners: ['cursor'], agents: [{ login: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }] };
  const result = await applyAction({
    action: { type: 'request-spec', agent: 'pawpet-bot' },
    ctx: ctx({ restFn, config: withRunners, launchFn: async () => { throw 'rate limited'; } }),
  });
  assert.ok(result.applied.includes('doorbell-failed:pawpet-bot:rate limited'));
});

test('doorbell failure clears queued so the next tick can reassign', async () => {
  const { restFn, sent } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['claude'],
    agents: [{ id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'] }],
  };
  const result = await applyAction({
    action: { type: 'ring-doorbell', agent: 'claude-a', stage: 'To do' },
    ctx: ctx({
      restFn,
      config: withRunners,
      launchFn: async () => {
        throw new Error('dispatch 422');
      },
    }),
  });
  assert.ok(result.applied.includes('doorbell-failed:claude-a:dispatch 422'));
  assert.ok(result.applied.includes('labels:queued-removed'));
  assert.ok(sent.some((call) => call.method === 'DELETE' && call.path.endsWith('/labels/queued')));
});

test('launchIssue surfaces RUNNER_QUEUED through the production launch wrapper', async () => {
  const withRunners = {
    ...config,
    launchRunners: ['claude'],
    agents: [{ id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'] }],
    limits: { ...config.limits, runnerWip: { claude: 1 } },
  };
  const launchFn = async ({ agent, stage, purpose, nonce }) => {
    try {
      return await launchIssue({
        agent,
        stage,
        purpose,
        nonce,
        config: withRunners,
        owner: 'o',
        repo: 'r',
        issue: { number: 7, labels: [], title: 't', body: 'b' },
        token: 'pat',
        deps: {
          lib: { setLabels: async () => {} },
          runners: { claude: claudeRunner },
          restFn: async (method, path) => {
            if (path.includes('/runs?')) {
              return { workflow_runs: [{ status: 'in_progress' }] };
            }
            return {};
          },
        },
      });
    } catch (error) {
      throw error;
    }
  };
  const { restFn, sent } = recorder();
  const result = await applyAction({
    action: { type: 'request-spec', agent: 'claude-a' },
    ctx: ctx({ restFn, config: withRunners, launchFn }),
  });
  assert.ok(result.applied.includes('runner-queued:claude-a'));
  assert.ok(!result.applied.some((line) => line.startsWith('doorbell-failed:')));
  assert.ok(sent.some((call) => call.method === 'POST' && call.path.endsWith('/labels') && call.body?.labels?.includes('queued')));
});

test('request-review carries the hash', async () => {
  const { sent, restFn } = recorder();
  await applyAction({ action: { type: 'request-review', agent: 'pawpet-bot', hash: 'abc' }, ctx: ctx({ restFn }) });
  assert.match(sent[0].body.body, /v2:review-request hash=abc assigned=pawpet-bot/);
});

test('reassign edits the held request with history and bumps attempts', async () => {
  const { sent, restFn } = recorder();
  const facts = { spec: { commentId: 55, assignedTo: 'pawpet-bot', timedOut: [] } };
  await applyAction({
    action: { type: 'reassign', stage: 'To do', agent: 'pawpet-claude', attempts: 1 },
    ctx: ctx({ restFn, facts }),
  });
  assert.equal(sent[0].method, 'PATCH');
  assert.equal(sent[0].path, '/repos/o/r/issues/comments/55');
  assert.match(sent[0].body.body, /assigned=pawpet-claude/);
  assert.match(sent[0].body.body, /pawpet-bot/);
  assert.ok(sent.some((call) => call.body?.issue_field_values), 'attempts written');
});

test('wake posts the marker once after a confirmed doorbell', async () => {
  const { sent, restFn } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['cursor'],
    agents: [{ id: 'cursor-a', actsAs: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }],
  };
  await applyAction({
    action: { type: 'wake-stage-agent', agent: 'pawpet-bot', commentId: 99 },
    ctx: ctx({
      restFn,
      config: withRunners,
      assignees: ['human'],
      launchFn: async () => ({ runId: 'r1' }),
      facts: { stage: 'To do' },
    }),
  });
  const wake = sent.find((call) => call.method === 'POST' && call.path.endsWith('/comments') && /v2:wake comment=99/.test(call.body?.body || ''));
  assert.ok(wake, 'wake marker after doorbell');
  const assign = sent.find((c) => c.method === 'PATCH' && c.path === '/repos/o/r/issues/7' && c.body?.assignees);
  assert.ok(assign, 'assign after successful doorbell');
  const wakeIdx = sent.indexOf(wake);
  assert.ok(sent.indexOf(assign) < wakeIdx, 'assign before wake marker');
});

test('blocked runner-queued ring-doorbell does not write round markers', async () => {
  const { sent, restFn } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['claude'],
    agents: [{ id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'] }],
  };
  await applyAction({
    action: { type: 'ring-doorbell', agent: 'claude-a', stage: 'To do', row: 'blocked.runner-queued' },
    ctx: ctx({
      restFn,
      config: withRunners,
      facts: { stage: 'To do' },
      launchFn: async () => ({ runId: 'r1' }),
    }),
  });
  assert.ok(
    !sent.some((call) => call.method === 'POST' && /v2:round/.test(call.body?.body || '')),
    'blocked queued retry is not an R-round',
  );
});

test('wake at runner cap queues without marking the human reply handled (#2556 P1)', async () => {
  const { sent, restFn } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['claude'],
    agents: [{ id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'] }],
  };
  const queued = Object.assign(new Error('claude runner at WIP cap (1/1)'), { code: 'RUNNER_QUEUED' });
  const result = await applyAction({
    action: { type: 'wake-stage-agent', agent: 'claude-a', commentId: 42 },
    ctx: ctx({
      restFn,
      config: withRunners,
      facts: { stage: 'To do' },
      launchFn: async () => {
        throw queued;
      },
    }),
  });
  assert.ok(result.applied.includes('runner-queued:claude-a'));
  assert.ok(!sent.some((call) => call.method === 'POST' && call.path.endsWith('/comments') && /v2:wake/.test(call.body?.body || '')));
});

test('set-stage Done removes busy and closes as completed', async () => {
  const { sent, restFn } = recorder();
  const result = await applyAction({
    action: { type: 'set-stage', to: 'Done', close: true },
    ctx: ctx({ restFn, assignees: ['human', 'pawpet-bot'] }),
  });
  assert.ok(result.applied.includes('unassign:pool'));
  const clearAssign = sent.find((c) => c.method === 'PATCH' && c.body?.assignees?.join() === 'human');
  assert.ok(clearAssign, 'pool assignees cleared before stage write');
  assert.equal(sent.filter((c) => c.method === 'DELETE' && c.path.endsWith('/labels/busy'))[0].method, 'DELETE');
  const patch = sent.find((c) => c.method === 'PATCH' && c.body?.state === 'closed');
  assert.equal(patch.body.state_reason, 'completed');
});

const pipelineFields = {
  stage: { id: 1, name: 'Stage', options: ['To do', 'In analysis', 'Ready', 'In progress', 'Done'] },
  blocked: { id: 2, name: 'Blocked', options: ['stalled', 'question', 'paused', 'sensitive'] },
  attempts: { id: 3, name: 'Attempts', options: [] },
};

test('set-stage to In analysis removes busy after a doorbell spec pass', async () => {
  const { sent, restFn } = recorder();
  await applyAction({
    action: { type: 'set-stage', to: 'In analysis' },
    ctx: ctx({ restFn, fields: pipelineFields }),
  });
  const removed = sent.find((c) => c.method === 'DELETE' && c.path.endsWith('/labels/busy'));
  assert.ok(removed, 'busy cleared when the stage advances');
});

test('set-stage to In progress keeps busy for delivery ack', async () => {
  const { sent, restFn } = recorder();
  await applyAction({
    action: { type: 'set-stage', to: 'In progress' },
    ctx: ctx({ restFn, fields: pipelineFields, facts: { launch: { runId: 'r1' } } }),
  });
  assert.ok(!sent.some((c) => c.method === 'DELETE' && c.path.endsWith('/labels/busy')));
});

test('set-stage ready.launched keeps the delivery agent assigned while the run is busy', async () => {
  const NOW_MS = Date.parse('2026-11-29T12:00:00Z');
  const deliveryFields = {
    stage: { id: 1, name: 'Stage', options: ['Ready', IN_PROGRESS_STAGE, 'Done'] },
    blocked: { id: 2, name: 'Blocked', options: [] },
    attempts: { id: 3, name: 'Attempts', options: [] },
  };
  const { sent, restFn } = recorder({ stage: 'Ready', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'set-stage', to: IN_PROGRESS_STAGE, row: 'ready.launched' },
    ctx: ctx({
      restFn,
      fields: deliveryFields,
      assignees: ['human', 'pawpet-bot'],
      facts: {
        now: NOW_MS,
        stage: 'Ready',
        launch: { busy: true, runId: 'r9', deliveryAgentId: 'pawpet-bot' },
      },
    }),
  });
  assert.ok(!result.applied.includes('unassign:pool'), 'must not clear the in-flight delivery holder');
  const clearPool = sent.find((call) => call.method === 'PATCH' && call.body?.assignees?.join() === 'human');
  assert.ok(!clearPool, 'must not strip the delivery pool login mid-run');
  assert.ok(
    !sent.some(
      (call) =>
        call.method === 'PATCH' &&
        call.body?.assignees &&
        !call.body.assignees.includes('pawpet-bot'),
    ),
    'delivery agent stays assigned',
  );
});

test('set-stage ready.launched re-syncs the delivery agent when the pool login was cleared', async () => {
  const NOW_MS = Date.parse('2026-11-29T12:00:00Z');
  const deliveryFields = {
    stage: { id: 1, name: 'Stage', options: ['Ready', IN_PROGRESS_STAGE, 'Done'] },
    blocked: { id: 2, name: 'Blocked', options: [] },
    attempts: { id: 3, name: 'Attempts', options: [] },
  };
  const { sent, restFn } = recorder({ stage: 'Ready', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'set-stage', to: IN_PROGRESS_STAGE, row: 'ready.launched' },
    ctx: ctx({
      restFn,
      fields: deliveryFields,
      assignees: ['human'],
      facts: {
        now: NOW_MS,
        stage: 'Ready',
        launch: { busy: true, runId: 'r9', deliveryAgentId: 'pawpet-bot' },
      },
    }),
  });
  assert.ok(result.applied.includes('assign:pawpet-bot'));
  assert.deepEqual(sent.findLast((call) => call.method === 'PATCH' && call.body?.assignees)?.body.assignees, [
    'human',
    'pawpet-bot',
  ]);
});

const deliveryAgentConfig = {
  ...config,
  launchRunners: ['cursor'],
  agents: [
    { id: 'cursor-a', actsAs: 'pawpet-bot', runner: 'cursor', methods: ['PR'] },
    ...config.agents,
  ],
};

test('launch then ready.launched set-stage keeps delivery pool assignee', async () => {
  const { sent, restFn } = recorder();
  const baseCtx = ctx({
    restFn,
    config: deliveryAgentConfig,
    assignees: [],
    fields: pipelineFields,
    launchFn: async () => ({ runId: 'r-del', agentUrl: 'https://cursor/x' }),
  });
  await applyAction({ action: { type: 'launch', agent: 'cursor-a', method: 'PR', attempts: 0 }, ctx: baseCtx });
  assert.deepEqual(baseCtx.assignees, ['pawpet-bot']);
  const result = await applyAction({
    action: { type: 'set-stage', to: IN_PROGRESS_STAGE, row: 'ready.launched' },
    ctx: {
      ...baseCtx,
      facts: { launch: { busy: true, deliveryAgentId: 'cursor-a', runId: 'r-del' } },
    },
  });
  assert.ok(!result.applied.includes('unassign:pool'));
  assert.deepEqual(baseCtx.assignees, ['pawpet-bot']);
  const cleared = sent.filter((c) => c.method === 'PATCH' && c.body?.assignees?.length === 0);
  assert.equal(cleared.length, 0, 'pool holder not cleared on ready.launched');
  assert.match(sent.find((c) => /v2:launch-acked/.test(c.body?.body || ''))?.body?.body || '', /v2:launch-acked run=r-del/);
});

test('ready.launched keeps pool assignee when busy has no deliveryAgentId in tick facts', async () => {
  const { sent, restFn } = recorder();
  const result = await applyAction({
    action: { type: 'set-stage', to: IN_PROGRESS_STAGE, row: 'ready.launched' },
    ctx: ctx({
      restFn,
      assignees: ['pawpet-bot'],
      fields: pipelineFields,
      facts: { launch: { busy: true, runId: 'r9' } },
    }),
  });
  assert.ok(!result.applied.includes('unassign:pool'));
  assert.ok(
    !sent.some((c) => c.method === 'PATCH' && Array.isArray(c.body?.assignees) && !c.body.assignees.includes('pawpet-bot')),
    'existing pool holder not cleared when holder sync is unknown',
  );
});

test('set-blocked removes busy when the agent escalates or asks a question', async () => {
  const { sent, restFn } = recorder();
  await applyAction({
    action: { type: 'set-blocked', reason: 'question' },
    ctx: ctx({ restFn, fields: pipelineFields }),
  });
  assert.ok(sent.some((c) => c.method === 'DELETE' && c.path.endsWith('/labels/busy')));
});

test('set-blocked duplicate-delivery posts the v2 marker and lists PR numbers', async () => {
  const { sent, restFn } = recorder();
  await applyAction({
    action: {
      type: 'set-blocked',
      reason: 'question',
      row: 'progress.duplicate-delivery',
      detail: { duplicates: [{ base: 'main', numbers: [101, 102] }] },
    },
    ctx: ctx({ restFn, fields: pipelineFields }),
  });
  const comment = sent.find((c) => c.method === 'POST' && c.path.endsWith('/comments'));
  assert.ok(comment, 'duplicate-delivery should post a comment');
  assert.match(comment.body.body, /<!-- v2:duplicate-delivery row=progress.duplicate-delivery -->/);
  assert.match(comment.body.body, /base `main`: #101, #102/);
});

test('dry run records the same calls but sends none', async () => {
  const { sent, restFn } = recorder();
  const result = await applyAction({ action: { type: 'request-spec', agent: 'pawpet-bot' }, ctx: ctx({ restFn, dryRun: true }) });
  assert.deepEqual(sent, []);
  assert.ok(result.calls.length >= 2, 'dry run records comment, assign, and doorbell plan');
});

test('buildWrites drops acceptance fields that already match the issue', () => {
  const failedQuality = { acceptance: 'Failed', acceptanceFailReason: 'quality' };
  assert.deepEqual(
    buildWrites({
      action: { type: 'none', acceptance: 'Failed', acceptanceFailReason: 'quality' },
      parsed: failedQuality,
    }),
    {},
  );
  assert.deepEqual(
    buildWrites({
      action: { type: 'none', acceptance: 'Failed', acceptanceFailReason: null },
      parsed: { acceptance: 'Failed', acceptanceFailReason: '' },
    }),
    {},
  );
  assert.deepEqual(
    buildWrites({
      action: { type: 'none', acceptance: 'Pending', acceptanceFailReason: null },
      parsed: { acceptance: 'Passed', acceptanceFailReason: 'scope' },
    }),
    { acceptance: 'Pending', acceptanceFailReason: null },
  );
});

test('none with unchanged acceptance does not PATCH or comment', async () => {
  const fields = {
    stage: { id: 1, name: 'Stage', options: ['In Main'] },
    blocked: { id: 2, name: 'Blocked', options: ['stalled'] },
    attempts: { id: 3, name: 'Attempts', options: [] },
    acceptance: { id: 4, name: 'Acceptance', options: ['Pending', 'Passed', 'Failed'] },
    acceptanceFailReason: { id: 5, name: 'Acceptance fail reason', options: ['quality', 'scope'] },
  };
  const parsed = { stage: 'In Main', acceptance: 'Failed', acceptanceFailReason: 'quality', attempts: 0 };
  const sent = [];
  const issuePath = '/repos/o/r/issues/7';
  const restFn = async (method, path, token, body) => {
    sent.push({ method, path, token, body });
    if (method === 'GET' && path === issuePath) {
      return {
        number: 7,
        issue_field_values: [
          { field_id: 1, single_select_option: { name: 'In Main' } },
          { field_id: 4, single_select_option: { name: 'Failed' } },
          { field_id: 5, single_select_option: { name: 'quality' } },
          { field_id: 3, value: 0 },
        ],
      };
    }
    return { id: 1 };
  };
  for (let i = 0; i < 2; i += 1) {
    await applyAction({
      action: { type: 'none', row: 'aat.quality', acceptance: 'Failed', acceptanceFailReason: 'quality' },
      ctx: ctx({ restFn, fields, parsed: { ...parsed } }),
    });
  }
  assert.equal(sent.filter((c) => c.method === 'PATCH' && c.body?.issue_field_values).length, 0);
  assert.equal(sent.filter((c) => /v2:aat-state/.test(c.body?.body || '')).length, 0);
});

test('none with no counters sends nothing; unknown types are unsupported', async () => {
  const { sent, restFn } = recorder();
  assert.deepEqual((await applyAction({ action: { type: 'none' }, ctx: ctx({ restFn, assignees: ['human'] }) })).applied, []);
  assert.deepEqual((await applyAction({ action: { type: 'bogus' }, ctx: ctx({ restFn }) })).applied, ['unsupported:bogus']);
  assert.deepEqual(sent, []);
});

test('identity fails closed', async () => {
  assert.equal((await checkEngineIdentity({ token: 't', config: { engine: { logins: [] }, agents: [] } })).reason, 'no-engine-identity-configured');
  assert.equal((await checkEngineIdentity({ token: 't', config, restFn: async () => { throw new Error('x'); } })).reason, 'identity-lookup-failed');
  assert.equal((await checkEngineIdentity({ token: 't', config, restFn: async () => ({ login: 'someone' }) })).reason, 'token-not-engine-identity');
  const agentEngine = { ...config, engine: { logins: ['pawpet-bot'] } };
  assert.equal(
    (await checkEngineIdentity({ token: 't', config: agentEngine, restFn: async () => ({ login: 'pawpet-bot' }) })).reason,
    'engine-identity-matches-agent-actsAs',
  );
  const ok = await checkEngineIdentity({ token: 't', config, restFn: async () => ({ login: 'engine' }) });
  assert.equal(ok.ok, true);
  assert.equal(writesAllowed('on', ok), true);
  assert.equal(writesAllowed('dry-run', ok), false);
  assert.equal(writesAllowed('on', { ok: false }), false);
});

test('a launch or reassign write keeps the Stage and Blocked the issue already holds', async () => {
  // The issue-fields PATCH replaces the whole set; Attempts alone used to remove Stage.
  for (const action of [
    { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 1 },
    { type: 'reassign', stage: 'Ready', agent: 'pawpet-claude', attempts: 1 },
  ]) {
    const snapshot = { stage: 'Ready', blocked: 'stalled', attempts: 0 };
    const { sent, restFn } = recorder(snapshot);
    const facts = { spec: { commentId: 55, assignedTo: 'pawpet-bot', timedOut: [] } };
    await applyAction({
      action,
      ctx: ctx({ restFn, facts, parsed: { ...snapshot } }),
    });
    const patch = sent.filter((c) => c.path === '/repos/o/r/issues/7' && c.body?.issue_field_values).at(-1);
    const values = patch.body.issue_field_values;
    assert.deepEqual(values.map((v) => v.field_id).sort(), [1, 2, 3], action.type);
    assert.equal(values.find((v) => v.field_id === 1).value, 'Ready', action.type);
    assert.equal(values.find((v) => v.field_id === 2).value, 'stalled', action.type);
  }
});

test('withCurrentValues: writes win, empty and zero current values are left out', () => {
  const { withCurrentValues } = require('./issue_pipeline_v2_fields');
  assert.deepEqual(withCurrentValues({ stage: 'Ready', blocked: '', attempts: 0 }, { stage: 'Done', attempts: 0 }), { stage: 'Done', attempts: 0 });
  assert.deepEqual(withCurrentValues({ stage: '', blocked: '', attempts: 2 }, { blocked: 'stalled' }), { blocked: 'stalled', attempts: 2 });
});

test('set-stage and set-blocked field patches keep the other values the issue holds', async () => {
  const parsed = { stage: 'Ready', blocked: 'stalled', attempts: 3 };
  const { sent, restFn } = recorder(parsed);
  await applyAction({
    action: { type: 'set-stage', to: 'Done', close: false },
    ctx: ctx({ restFn, parsed: { ...parsed } }),
  });
  let patch = sent.filter((c) => c.body?.issue_field_values).at(-1);
  let values = patch.body.issue_field_values;
  assert.deepEqual(values.map((v) => v.field_id).sort(), [1, 2, 3]);
  assert.equal(values.find((v) => v.field_id === 1).value, 'Done');
  assert.equal(values.find((v) => v.field_id === 2).value, 'stalled');
  assert.equal(values.find((v) => v.field_id === 3).value, 0);
  assert.ok(sent.some((c) => c.method === 'DELETE' && /\/labels\/(ship-issue|delivery-issue)$/.test(c.path)));
  sent.length = 0;
  const clearedBlocked = { ...parsed, blocked: '' };
  await applyAction({
    action: { type: 'set-blocked', reason: 'stalled' },
    ctx: ctx({ restFn, parsed: clearedBlocked }),
  });
  patch = sent.filter((c) => c.body?.issue_field_values).at(-1);
  values = patch.body.issue_field_values;
  assert.deepEqual(values.map((v) => v.field_id).sort(), [1, 2, 3]);
  assert.equal(values.find((v) => v.field_id === 1).value, 'Ready');
  assert.equal(values.find((v) => v.field_id === 2).value, 'stalled');
  assert.equal(values.find((v) => v.field_id === 3).value, 3);
});

test('field PATCH after launch re-reads the issue instead of the tick-start snapshot', async () => {
  const tickParsed = { stage: 'Ready', blocked: '', attempts: 0 };
  const freshParsed = { stage: 'Ready', blocked: 'stalled', attempts: 0 };
  const { sent, restFn } = recorder(() => freshParsed);
  await applyAction({
    action: { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 1 },
    ctx: ctx({
      restFn,
      parsed: tickParsed,
      launchFn: async () => ({ runId: 'r1', agentUrl: '' }),
    }),
  });
  const get = sent.find((c) => c.method === 'GET' && c.path === '/repos/o/r/issues/7');
  assert.ok(get, 're-reads issue before field PATCH');
  const patch = sent.filter((c) => c.body?.issue_field_values).at(-1);
  assert.equal(patch.body.issue_field_values.find((v) => v.field_id === 2).value, 'stalled');
});

test('launch: the pending record is posted before the handoff, and the run record after it', async () => {
  const { sent, restFn } = recorder(() => ({ stage: 'Ready', blocked: '', attempts: 0 }));
  const seenAtHandoff = [];
  await applyAction({
    action: { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 0 },
    ctx: ctx({
      restFn,
      launchFn: async () => {
        seenAtHandoff.push(...sent.map((c) => c.body?.body || ''));
        return { runId: 'r9', agentUrl: '' };
      },
    }),
  });
  assert.ok(seenAtHandoff.some((b) => b.includes('v2:launch-pending agent=pawpet-bot')), 'pending record before launchFn');
  const runRecord = sent.map((c) => c.body?.body || '').find((b) => b.includes('v2:launch run=r9'));
  assert.ok(runRecord, 'run record posted after the handoff');
});

test('launch: a failed record POST after a started run is never retried as a second launch', async () => {
  const { sent, restFn: base } = recorder(() => ({ stage: 'Ready', blocked: '', attempts: 0 }));
  let launches = 0;
  const restFn = async (method, path, token, body) => {
    if (method === 'POST' && path.endsWith('/comments') && String(body?.body).includes('v2:launch run=')) {
      throw new Error('comment POST failed');
    }
    return base(method, path, token, body);
  };
  await assert.rejects(
    applyAction({
      action: { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 0 },
      ctx: ctx({ restFn, launchFn: async () => { launches += 1; return { runId: 'r8', agentUrl: '' }; } }),
    }),
  );
  assert.equal(launches, 1, 'the run is started once; the pending record and busy label remain');
  assert.ok(sent.some((c) => String(c.body?.body).includes('v2:launch-pending')), 'pending record was written first');
});

test('pool assignee helpers split humans and agents', () => {
  assert.deepEqual(poolAssigneesOnly(['human', 'pawpet-bot'], config), ['pawpet-bot']);
  assert.deepEqual(unassignPoolAgents(['human', 'pawpet-bot'], config), ['human']);
  assert.deepEqual(ownerHoldAssignees(['human', 'pawpet-bot'], config), ['human', 'KanopeeKa']);
});

test('delivery launch assigns the agent only after a successful handoff', async () => {
  const { sent, restFn } = recorder(() => ({ stage: 'Ready', blocked: '', attempts: 0 }));
  const result = await applyAction({
    action: { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 0 },
    ctx: ctx({
      restFn,
      assignees: ['human'],
      launchFn: async () => ({ runId: 'r9', agentUrl: '' }),
    }),
  });
  assert.ok(result.applied.includes('launch:pawpet-bot'));
  assert.ok(result.applied.includes('assign:pawpet-bot'));
  const assign = sent.find((call) => call.method === 'PATCH' && call.body?.assignees?.includes('pawpet-bot'));
  const launchRecord = sent.findIndex((call) => String(call.body?.body).includes('v2:launch run=r9'));
  assert.ok(assign && sent.indexOf(assign) > launchRecord);
});

test('failed delivery launch clears pool assignees', async () => {
  const { sent, restFn } = recorder(() => ({ stage: 'Ready', blocked: '', attempts: 0 }));
  const result = await applyAction({
    action: { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 0 },
    ctx: ctx({
      restFn,
      assignees: ['human', 'pawpet-bot'],
      launchFn: async () => {
        throw new Error('launch down');
      },
    }),
  });
  assert.ok(result.applied.includes('unassign:pool'));
  assert.deepEqual(
    sent.find((call) => call.method === 'PATCH' && call.body?.assignees)?.body.assignees,
    ['human'],
  );
});

test('set-blocked cleared clears pool assignees', async () => {
  const { sent, restFn } = recorder();
  const result = await applyAction({
    action: { type: 'set-blocked', reason: 'question' },
    ctx: ctx({ restFn, fields: pipelineFields, assignees: ['human', 'pawpet-bot'] }),
  });
  assert.ok(result.applied.includes('unassign:pool'));
  assert.deepEqual(
    sent.find((call) => call.method === 'PATCH' && call.body?.assignees)?.body.assignees,
    ['human'],
  );
});

test('set-blocked paused sets owner assignee', async () => {
  const { sent, restFn } = recorder();
  const result = await applyAction({
    action: { type: 'set-blocked', reason: 'paused' },
    ctx: ctx({ restFn, fields: pipelineFields, assignees: ['pawpet-bot'] }),
  });
  assert.ok(result.applied.includes('assign:owner-hold'));
  assert.deepEqual(
    sent.find((call) => call.method === 'PATCH' && call.body?.assignees)?.body.assignees,
    ['KanopeeKa'],
  );
});

test('runner-queued ring leaves no pool assignee', async () => {
  const { sent, restFn } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['claude'],
    agents: [{ id: 'claude-a', actsAs: 'pawpet-claude', runner: 'claude', methods: ['PR'] }],
  };
  const queued = Object.assign(new Error('cap'), { code: 'RUNNER_QUEUED' });
  const result = await applyAction({
    action: { type: 'request-spec', agent: 'claude-a' },
    ctx: ctx({
      restFn,
      config: withRunners,
      assignees: ['human', 'pawpet-claude'],
      launchFn: async () => {
        throw queued;
      },
    }),
  });
  assert.ok(result.applied.includes('runner-queued:claude-a'));
  assert.ok(result.applied.includes('unassign:pool'));
  assert.deepEqual(
    sent.find((call) => call.method === 'PATCH' && call.body?.assignees)?.body.assignees,
    ['human'],
  );
});

test('ring-doorbell success assigns the agent', async () => {
  const { sent, restFn } = recorder();
  const withRunners = {
    ...config,
    launchRunners: ['cursor'],
    agents: [{ id: 'cursor-a', actsAs: 'pawpet-bot', runner: 'cursor', methods: ['PR'] }],
  };
  const result = await applyAction({
    action: { type: 'ring-doorbell', agent: 'cursor-a', stage: 'In analysis' },
    ctx: ctx({
      restFn,
      config: withRunners,
      assignees: ['human'],
      launchFn: async () => ({ runId: 'r1' }),
    }),
  });
  assert.ok(result.applied.includes('assign:cursor-a'));
  assert.deepEqual(
    sent.find((call) => call.method === 'PATCH' && call.body?.assignees)?.body.assignees,
    ['human', 'pawpet-bot'],
  );
});

test('an edit closes its round on the issue: the superseded round is marked edit-self-vote when its new hash got an ignored self-vote', async () => {
  const { sent, restFn } = recorder();
  const roundPlan = {
    reviews: 1,
    derived: [{ tier: 'a', kind: 'review', hashIn: 'h2', attempts: [{ type: 'claude-a', nonce: null, startedAt: 0, result: 'red', hashOut: 'h3' }] }],
    ignored: [{ agentId: 'claude-a', hash: 'h3', value: 'up', reason: 'self-vote' }],
  };
  await applyAction({ action: { type: 'request-review', agent: 'cursor-a', hash: 'h3' }, ctx: ctx({ restFn, facts: { roundPlan } }) });
  const bodies = sent.map((call) => call.body?.body || '').join('\n');
  assert.match(bodies, /event=close round=R2 tier=a identity=claude-a[^\n]*hash=h3 verdict=edit-self-vote/);
});

// #2727: the assignee is derived state. Apply ends by making it match the holder the facts imply.
const { expectedHolder, projectFacts } = require('./issue_pipeline_v2_holder');
const fs = require('node:fs');
const path = require('node:path');
const NOW_MS = Date.parse('2026-11-29T12:00:00Z');
const launchFn = async () => ({ runId: 'r9', agentUrl: '' });
const allStageFields = {
  ...fields,
  stage: { id: 1, name: 'Stage', options: ['Backlog', 'To do', 'In analysis', 'Ready', 'In progress', 'In Main', 'In UAT', 'Done'] },
  blocked: { id: 2, name: 'Blocked', options: ['paused', 'sensitive', 'stalled'] },
  acceptance: { id: 4, name: 'Acceptance', options: ['passed', 'failed', 'skipped', 'manual', 'pending'] },
  acceptanceFailReason: { id: 5, name: 'Acceptance fail reason', options: ['scope', 'other'] },
};

test('a finished run leaves no stale pool assignee: none clears it when nothing is in flight', async () => {
  const { sent, restFn } = recorder({ stage: 'Done', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'none' },
    ctx: ctx({ restFn, facts: { now: NOW_MS, stage: 'Done' }, assignees: ['human', 'pawpet-bot'] }),
  });
  assert.deepEqual(result.applied, ['unassign:pool']);
  assert.deepEqual(sent.at(-1).body, { assignees: ['human'] });
});

test('a run in flight keeps its agent: none leaves the assignee alone', async () => {
  const { sent, restFn } = recorder({ stage: 'In progress', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'none' },
    ctx: ctx({
      restFn,
      facts: { now: NOW_MS, stage: 'In progress', launch: { busy: true, deliveryAgentId: 'pawpet-bot' } },
      assignees: ['human', 'pawpet-bot'],
    }),
  });
  assert.deepEqual(result.applied, []);
  assert.equal(sent.filter((call) => call.method === 'PATCH').length, 0);
});

test('sync never removes a human assignee, and never the owner login on an ordinary none', async () => {
  const { restFn } = recorder({ stage: 'Done', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'none' },
    ctx: ctx({ restFn, facts: { now: NOW_MS, stage: 'Done' }, assignees: ['human', 'KanopeeKa'] }),
  });
  assert.deepEqual(result.applied, []);
});

test('release-hold ends the owner hold: the owner login the engine set is removed', async () => {
  const { sent, restFn } = recorder({ stage: 'In progress', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'release-hold', by: 'human', from: 'paused', cause: 'released' },
    ctx: ctx({ restFn, facts: { now: NOW_MS, stage: 'In progress', blocked: '' }, assignees: ['human', 'KanopeeKa'] }),
  });
  assert.ok(result.applied.includes('unassign:owner-hold'));
  assert.deepEqual(sent.find((call) => call.method === 'PATCH' && call.body?.assignees).body, { assignees: ['human'] });
});

test('sync is dry-run safe: the calls are recorded, none is sent', async () => {
  const { sent, restFn } = recorder({ stage: 'Done', blocked: '', attempts: 0 });
  const result = await applyAction({
    action: { type: 'none' },
    ctx: ctx({ restFn, dryRun: true, facts: { now: NOW_MS, stage: 'Done' }, assignees: ['pawpet-bot'] }),
  });
  assert.deepEqual(result.applied, ['unassign:pool']);
  assert.deepEqual(sent, []);
  assert.ok(result.calls.some((call) => call.method === 'PATCH' && call.body?.assignees?.length === 0));
});

test('targetAssignees: humans kept, one pool holder, owner only when it holds', () => {
  const { targetAssignees } = require('./issue_pipeline_v2_apply');
  assert.deepEqual(targetAssignees(['human', 'pawpet-bot'], null, config), ['human']);
  assert.deepEqual(targetAssignees(['human'], 'pawpet-claude', config), ['human', 'pawpet-claude']);
  assert.deepEqual(targetAssignees(['human', 'pawpet-bot'], undefined, config), ['human', 'pawpet-bot']);
  assert.deepEqual(targetAssignees(['human', 'pawpet-bot'], 'KanopeeKa', config), ['human', 'KanopeeKa']);
});
// Every action case in apply has a fixture. A new `case` without one fails here, so it must also keep the
// assignee in step with expectedHolder (the check below runs for each fixture).
const FIXTURES = {
  none: { action: { type: 'none' }, stage: 'Done', facts: {} },
  'closeout-body': { action: { type: 'closeout-body' }, stage: 'In progress', facts: {} },
  'closeout-launch': { action: { type: 'closeout-launch', agent: 'pawpet-bot', closeoutScope: { pr: 1, mergeSha: 'a'.repeat(40) } }, stage: 'In progress', facts: {} },
  'request-spec': { action: { type: 'request-spec', agent: 'pawpet-bot' }, stage: 'To do', facts: { spec: { timedOut: [] } } },
  'request-review': { action: { type: 'request-review', agent: 'pawpet-bot', hash: 'h1' }, stage: 'In analysis', facts: { review: { timedOut: [] } } },
  reassign: { action: { type: 'reassign', stage: 'To do', agent: 'pawpet-bot', attempts: 1 }, stage: 'To do', facts: { spec: { commentId: 55, assignedTo: 'pawpet-bot', timedOut: [] } } },
  'wake-stage-agent': { action: { type: 'wake-stage-agent', agent: 'pawpet-bot' }, stage: 'To do', facts: { spec: { timedOut: [] } } },
  'ring-doorbell': { action: { type: 'ring-doorbell', agent: 'pawpet-bot', stage: 'To do' }, stage: 'To do', facts: { spec: { timedOut: [] } } },
  launch: { action: { type: 'launch', agent: 'pawpet-bot', method: 'PR', attempts: 0 }, stage: 'Ready', facts: {} },
  'launch-aat': { action: { type: 'launch-aat', agent: 'pawpet-bot', mergeSha: 'abc' }, stage: 'In Main', facts: {} },
  'aat-relaunch': { action: { type: 'aat-relaunch', agent: 'pawpet-bot', mergeSha: 'abc', reason: 'scope' }, stage: 'In Main', facts: {} },
  'aat-waive': { action: { type: 'aat-waive', acceptance: 'skipped', mergeSha: 'abc' }, stage: 'In Main', facts: {} },
  'aat-reset': { action: { type: 'aat-reset', mergeSha: 'abc' }, stage: 'In Main', facts: {} },
  'request-intent-review': { action: { type: 'request-intent-review', agent: 'pawpet-bot' }, stage: 'In Main', facts: {} },
  reopen: { action: { type: 'reopen', stage: 'In Main' }, stage: 'In Main', issue: { state: 'closed', state_reason: 'completed' }, facts: {} },
  resume: { action: { type: 'resume', agent: 'pawpet-bot', method: 'PR' }, stage: 'In progress', facts: { launch: { busy: false } } },
  'set-stage': { action: { type: 'set-stage', to: 'In analysis' }, stage: 'To do', facts: {} },
  'release-hold': { action: { type: 'release-hold', by: 'human', from: 'stalled', cause: 'released' }, stage: 'Ready', facts: {} },
  'set-blocked': { action: { type: 'set-blocked', reason: 'paused' }, stage: 'In progress', facts: {} },
};

test('every apply action case has a fixture, and each leaves the assignee equal to expectedHolder', async () => {
  const source = fs.readFileSync(path.join(__dirname, 'issue_pipeline_v2_apply.js'), 'utf8');
  const cases = [...source.matchAll(/^\s*case '([a-z-]+)'/gm)].map((match) => match[1]);
  assert.deepEqual(
    cases.filter((type) => !FIXTURES[type]),
    [],
    'every apply case needs a FIXTURES entry',
  );
  for (const [type, fixture] of Object.entries(FIXTURES)) {
    const { restFn } = recorder({ stage: fixture.stage, blocked: '', attempts: 0, issue: fixture.issue });
    const facts = { now: NOW_MS, stage: fixture.stage, ...fixture.facts };
    const context = ctx({ restFn, launchFn, facts, fields: allStageFields, assignees: ['human', 'pawpet-bot'], readCard: async () => ({ status: 'In Main' }) });
    const result = await applyAction({ action: fixture.action, ctx: context });
    const expected = expectedHolder(projectFacts(facts, fixture.action, result.applied, NOW_MS), config);
    if (expected === undefined) continue;
    const pool = context.assignees.filter((login) => login === 'pawpet-bot' || login === 'pawpet-claude');
    const want = expected === null || expected === 'KanopeeKa' ? [] : [expected];
    assert.deepEqual(pool, want, `${type}: final pool assignees must equal expectedHolder`);
  }
});

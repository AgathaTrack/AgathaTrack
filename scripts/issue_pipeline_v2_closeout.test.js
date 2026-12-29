'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLaunchAcked, buildLaunchRecord, buildLaunchPending, launchIssue } = require('./issue_pipeline_v2_launch');
const { buildDoneComment } = require('./pipeline_verdict');
const { loadConfig } = require('./issue_pipeline_v2_config');
const { deriveDeliveryFacts } = require('./issue_pipeline_v2_release');
const { loadCloseout, closeoutLaunchIssue } = require('./issue_pipeline_v2_closeout');
const { deliveryChecklist } = require('./lib/delivery_dod');
const { decide } = require('./issue_pipeline_v2_decide');
const { applyAction } = require('./issue_pipeline_v2_apply');

const config = loadConfig();
const bot = 'pawpet-bot';
const engine = config.engine.logins[0];
const number = 3130;
const sha = '1'.repeat(40);
const nextSha = '2'.repeat(40);
const headSha = '3'.repeat(40);
const baseTime = Date.parse('2026-12-21T01:00:00Z');
const minute = 60000;
const original = 'Summary stays.\n\n### Definition of Done\n- [ ] Code exists\n- [ ] Tests pass\n- [ ] <!-- dod:post-merge --> Deploy\n';
const hash = deliveryChecklist(original).hash;
const pull = { number: 3151, merged: true, base: 'main', mergeSha: sha, headSha, state: 'closed',
  mergedAt: new Date(baseTime + minute).toISOString(), updatedAt: new Date(baseTime + minute).toISOString() };
const launch = (nonce, extra = {}) => buildLaunchRecord({ agent: 'cursor-a', runId: `run-${nonce}`, nonce, ...extra });
const evidence = (merge = sha, status = 'met', rows = [{ text: 'Code exists', status: 'met', evidence: 'Found the code',
  reference: { kind: 'file', path: 'scripts/code.js' } }, { text: 'Tests pass', status, evidence: 'Checked the tests',
  reference: { kind: 'ci', id: 12 } }]) => ({ merge, rows });
const done = (nonce, attestation) => buildDoneComment({ agentId: 'cursor-a', nonce, value: 'complete', attestation });
let id = 0;
function note(body, login, min, edited = false) {
  return {
    id: ++id, body, user: { login },
    created_at: new Date(baseTime + min * minute).toISOString(),
    updated_at: new Date(baseTime + (min + Number(edited)) * minute).toISOString(),
  };
}

function scenario({ body = original, comments = [], prs = [pull], at = 5, launched = true, read } = {}) {
  const prior = launched ? [note(launch('a0'), engine, 0)] : [];
  const all = [...prior, ...comments];
  const issue = { number, body, labels: ['busy', 'ship-issue'] };
  const now = baseTime + at * minute;
  const facts = { mode: 'on', stage: 'In progress', onBoard: true, body, now,
    aatFieldsPresent: true, linkedPrs: prs, ...deriveDeliveryFacts({ issue, prs, comments: all, engineLogins: config.engine.logins, config }) };
  const restFn = read || (async (_method, path) => path.includes('/contents/')
    ? { type: 'file' } : { conclusion: 'success', head_sha: headSha });
  return loadCloseout({ facts, entry: { number, issue }, owner: 'o', repo: 'r', comments: all, config, now, io: { restFn } })
    .then((closeout) => ({ ...facts, closeout }));
}

const verifier = (nonce, min, mergeSha = sha, dodHash = hash) => note(
  launch(nonce, { purpose: 'closeout', closeout: { mergeSha, hash: dodHash, repair: false } }), engine, min,
);
const worker = (nonce, min) => note(
  launch(nonce, { closeout: { mergeSha: sha, hash, repair: true } }), engine, min,
);

const fields = {
  stage: { id: 1, options: ['In progress', 'In Main'] },
  blocked: { id: 2, options: ['decision', 'stalled'] },
  attempts: { id: 3, options: [] },
};

async function apply(action, facts, { body = facts.body, open = [], dryRun = false } = {}) {
  const writes = [], launches = [];
  const ctx = {
    owner: 'o', repo: 'r', issueNumber: number, config, facts, fields, assignees: [bot],
    dryRun, parsed: { stage: 'In progress', attempts: 0 },
    closeoutClient: { listOpenPullsStrict: async () => open },
    launchFn: async (args) => { launches.push(args); return { runId: 'new-run' }; },
    restFn: async (method, path, _token, data) => {
      if (method === 'GET') return path.includes('/pulls/')
        ? { merged: true, base: { ref: 'main' }, merge_commit_sha: facts.closeout.mergeSha, body: 'Refs #3130' }
        : { state: 'open', body, issue_field_values: [{ field_id: 1, single_select_option: { name: 'In progress' } }] };
      writes.push({ method, path, data });
      return { id: 7 };
    },
  };
  return { ...await applyAction({ ctx, action }), writes, launches };
}

test('verified worker exit with stale busy immediately reconciles and hands complete evidence to AAT', async () => {
  const exited = await scenario({ comments: [note(done('a0'), bot, 2)] });
  assert.equal(decide(exited, config).row, 'progress.closeout');
  const facts = await scenario({ comments: [note(done('a0', evidence()), bot, 2)] });
  const action = decide(facts, config);
  assert.equal(action.to, 'In Main');
  const result = await apply(action, facts);
  assert.match(result.writes.find(({ data }) => data?.body?.includes('Summary')).data.body, /\[x\] Code exists — evidence:/);
  assert.match(action.closeout.body, /\[x\] Tests pass.*CI #12/);
  assert.match(action.closeout.body, /\[ \] <!-- dod:post-merge --> Deploy/);
  assert.ok(result.applied.includes('comment:delivered'));
  assert.ok(result.applied.includes('labels:busy-removed'));
  assert.ok(result.applied.includes('fields:stage,attempts'));
  const aat = decide({ ...facts, stage: 'In Main', delivery: { ...facts.delivery, busy: false } }, config);
  assert.equal(aat.row, 'aat.launch');
  assert.equal(aat.mergeSha, sha);
});

test('one repair worker fixes the missing row on the same issue and the new merge is rechecked', async () => {
  const comments = [verifier('b1', 2), note(done('b1', evidence(sha, 'missing')), bot, 3)];
  const facts = await scenario({ comments });
  const action = decide(facts, config);
  assert.equal(action.row, 'progress.closeout-repair');
  const result = await apply(action, facts);
  assert.equal(result.launches.length, 1);
  assert.equal(result.launches[0].purpose, 'delivery');
  assert.equal(result.launches[0].relaunchReason, 'delivery-dod');
  assert.equal(result.launches[0].scopeRelaunchSha, sha);
  assert.match(action.closeout.body, /\[ \] Tests pass/);
  const started = [...comments, worker('b2', 4)];
  assert.equal(decide(await scenario({ body: action.closeout.body, comments: started }), config).reason, 'progress.closeout-working');
  assert.equal(decide(await scenario({ comments: [...started, note(done('b2'), bot, 5)] }), config).row, 'progress.closeout-repair-exhausted');
  const next = { ...pull, number: 3152, mergeSha: nextSha, mergedAt: new Date(baseTime + 6 * minute).toISOString() };
  const merged = [...started, note(done('b2'), bot, 7)];
  assert.equal(decide(await scenario({ comments: merged, prs: [pull, next], at: 8 }), config).mergeSha, nextSha);
  const verified = [...merged, verifier('b3', 8, nextSha), note(done('b3', evidence(nextSha)), bot, 9)];
  assert.equal(decide(await scenario({ comments: verified, prs: [pull, next], at: 10 }), config).to, 'In Main');
});

test('edited, stale, coauthored and unverifiable evidence never finishes delivery', async () => {
  for (const comment of [
    note(done('a0', evidence()), bot, 2, true),
    note(done('a0', evidence()), 'another-bot', 2),
    note(done('a0', evidence(nextSha)), bot, 2),
  ]) {
    assert.notEqual(decide(await scenario({ comments: [comment] }), config).to, 'In Main');
  }
  const bad = await scenario({
    comments: [verifier('ba', 2), note(done('ba', evidence()), bot, 3)],
    read: async (_method, path) => path.includes('/contents/') ? { type: 'file' } : { conclusion: 'success', head_sha: 'unrelated' },
  });
  assert.equal(decide(bad, config).row, 'progress.closeout');
  assert.equal(bad.closeout.results[1].status, 'inconclusive');
  const changed = await scenario({ body: original.replace('Tests pass', 'Integration tests pass'), comments: [note(done('a0', evidence()), bot, 2)] });
  assert.equal(decide(changed, config).row, 'progress.closeout');
  assert.equal(decide(await scenario(), config).reason, 'progress.closeout-wait');
});

test('a merge after the only launch closes out with no approval; hand-driven issues stay with finish-work (D-014)', async () => {
  const late = await scenario({ launched: false, comments: [note(launch('b0'), engine, 2)], at: 3000 });
  assert.equal(decide(late, config).row, 'progress.closeout');
  const hand = await scenario({ launched: false });
  assert.equal(hand.closeout, null);
});

test('a hold left by the removed close-out approval gate is released (D-014)', async () => {
  const facts = await scenario({ at: 200 });
  const held = { ...facts, blocked: 'stalled', holds: { hold: { row: 'progress.closeout-unauthorized' } } };
  const action = decide(held, config);
  assert.equal(action.type, 'release-hold');
  assert.equal(action.by, 'engine');
});

test('verification retries are bounded, and incomplete or empty DoD routes to an explicit hold', async () => {
  const comments = [];
  for (const [i, nonce] of ['c0', 'c1', 'c2'].entries()) {
    comments.push(verifier(nonce, i + 2), note(done(nonce, evidence(sha, 'inconclusive')), bot, i + 2));
  }
  const exhausted = decide(await scenario({ comments }), config);
  assert.equal(exhausted.reason, 'stalled');
  assert.equal(exhausted.row, 'progress.closeout-exhausted');
  assert.match(exhausted.detail.missing, /Tests pass/);
  assert.equal(decide(await scenario({ comments: [note(done('a0', evidence(sha, 'decision')), bot, 2)] }), config).reason, 'decision');
  assert.equal(decide(await scenario({ body: '### Definition of Done\n', comments: [note(done('a0'), bot, 2)] }), config).reason, 'decision');
  const pending = note(buildLaunchPending({ agent: 'cursor-a', purpose: 'closeout', closeout: { mergeSha: sha, hash, repair: false } }), engine, 2);
  assert.equal(decide(await scenario({ comments: [pending] }), config).reason, 'progress.closeout-working');
});

test('apply rechecks edited bodies and newly open linked PRs; dry run sends no writes', async () => {
  const facts = await scenario({ comments: [note(done('a0', evidence()), bot, 2)] });
  const action = decide(facts, config);
  assert.deepEqual((await apply(action, facts, { body: `${original}Edited concurrently` })).writes, []);
  assert.deepEqual((await apply(action, facts, { open: [{ body: 'Refs #3130' }] })).writes, []);
  assert.deepEqual((await apply(action, facts, { dryRun: true })).writes, []);
});

test('repair releases stale busy before normal delivery preflight and sees the updated checklist', async () => {
  const calls = [];
  const issue = { number, body: original, labels: ['busy', 'ship-issue'] };
  const repaired = closeoutLaunchIssue(issue, 'delivery-dod', 'Reconciled body');
  await launchIssue({
    owner: 'o', repo: 'r', issue: repaired, agent: 'cursor-a', method: 'PR', purpose: 'delivery',
    config, scopeRelaunchSha: sha, relaunchReason: 'delivery-dod', nonce: 'b2',
    deps: {
      lib: { setLabels: async (_owner, _repo, _number, add) => calls.push(add) },
      runners: { cursor: { launch: async ({ issue: snapshot }) => {
        assert.equal(snapshot.body, 'Reconciled body');
        return { runId: 'repair' };
      } } },
    },
  });
  assert.deepEqual(calls, [['busy']]);
  assert.deepEqual(issue.labels, ['busy', 'ship-issue']);
});

const evidenceMixed = (merge = sha) => ({
  merge,
  rows: [{ text: 'Code exists', status: 'inconclusive', evidence: 'Could not confirm',
    reference: { kind: 'file', path: 'scripts/code.js' } }, { text: 'Tests pass', status: 'missing',
    evidence: 'No tests yet' }],
});

test('missing plus inconclusive launches repair instead of burning verification budget (#3024)', async () => {
  const comments = [verifier('d1', 2), note(done('d1', evidenceMixed()), bot, 3)];
  const action = decide(await scenario({ comments }), config);
  assert.equal(action.row, 'progress.closeout-repair');
  assert.equal(action.type, 'closeout-launch');
});

test('missing plus inconclusive still repairs after three verification attempts on the same merge (#3024)', async () => {
  const comments = [];
  for (const [i, nonce] of ['d2', 'd3', 'd4'].entries()) {
    comments.push(verifier(nonce, i + 2), note(done(nonce, evidenceMixed()), bot, i + 2));
  }
  const action = decide(await scenario({ comments, at: 10 }), config);
  assert.equal(action.row, 'progress.closeout-repair');
  assert.notEqual(action.reason, 'stalled');
});

test('missing plus decision still routes to decision hold (#3024)', async () => {
  const rows = [{ text: 'Code exists', status: 'missing', evidence: 'Gap' }, { text: 'Tests pass',
    status: 'decision', evidence: 'Owner must choose' }];
  const attestation = { merge: sha, rows };
  const action = decide(await scenario({
    comments: [verifier('e1', 2), note(done('e1', attestation), bot, 3)],
  }), config);
  assert.equal(action.reason, 'decision');
  assert.equal(action.row, 'progress.closeout-decision');
});

test('inconclusive-only rows still exhaust verification budget (#3024)', async () => {
  const onlyInconclusive = (merge = sha) => ({
    merge,
    rows: [{ text: 'Code exists', status: 'met', evidence: 'ok',
      reference: { kind: 'file', path: 'scripts/code.js' } }, { text: 'Tests pass', status: 'inconclusive',
      evidence: 'unclear' }],
  });
  const comments = [];
  for (const [i, nonce] of ['f0', 'f1', 'f2'].entries()) {
    comments.push(verifier(nonce, i + 2), note(done(nonce, onlyInconclusive()), bot, i + 2));
  }
  const exhausted = decide(await scenario({ comments }), config);
  assert.equal(exhausted.row, 'progress.closeout-exhausted');
});

test('delivery-dod repair task names inconclusive measurement work (#3024)', () => {
  const { buildRunTask } = require('./issue_pipeline_v2_run_task');
  const { METHOD_PROMPTS } = require('./issue_pipeline_v2_launch');
  const task = buildRunTask({
    prompts: { METHOD_PROMPTS },
    stage: 'In progress',
    method: 'PR',
    number: 3024,
    purpose: 'delivery',
    scopeRelaunchSha: sha,
    relaunchReason: 'delivery-dod',
  });
  assert.match(task, /tests or measurements needed for rows it found inconclusive/);
});

test('a handed-off run leaves stale busy: close-out waits closeoutHours, not stalledInactivityHours (#3136)', async () => {
  // #3136: the run hands off before the owner merges by hand, then posts an ignored second `complete`.
  // The engine's `launch-acked` receipt follows the launch, as in production; it is not a newer worker.
  const acked = note(buildLaunchAcked({ runId: 'run-a0' }), engine, 0.2);
  const handoff = note(buildDoneComment({ agentId: 'cursor-a', nonce: 'a0', value: 'handoff' }), bot, 0.5);
  const comments = [acked, handoff, note(done('a0'), bot, 1.5)];
  const quiet = (config.limits.closeoutHours ?? 2) * 60;
  const ready = await scenario({ comments, at: 1.5 + quiet });
  assert.equal(ready.delivery.busy, true);
  assert.equal(ready.closeout.workerExited, false, 'only the first verdict of the run counts');
  assert.equal(ready.closeout.workerHandedOff, true);
  const action = decide(ready, config);
  assert.equal(action.type, 'closeout-launch');
  assert.equal(action.row, 'progress.closeout');
  // Control: the same handoff and merge, under closeoutHours quiet, still waits.
  assert.equal(decide(await scenario({ comments, at: quiet - 10 }), config).reason, 'progress.closeout-wait');
  // A run with no exit keeps busy live: the stalled window still applies.
  assert.equal(decide(await scenario({ at: 1 + quiet }), config).reason, 'progress.closeout-wait');
  // A newer worker launch still pending after the handoff is a live run.
  const pending = note(buildLaunchPending({ agent: 'cursor-a', purpose: 'babysit' }), engine, 2);
  const live = await scenario({ comments: [...comments, pending], at: 2 + quiet });
  assert.equal(live.closeout.workerHandedOff, false);
  assert.equal(decide(live, config).reason, 'progress.closeout-wait');
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../issue_pipeline_v2_config');
const { buildLaunchRecord } = require('../issue_pipeline_v2_launch');
const { buildDeliveredComment } = require('./github_issue_workflow_markers');
const { deriveDeliveryFacts } = require('../issue_pipeline_v2_release');
const { loadCloseout } = require('../issue_pipeline_v2_closeout');
const { decide } = require('../issue_pipeline_v2_decide');
const config = loadConfig();
const ENGINE = config.engine.logins;
const BOT = 'pawpet-bot';
const MERGE_SHA = 'b'.repeat(40);
const BASE = Date.parse('2026-12-20T00:00:00Z');
const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();
let nid = 0;
const note = (login, ms, body, updatedMs = ms) => ({
  id: ++nid,
  user: { login },
  created_at: iso(ms),
  updated_at: iso(updatedMs),
  body,
});

const DOD = `Summary\n\n### Definition of Done\n- [x] Code\n- [x] Tests\n`;

test('issue 3136 sequence: acceptance relaunch plus unlabelled worker merge reaches close-out launch', async () => {
  const launchAt = BASE;
  const deliveredAt = BASE + 30 * MIN;
  const mergeAt = BASE + 60 * MIN;
  const failAt = BASE + 70 * MIN;
  const relaunchFailAt = BASE + 80 * MIN;
  const relaunchOkAt = BASE + 90 * MIN;
  const fixMergeAt = BASE + 120 * MIN;
  const watchdogAt = BASE + 100 * MIN;

  const comments = [
    note(ENGINE[0], launchAt, buildLaunchRecord({ runId: 'run-d0', agent: 'cursor-a', purpose: 'delivery' })),
    note(ENGINE[0], deliveredAt, buildDeliveredComment(3156, 'First delivery')),
    note(ENGINE[0], failAt, '<!-- v2:aat-state acceptance=Failed reason=implementation -->'),
    note(
      ENGINE[0],
      relaunchFailAt,
      '<!-- v2:aat-relaunch merge=' + MERGE_SHA + ' reason=implementation agent=cursor-a failed=1 -->',
    ),
    note(
      ENGINE[0],
      relaunchOkAt,
      '<!-- v2:aat-relaunch merge=' +
        MERGE_SHA +
        ' reason=implementation agent=cursor-a run=run-r1 cursor_agent=bc-r1 -->',
      relaunchOkAt + 5 * MIN,
    ),
    note('pawpet-claude', watchdogAt, '<!-- busy-watchdog -->\nWatchdog ping'),
  ];
  const prs = [
    {
      number: 3156,
      merged: true,
      base: 'main',
      mergeSha: 'a'.repeat(40),
      headSha: 'c'.repeat(40),
      state: 'closed',
      mergedAt: iso(mergeAt),
      updatedAt: iso(mergeAt),
      author: BOT,
      autoBabysit: true,
    },
    {
      number: 3200,
      merged: true,
      base: 'main',
      mergeSha: MERGE_SHA,
      headSha: 'd'.repeat(40),
      state: 'closed',
      mergedAt: iso(fixMergeAt),
      updatedAt: iso(fixMergeAt),
      author: BOT,
      autoBabysit: false,
    },
  ];

  const issue = { body: DOD, labels: [{ name: 'busy' }, { name: 'ship-issue' }] };
  const { delivery } = deriveDeliveryFacts({ issue, prs, comments, engineLogins: ENGINE, config });
  assert.equal(delivery.lastActivityAt, fixMergeAt, 'busy-watchdog must not reset activity');

  const now = fixMergeAt + (config.limits.closeoutHours ?? 2) * 60 * MIN + MIN;
  const restFn = async (_method, path) =>
    path.includes('/contents/') ? { type: 'file' } : { conclusion: 'success', head_sha: prs[1].headSha };
  const closeout = await loadCloseout({
    facts: { delivery: { ...delivery, mergedIntoMain: 2, openLinkedPrs: 0 }, linkedPrs: prs },
    entry: { number: 3136, issue },
    owner: 'o',
    repo: 'r',
    comments,
    config,
    now,
    io: { restFn },
  });
  const facts = {
    mode: 'on',
    stage: 'In progress',
    onBoard: true,
    body: DOD,
    now,
    aatFieldsPresent: true,
    linkedPrs: prs,
    closeout,
    holds: {},
    blocked: '',
    ...deriveDeliveryFacts({ issue, prs, comments, engineLogins: ENGINE, config }),
  };
  const action = decide(facts, config);
  assert.equal(action.type, 'closeout-launch', action.reason || action.row);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLaunchRecord, parseLaunchComment } = require('./issue_pipeline_v2_launch');

test('launch records carry cursor_agent separately from run and agent, and old records still parse (#2905)', () => {
  const body = buildLaunchRecord({ runId: 'run-1', agent: 'cursor-a', purpose: 'resume', cursorAgentId: 'bc-abc' });
  assert.match(body, /run=run-1 agent=cursor-a purpose=resume cursor_agent=bc-abc -->/);
  const parsed = parseLaunchComment({ body, created_at: '2026-12-09T00:00:00Z' });
  assert.equal(parsed.runId, 'run-1');
  assert.equal(parsed.agent, 'cursor-a');
  assert.equal(parsed.cursorAgentId, 'bc-abc');
  const old = parseLaunchComment({ body: '<!-- v2:launch run=r2 agent=cursor-a -->', created_at: '2026-12-09T00:00:00Z' });
  assert.equal(old.runId, 'r2');
  assert.equal(old.cursorAgentId, null);
});

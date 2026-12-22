import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifyChangedPaths,
  stepsForChangedContext,
} from './prepush-routing.mjs';

test('toolingWorkflowOnly for workflow and scripts/ci only', () => {
  const ctx = classifyChangedPaths([
    '.github/workflows/ci.yml',
    'scripts/ci/ci-scope-lib.sh',
  ]);
  assert.equal(ctx.toolingWorkflowOnly, true);
  assert.equal(ctx.unknown, false);
  const steps = stepsForChangedContext(ctx);
  assert.ok(steps.length < 40);
  assert.ok(steps.some((s) => s.id === 'assert-ci-gate'));
  assert.ok(!steps.some((s) => s.id === 'occurrence-writes'));
});

test('server touch includes occurrence guard', () => {
  const ctx = classifyChangedPaths(['server/lib/care/foo.js']);
  assert.equal(ctx.hasServer, true);
  const steps = stepsForChangedContext(ctx);
  assert.ok(steps.some((s) => s.id === 'occurrence-writes'));
});

test('unknown path fails closed to full core (exit 2 from runner)', () => {
  const ctx = classifyChangedPaths(['shared/legacy-widget.js']);
  assert.equal(ctx.unknown, true);
});

test('scripts/lib/pipeline helper classifies as pipeline touch', () => {
  const ctx = classifyChangedPaths(['scripts/lib/pipeline_busy_activity.js']);
  assert.equal(ctx.hasPipeline, true);
});

test('flutter care_item changes include care-item boundary gate', () => {
  const ctx = classifyChangedPaths(['flutter_app/lib/features/care_item/domain/foo.dart']);
  assert.equal(ctx.hasFlutter, true);
  const steps = stepsForChangedContext(ctx);
  assert.ok(steps.some((s) => s.id === 'care-item-boundary'));
});

test('mixed flutter and scripts runs both tag sets', () => {
  const ctx = classifyChangedPaths([
    'flutter_app/lib/main.dart',
    'scripts/foo.js',
  ]);
  assert.equal(ctx.unknown, false);
  const steps = stepsForChangedContext(ctx);
  assert.ok(steps.some((s) => s.id === 'feature-imports'));
  assert.ok(steps.some((s) => s.id === 'prepush-parity'));
});
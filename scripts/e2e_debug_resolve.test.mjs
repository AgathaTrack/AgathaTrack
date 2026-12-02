#!/usr/bin/env node
/**
 * Tests for e2e_debug_resolve.mjs
 */
import assert from 'node:assert/strict';
import { chooseRemedialBranch, computeTargetShards } from './e2e_debug_resolve.mjs';

{
  const target = computeTargetShards([3], [{ index: 12, risk: 'high' }], ['docs/readme.md']);
  assert.deepEqual(target, [3, 12]);
}

{
  const target = computeTargetShards([], [{ index: 5, risk: 'medium' }, { index: 2, risk: 'low' }], [
    'e2e/playwright/support/flutter.ts',
  ]);
  assert.deepEqual(target, [2, 5]);
}

{
  const target = computeTargetShards([], [{ index: 5, risk: 'low' }], ['docs/readme.md']);
  assert.deepEqual(target, []);
}

{
  const target = computeTargetShards([10, 3], [{ index: 3, risk: 'high' }], []);
  assert.deepEqual(target, [3, 10]);
}

// An open remedial PR is the branch to join, not a fresh branch for the new head SHA.
{
  const choice = chooseRemedialBranch({
    defaultBranch: 'cursor/preuat-fix-3a3521bd-6bba',
    openRemedialPrs: [{ number: 2900, headRefName: 'cursor/preuat-fix-3a3521bd-ac0c' }],
  });
  assert.equal(choice.branch, 'cursor/preuat-fix-3a3521bd-ac0c');
  assert.equal(choice.source, 'open_remedial_pr');
  assert.equal(choice.warning, null);
}

// No open remedial PR: a new wave gets the default branch.
{
  const choice = chooseRemedialBranch({
    defaultBranch: 'cursor/preuat-fix-3a3521bd-6bba',
    openRemedialPrs: [],
  });
  assert.equal(choice.branch, 'cursor/preuat-fix-3a3521bd-6bba');
  assert.equal(choice.source, 'new_wave');
}

// More than one open remedial PR is reported, not silently picked.
{
  const choice = chooseRemedialBranch({
    defaultBranch: 'cursor/preuat-fix-3a3521bd-6bba',
    openRemedialPrs: [
      { number: 2900, headRefName: 'cursor/preuat-fix-3a3521bd-ac0c' },
      { number: 2901, headRefName: 'cursor/e2e-debug-solo-remedial-6030' },
    ],
  });
  assert.match(choice.warning, /multiple open remedial PRs: 2900, 2901/);
}

console.log('e2e_debug_resolve tests passed');

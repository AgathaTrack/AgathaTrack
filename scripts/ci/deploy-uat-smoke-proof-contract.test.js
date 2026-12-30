#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const workflowPath = path.join(__dirname, '../../.github/workflows/deploy-uat.yml');

test('deploy-uat smoke job: proof gate always runs from deploy outputs before health', () => {
  const yaml = fs.readFileSync(workflowPath, 'utf8');
  const smokeStart = yaml.indexOf('  smoke:');
  assert.ok(smokeStart >= 0, 'smoke job missing');
  const smokeSection = yaml.slice(smokeStart, yaml.indexOf('  # Aggregate status', smokeStart));

  assert.doesNotMatch(smokeSection, /assert_pre_smoke_proof[\s\S]*vars\.UAT_SSH_ENABLED/);
  assert.doesNotMatch(smokeSection, /Require UAT SSH deploy proofs[\s\S]*if: vars\.UAT_SSH_ENABLED/);

  const proofIdx = smokeSection.indexOf('id: assert_pre_smoke_proof');
  const healthIdx = smokeSection.indexOf('id: health');
  assert.ok(proofIdx >= 0 && healthIdx >= 0, 'proof or health step id missing');
  assert.ok(proofIdx < healthIdx, 'proof step must precede health step');

  assert.match(smokeSection, /PRE_SMOKE_OK: \$\{\{ needs\.deploy\.outputs\.pre_smoke_ok \}\}/);
  assert.match(smokeSection, /SSH_PROOFS_OK: \$\{\{ needs\.deploy\.outputs\.ssh_proofs_ok \}\}/);
  assert.match(smokeSection, /assert-uat-pre-smoke-proof\.sh/);
  assert.match(smokeSection, /PROOF_OUTCOME: \$\{\{ steps\.assert_pre_smoke_proof\.outcome \}\}/);
});
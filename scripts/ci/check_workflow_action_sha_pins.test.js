'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');
const { findUnpinnedUses, parseActionRef, isLocalAction } = require('./check_workflow_action_sha_pins');

describe('parseActionRef', () => {
  it('accepts a 40-char SHA', () => {
    const sha = 'fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09';
    assert.equal(parseActionRef(`actions/checkout@${sha}`).ok, true);
  });

  it('rejects floating tags', () => {
    assert.equal(parseActionRef('actions/checkout@v5').ok, false);
  });
});

describe('isLocalAction', () => {
  it('skips composite and reusable workflow paths', () => {
    assert.equal(isLocalAction('./.github/actions/setup-flutter'), true);
    assert.equal(isLocalAction('./.github/workflows/_reusable-test.yml'), true);
  });
});

describe('findUnpinnedUses', () => {
  it('flags tag pins and accepts SHA pins', () => {
    const yaml = `
jobs:
  x:
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5
      - uses: ./.github/actions/local
`;
    const hits = findUnpinnedUses(yaml, 'sample.yml');
    assert.equal(hits.length, 1);
    assert.match(hits[0].uses, /checkout@v5/);
  });
});

describe('integration', () => {
  it('passes on the repo consumer workflows', () => {
    const script = path.join(__dirname, 'check_workflow_action_sha_pins.js');
    const result = spawnSync(process.execPath, [script], { stdio: 'pipe', encoding: 'utf8' });
    assert.equal(
      result.status,
      0,
      () => `${result.stdout}\n${result.stderr}`,
    );
  });
});
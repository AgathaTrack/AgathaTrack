'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { filterIdleArchiveCandidates } = require('./cursor_archive_idle_agents_lib');

describe('filterIdleArchiveCandidates', () => {
  it('keeps idle AgathaTrack agents and drops running/archived', () => {
    const rows = [
      { id: 'bc-a', status: 'IDLE', repoUrl: 'https://github.com/AgathaTrack/AgathaTrack' },
      { id: 'bc-b', status: 'RUNNING', repoUrl: 'https://github.com/AgathaTrack/AgathaTrack' },
      { id: 'bc-c', status: 'IDLE', repoUrl: 'https://github.com/other/other' },
      { id: 'bc-d', status: 'ERROR', repoUrl: 'github.com/AgathaTrack/AgathaTrack' },
      { id: 'bc-e', status: 'IDLE', archived: true, repoUrl: 'https://github.com/AgathaTrack/AgathaTrack' },
    ];
    const out = filterIdleArchiveCandidates(rows, { excludeBcId: 'bc-a' });
    assert.deepEqual(
      out.map((r) => r.id),
      ['bc-d'],
    );
  });
});
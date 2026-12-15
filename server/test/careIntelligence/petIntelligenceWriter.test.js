import { v4 as uuidv4 } from 'uuid';

import {
  petIntelligenceAdvisoryKey,
  recordEvaluationFailure,
  recordEvaluationSuccess,
  withPetIntelligenceWriter,
} from '../../lib/careIntelligence/petIntelligenceLock.js';

function fakeClient(log, { petRow = { id: 'p' } } = {}) {
  return {
    query: async (sql, params) => {
      log.push({ sql, params });
      if (sql.includes('FROM pets')) return { rows: petRow ? [petRow] : [] };
      return { rows: [], command: sql.trim().split(' ')[0] };
    },
    release: () => log.push({ release: true }),
  };
}

function fakePool(log, client) {
  return { connect: async () => client, totalCount: 1, query: async () => ({ rows: [] }) };
}

describe('withPetIntelligenceWriter', () => {
  it('takes the advisory lock before the pet row lock, inside one transaction', async () => {
    const log = [];
    const client = fakeClient(log);
    const petId = uuidv4();
    await withPetIntelligenceWriter(fakePool(log, client), petId, async () => 'ok');
    const sqls = log.filter((e) => e.sql).map((e) => e.sql);
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls[1]).toMatch(/pg_advisory_xact_lock/);
    expect(log.find((e) => e.sql?.includes('pg_advisory_xact_lock')).params).toEqual([petIntelligenceAdvisoryKey(petId)]);
    expect(sqls[2]).toMatch(/FROM pets .* FOR UPDATE/);
    expect(sqls[sqls.length - 1]).toBe('COMMIT');
    expect(log[log.length - 1]).toEqual({ release: true });
  });

  it('rolls back and rethrows when fn fails, and releases the client', async () => {
    const log = [];
    const client = fakeClient(log);
    await expect(withPetIntelligenceWriter(fakePool(log, client), uuidv4(), async () => {
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect(log.some((e) => e.sql === 'ROLLBACK')).toBe(true);
    expect(log.some((e) => e.sql === 'COMMIT')).toBe(false);
    expect(log[log.length - 1]).toEqual({ release: true });
  });

  it('issues no nested BEGIN when given an already checked-out client', async () => {
    const log = [];
    const client = fakeClient(log);
    await withPetIntelligenceWriter(client, uuidv4(), async () => 'ok');
    expect(log.some((e) => e.sql === 'BEGIN')).toBe(false);
    expect(log.some((e) => e.sql?.includes('pg_advisory_xact_lock'))).toBe(true);
  });

  it('returns null pet and skips fn when the pet is missing', async () => {
    const log = [];
    const client = fakeClient(log, { petRow: null });
    let called = false;
    const out = await withPetIntelligenceWriter(client, uuidv4(), async () => { called = true; });
    expect(out).toEqual({ pet: null, result: null });
    expect(called).toBe(false);
  });
});

describe('evaluation freshness recording', () => {
  it('success advances evaluated_at via upsert', async () => {
    const calls = [];
    const db = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; } };
    await recordEvaluationSuccess(db, 'pet', 'rhythm', { engineVersion: 'v1', outcomeDigest: 'abc' });
    expect(calls[0].sql).toMatch(/evaluated_at = NOW\(\)/);
    expect(calls[0].params).toEqual(['pet', 'rhythm', 'v1', 'abc']);
  });

  it('failure never writes evaluated_at and sanitises the error code', async () => {
    const calls = [];
    const db = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; } };
    await recordEvaluationFailure(db, 'pet', 'welfare', 'timeout');
    await recordEvaluationFailure(db, 'pet', 'welfare', 'Bad Code with PII 123');
    expect(calls[0].sql).not.toMatch(/evaluated_at\s*=/);
    expect(calls[0].sql).not.toMatch(/INSERT INTO intelligence_evaluations[\s\S]*evaluated_at,/);
    expect(calls[0].params[2]).toBe('timeout');
    expect(calls[1].params[2]).toBe('unknown');
  });
});

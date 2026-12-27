import { v4 as uuidv4 } from 'uuid';

import {
  careFamilyAdvisoryKey,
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

  it('acquires sorted family advisory locks after ci:<pet> and before the pet row (FR-01)', async () => {
    const log = [];
    const client = fakeClient(log);
    const petId = uuidv4();
    await withPetIntelligenceWriter(
      fakePool(log, client),
      petId,
      async () => 'ok',
      { families: ['welfare', 'rhythm'] },
    );
    const locks = log
      .filter((e) => e.sql?.includes('pg_advisory_xact_lock'))
      .map((e) => e.params[0]);
    expect(locks).toEqual([
      petIntelligenceAdvisoryKey(petId),
      careFamilyAdvisoryKey(petId, 'rhythm'),
      careFamilyAdvisoryKey(petId, 'welfare'),
    ]);
    const rowIdx = log.findIndex((e) => e.sql?.includes('FROM pets') && e.sql.includes('FOR UPDATE'));
    const lastFamilyIdx = log.findIndex((e) => e.params?.[0] === careFamilyAdvisoryKey(petId, 'welfare'));
    expect(rowIdx).toBeGreaterThan(lastFamilyIdx);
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

  it('throws INTELLIGENCE_LOCK_TIMEOUT when pet row lock cannot be acquired in time', async () => {
    const client = {
      query: async (sql) => {
        if (sql.includes('FOR UPDATE')) {
          const err = new Error('lock timeout');
          err.code = '55P03';
          throw err;
        }
        if (sql.includes('pg_advisory_xact_lock')) return { rows: [{}] };
        return { rows: [{ id: 'pet' }], command: sql.trim().split(' ')[0] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client, totalCount: 1 };
    await expect(
      withPetIntelligenceWriter(pool, uuidv4(), async () => 'ok', { lockTimeoutMs: 5 }),
    ).rejects.toMatchObject({ code: 'INTELLIGENCE_LOCK_TIMEOUT' });
  });

  it('throws INTELLIGENCE_LOCK_TIMEOUT when advisory lock cannot be acquired in time', async () => {
    const client = {
      query: async (sql) => {
        if (sql.includes('pg_advisory_xact_lock')) {
          const err = new Error('lock timeout');
          err.code = '55P03';
          throw err;
        }
        return { rows: [], command: sql.trim().split(' ')[0] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client, totalCount: 1 };
    await expect(
      withPetIntelligenceWriter(pool, uuidv4(), async () => 'ok', { lockTimeoutMs: 5 }),
    ).rejects.toMatchObject({ code: 'INTELLIGENCE_LOCK_TIMEOUT' });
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

  it('failure runs under the per-pet lock, never writes evaluated_at, and guards against stale overwrites', async () => {
    const log = [];
    const client = {
      query: async (sql, params) => { log.push({ sql, params }); return { rows: [], command: sql.trim().split(' ')[0] }; },
      release: () => {},
    };
    const pool = { connect: async () => client, totalCount: 1 };
    await recordEvaluationFailure(pool, 'pet', 'welfare', 'timeout', { attemptStartedAt: new Date() });
    await recordEvaluationFailure(pool, 'pet', 'welfare', 'chest_pain', { attemptStartedAt: new Date() });
    const upserts = log.filter((e) => e.sql.includes('INSERT INTO intelligence_evaluations'));
    const lockIdx = log.findIndex((e) => e.sql.includes('pg_advisory_xact_lock'));
    const upsertIdx = log.findIndex((e) => e.sql.includes('INSERT INTO intelligence_evaluations'));
    expect(lockIdx).toBeGreaterThan(-1);
    expect(lockIdx).toBeLessThan(upsertIdx);
    expect(upserts[0].sql).not.toMatch(/evaluated_at\s*=/);
    expect(upserts[0].sql).toMatch(/WHERE intelligence_evaluations\.evaluated_at IS NULL/);
    expect(upserts[0].params[2]).toBe('timeout');
    expect(upserts[1].params[2]).toBe('unknown');
  });

  it('refuses to record failures on a transaction client', async () => {
    const client = { query: async () => ({ rows: [] }), release: () => {} };
    await expect(recordEvaluationFailure(client, 'pet', 'welfare', 'timeout', { attemptStartedAt: new Date() }))
      .rejects.toThrow(/requires the pool/);
  });

  it('requires attemptStartedAt', async () => {
    const pool = { connect: async () => ({}), totalCount: 1 };
    await expect(recordEvaluationFailure(pool, 'pet', 'welfare', 'timeout', {}))
      .rejects.toThrow(/attemptStartedAt/);
  });
});

describe('runWithLockedPet (01C slice 2)', () => {
  it('delegates to the advisory-first writer so the pet row lock never comes first', async () => {
    const { runWithLockedPet, careFamilyAdvisoryKey } = await import('../../lib/careIntelligence/petIntelligenceLock.js');
    const log = [];
    const petId = uuidv4();
    const client = {
      query: async (sql, params) => {
        log.push({ sql, params });
        if (sql.includes('FROM pets')) return { rows: [{ id: 'p' }] };
        return { rows: [], command: sql.trim().split(' ')[0] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client, totalCount: 1 };
    const out = await runWithLockedPet(pool, petId, async () => 'ok');
    const advisoryIdx = log.findIndex((e) => e.sql.includes('pg_advisory_xact_lock'));
    const rowIdx = log.findIndex((e) => e.sql.includes('FROM pets') && e.sql.includes('FOR UPDATE'));
    expect(advisoryIdx).toBeGreaterThan(-1);
    expect(advisoryIdx).toBeLessThan(rowIdx);
    const familyLocks = log
      .filter((e) => e.params?.[0]?.startsWith('care-family:'))
      .map((e) => e.params[0]);
    expect(familyLocks).toEqual([
      careFamilyAdvisoryKey(petId, 'rhythm'),
      careFamilyAdvisoryKey(petId, 'safeguard'),
      careFamilyAdvisoryKey(petId, 'welfare'),
    ]);
    expect(out.result).toBe('ok');
  });
});

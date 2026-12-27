import { v4 as uuidv4 } from 'uuid';

import {
  ensureFresh,
  IntelligenceUnavailableError,
} from '../../lib/careIntelligence/ensureFresh.js';
import { EVALUATION_FAMILIES } from '../../lib/careIntelligence/evaluationFamily.js';
import {
  resetReconciliationMetricsForTests,
  snapshotReconciliationMetrics,
} from '../../lib/careIntelligence/reconciliationMetrics.js';

function fakePool({ petId, log }) {
  const pet = { id: petId, species: 'dog', date_of_birth: new Date('2020-01-01') };
  const client = {
    query: async (sql, params) => {
      const text = String(sql).trim();
      log.push({ text, params });
      if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') {
        return { rows: [], command: text };
      }
      if (text.includes('FROM pets')) return { rows: [pet] };
      if (text.includes('intelligence_evaluations')) return { rows: [] };
      if (text.includes('SET LOCAL lock_timeout') || text.includes('SET LOCAL statement_timeout')) return { rows: [] };
      if (text.includes('pg_advisory')) return { rows: [{}] };
      return { rows: [] };
    },
    release: () => {},
  };
  return {
    connect: async () => client,
    totalCount: 1,
    query: async (sql, params) => {
      log.push({ channel: 'pool', text: String(sql), params });
      return { rows: [] };
    },
  };
}

describe('ensureFresh GET budget (01C)', () => {
  beforeEach(() => {
    resetReconciliationMetricsForTests();
  });

  it('does not commit evaluation success when the reconcile budget expires first', async () => {
    const log = [];
    const petId = uuidv4();
    const pool = fakePool({ petId, log });
    let resolveReconcile;
    const reconcileGate = new Promise((resolve) => {
      resolveReconcile = resolve;
    });

    const pending = ensureFresh(pool, petId, EVALUATION_FAMILIES.RHYTHM, {
      budgetMs: 20,
      reconcile: async () => {
        await reconcileGate;
        return ['done'];
      },
      readStored: async () => [],
    });

    await expect(pending).rejects.toBeInstanceOf(IntelligenceUnavailableError);
    expect(snapshotReconciliationMetrics().timeouts).toBe(1);

    resolveReconcile();
    await new Promise((r) => setTimeout(r, 50));
    expect(log.some((e) => e.text === 'ROLLBACK')).toBe(true);
    expect(log.some((e) => e.text?.includes('evaluated_at = NOW()'))).toBe(false);
  });
});
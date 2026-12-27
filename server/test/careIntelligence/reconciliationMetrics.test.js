import {
  recordFailure,
  recordReconcile,
  recordTimeout,
  recordWithdrawal,
  resetReconciliationMetricsForTests,
  snapshotReconciliationMetrics,
} from '../../lib/careIntelligence/reconciliationMetrics.js';

describe('reconciliationMetrics (01C)', () => {
  beforeEach(() => {
    resetReconciliationMetricsForTests();
  });

  it('increments scoped counters without identifiers', () => {
    recordReconcile({ family: 'rhythm' });
    recordWithdrawal({ family: 'welfare' });
    recordFailure();
    recordTimeout();
    expect(snapshotReconciliationMetrics()).toEqual({
      reconciles: 1,
      withdrawals: 1,
      failures: 1,
      lagMsTotal: 0,
      lagSamples: 0,
      contention: 0,
      timeouts: 1,
    });
  });
});
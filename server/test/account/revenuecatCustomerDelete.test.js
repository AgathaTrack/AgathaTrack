import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { runRevenuecatCustomerDeleteJob } from '../../lib/jobs/handlers/revenuecatCustomerDelete.js';
import * as revenuecatServer from '../../lib/revenuecatServer.js';

describe('revenuecat_customer_delete handler', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('maps not_configured to succeeded job outcome', async () => {
    jest.spyOn(revenuecatServer, 'deleteRevenueCatCustomerForJob').mockResolvedValue({
      kind: 'not_configured',
    });
    const outcome = await runRevenuecatCustomerDeleteJob({ app_user_id: 'user-1' });
    expect(outcome.retryable).toBe(false);
    expect(outcome.subscriptionOutcome).toBe('not_configured');
  });

  it('maps retryable provider errors', async () => {
    jest.spyOn(revenuecatServer, 'deleteRevenueCatCustomerForJob').mockResolvedValue({
      kind: 'retryable',
      message: 'HTTP 503',
    });
    const outcome = await runRevenuecatCustomerDeleteJob({ app_user_id: 'user-1' });
    expect(outcome.retryable).toBe(true);
  });

  it('maps succeeded responses', async () => {
    jest.spyOn(revenuecatServer, 'deleteRevenueCatCustomerForJob').mockResolvedValue({
      kind: 'succeeded',
    });
    const outcome = await runRevenuecatCustomerDeleteJob({ app_user_id: 'user-1' });
    expect(outcome.retryable).toBe(false);
    expect(outcome.message).toBeUndefined();
  });

  it('rejects missing app_user_id', async () => {
    const outcome = await runRevenuecatCustomerDeleteJob({});
    expect(outcome.retryable).toBe(false);
    expect(outcome.message).toBe('missing app_user_id');
  });
});
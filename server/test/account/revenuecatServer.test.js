import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const ENV_KEY = 'REVENUECAT_SECRET_API_KEY';

describe('deleteRevenueCatCustomerForJob', () => {
  const originalFetch = global.fetch;
  let previousKey;

  beforeEach(() => {
    previousKey = process.env[ENV_KEY];
    jest.resetModules();
  });

  afterEach(() => {
    if (previousKey === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = previousKey;
    }
    global.fetch = originalFetch;
    jest.resetModules();
  });

  async function loadDeleteFn() {
    const mod = await import('../../lib/revenuecatServer.js');
    return mod.deleteRevenueCatCustomerForJob;
  }

  it('returns not_configured when secret key is unset', async () => {
    delete process.env[ENV_KEY];
    const deleteRevenueCatCustomerForJob = await loadDeleteFn();
    const outcome = await deleteRevenueCatCustomerForJob('uuid-1');
    expect(outcome.kind).toBe('not_configured');
  });

  it('treats HTTP 200 as succeeded', async () => {
    process.env[ENV_KEY] = 'sk_test';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    const deleteRevenueCatCustomerForJob = await loadDeleteFn();
    const outcome = await deleteRevenueCatCustomerForJob('uuid-1');
    expect(outcome.kind).toBe('succeeded');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.revenuecat.com/v1/subscribers/uuid-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('treats HTTP 404 as succeeded', async () => {
    process.env[ENV_KEY] = 'sk_test';
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404 });
    const deleteRevenueCatCustomerForJob = await loadDeleteFn();
    const outcome = await deleteRevenueCatCustomerForJob('uuid-1');
    expect(outcome.kind).toBe('succeeded');
  });

  it('maps HTTP 503 to retryable', async () => {
    process.env[ENV_KEY] = 'sk_test';
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'unavailable',
    });
    const deleteRevenueCatCustomerForJob = await loadDeleteFn();
    const outcome = await deleteRevenueCatCustomerForJob('uuid-1');
    expect(outcome.kind).toBe('retryable');
  });
});
import { test, expect } from '@playwright/test';

import { enableFlutterAccessibility } from '../support/flutter';

/**
 * PR ci-canary contract: shared helper must not hang when called before any app navigation.
 * Runs in ci-canary only; excluded from Pre-UAT shards and PR affected legs (NON_SHARD_SPECS).
 */
test.describe('Flutter helper canary', () => {
  test('@smoke-ci @smoke-uat @P0 enableFlutterAccessibility returns immediately on about:blank', async ({
    page,
  }) => {
    test.setTimeout(5_000);
    await expect(page).toHaveURL('about:blank');
    await enableFlutterAccessibility(page);
    await expect(page).toHaveURL('about:blank');
  });
});
/**
 * Production-like CSP: server runs with CSP enabled (E2E env unset).
 * Run via e2e/scripts/run-csp-prod-smoke.sh — not part of @smoke-ci (which uses E2E=1).
 */
import { test, expect } from '@playwright/test';
import { waitForFlutter } from '../support/flutter';

test.describe('Production CSP smoke', () => {
  test('@csp-prod landing renders copy with production security headers', async ({ page }) => {
    const cspErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/Content Security Policy|Refused to|CSP/i.test(text)) {
        cspErrors.push(text);
      }
    });

    const home = await page.goto('/');
    const cspHeader = home?.headers()['content-security-policy'];
    test.skip(
      !cspHeader,
      'Server has CSP disabled (typical E2E=1 stack). Run e2e/scripts/run-csp-prod-smoke.sh.',
    );
    expect(cspHeader).toBeDefined();
    expect(String(cspHeader)).not.toContain('fonts.gstatic.com');

    await waitForFlutter(page);
    await expect(page.getByRole('tab', { name: 'Sign In' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Create Account' })).toBeVisible();

    const blockedRequired = cspErrors.filter(
      (e) => !/revenuecat|posthog|analytics/i.test(e),
    );
    expect(blockedRequired, `CSP blocked required resources: ${blockedRequired.join('; ')}`).toEqual([]);
  });
});
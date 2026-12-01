/**
 * Production-like CSP: server runs with CSP enabled (E2E env unset).
 * Run via e2e/scripts/run-csp-prod-smoke.sh — not part of @smoke-ci (which uses E2E=1).
 */
import { test, expect, loginAs } from '../fixtures/auth.fixture';
import { waitForFlutter } from '../support/flutter';

/** CSP console noise that must not block UI rendering (analytics / billing SDKs). */
function isNonBlockingCspError(message: string): boolean {
  return /revenue\.cat|revenuecat|posthog|analytics/i.test(message);
}

function trackCspConsoleErrors(page: import('@playwright/test').Page) {
  const cspErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Content Security Policy|Refused to|CSP/i.test(text)) {
      cspErrors.push(text);
    }
  });
  return cspErrors;
}

test.describe('Production CSP smoke', () => {
  test('@csp-prod landing and authenticated UI render with production security headers', async ({
    page,
    testUser,
  }) => {
    const cspErrors = trackCspConsoleErrors(page);

    const home = await page.goto('/');
    const cspHeader = home?.headers()['content-security-policy'];
    expect(
      cspHeader,
      'Content-Security-Policy header missing — run e2e/scripts/run-csp-prod-smoke.sh (E2E must be unset).',
    ).toBeTruthy();
    expect(String(cspHeader)).not.toContain('fonts.gstatic.com');

    await waitForFlutter(page);
    await expect(page.getByRole('tab', { name: 'Sign In' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Create Account' })).toBeVisible();

    await loginAs(page, testUser);
    await waitForFlutter(page);
    await expect(page.getByRole('heading', { name: /pets|my pets/i })).toBeVisible({
      timeout: 30_000,
    });

    const blockedRequired = cspErrors.filter((e) => !isNonBlockingCspError(e));
    expect(blockedRequired, `CSP blocked required resources: ${blockedRequired.join('; ')}`).toEqual([]);
  });
});
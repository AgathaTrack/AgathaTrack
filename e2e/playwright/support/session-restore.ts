import type { Page } from '@playwright/test';
import { flutterGotoUrl } from './flutter';

/**
 * Full-page navigation for a signed-in web session that waits for the boot session restore.
 *
 * Every `page.goto` reloads Flutter, and on web the app restores the session by calling
 * `POST /api/auth/refresh`, which rotates the httpOnly refresh cookie. If the test navigates
 * again while that call is in flight, the browser aborts it after the server has already
 * rotated the session, so the new cookie is never stored. The next boot replays the old cookie,
 * which the server accepts only once and for 10 seconds (AUTHENTICATION-R-003); after that it
 * revokes the session family and the app lands on `/landing?returnTo=…`. Use this for any `goto` that is followed by another full navigation.
 */
export async function gotoAndAwaitSessionRestore(
  page: Page,
  path: string,
  timeout = 30_000,
): Promise<void> {
  await awaitSessionRestore(page, `opening ${path}`, () => page.goto(flutterGotoUrl(path)), timeout);
}

/** `page.reload()` for a signed-in web session; see [gotoAndAwaitSessionRestore]. */
export async function reloadAndAwaitSessionRestore(page: Page, timeout = 30_000): Promise<void> {
  await awaitSessionRestore(page, `reloading ${page.url()}`, () => page.reload(), timeout);
}

async function awaitSessionRestore(
  page: Page,
  action: string,
  navigate: () => Promise<unknown>,
  timeout: number,
): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/api/auth/refresh') && r.request().method() === 'POST',
      { timeout },
    ),
    navigate(),
  ]);
  if (!response.ok()) {
    throw new Error(
      `Session restore failed (POST /api/auth/refresh -> ${response.status()}) while ${action}; ` +
        'the refresh cookie was expired or reused, so the app will redirect to /landing.',
    );
  }
}

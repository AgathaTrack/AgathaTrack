import type { Page, Route } from '@playwright/test';

function apiOrigin(baseURL: string): string {
  return new URL(baseURL).origin;
}

function apiPathPrefix(): string {
  const raw = process.env.E2E_API_PREFIX ?? '/backend/api';
  return raw.replace(/\/+$/, '');
}

function isHealthEntriesListGet(url: URL, baseURL: string): boolean {
  if (url.origin !== apiOrigin(baseURL)) return false;
  const prefix = apiPathPrefix();
  const path = url.pathname;
  return path === `${prefix}/health-entries`;
}

/** Fail list loads until [release] is called (retry button issues a fresh fetch). */
export async function installHealthEntriesListFault(
  page: Page,
  baseURL: string,
): Promise<{ release: () => Promise<void> }> {
  let blocked = true;
  const handler = async (route: Route) => {
    const url = new URL(route.request().url());
    if (!blocked || route.request().method() !== 'GET' || !isHealthEntriesListGet(url, baseURL)) {
      await route.continue();
      return;
    }
    await route.abort('failed');
  };
  await page.route(
    (url) => isHealthEntriesListGet(url, baseURL),
    handler,
  );
  return {
    release: async () => {
      blocked = false;
    },
  };
}
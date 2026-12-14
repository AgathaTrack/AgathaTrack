import { isLiveUatTarget } from './hosting';

export const E2E_BYPASS_HEADER = 'X-E2E-Bypass-Token';

/** Headers for audited CI bypass of UAT auth rate limits (when secret is configured). */
function isLocalE2eTarget(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

export function e2eBypassHeadersForUrl(url: string): Record<string, string> {
  const token = process.env.E2E_BYPASS_TOKEN?.trim();
  if (!token) {
    return {};
  }
  if (isLiveUatTarget(url)) {
    return { [E2E_BYPASS_HEADER]: token };
  }
  if (
    process.env.E2E === '1' &&
    process.env.E2E_BYPASS_ALLOWED === 'true' &&
    isLocalE2eTarget(url)
  ) {
    return { [E2E_BYPASS_HEADER]: token };
  }
  return {};
}

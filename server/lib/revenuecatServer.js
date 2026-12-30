import { REVENUECAT_API_BASE, REVENUECAT_SECRET_API_KEY } from '../config/revenuecat.js';
import { logger } from './logger.js';

export function isRevenueCatCustomerDeleteConfigured() {
  return Boolean(REVENUECAT_SECRET_API_KEY);
}

/**
 * @param {string} appUserId AgathaTrack account id used with Purchases.logIn
 * @returns {Promise<{ kind: 'succeeded' | 'retryable' | 'not_configured' | 'dead', message?: string }>}
 */
export async function deleteRevenueCatCustomerForJob(appUserId) {
  if (!isRevenueCatCustomerDeleteConfigured() || !appUserId) {
    return { kind: 'not_configured' };
  }

  const url = `${REVENUECAT_API_BASE}/subscribers/${encodeURIComponent(appUserId)}`;

  try {
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${REVENUECAT_SECRET_API_KEY}`,
      },
    });
    if (response.ok || response.status === 404) {
      return { kind: 'succeeded' };
    }
    if (response.status === 429 || response.status >= 500) {
      const body = await response.text();
      return {
        kind: 'retryable',
        message: `RevenueCat HTTP ${response.status}: ${body.slice(0, 200)}`,
      };
    }
    if (response.status === 401 || response.status === 403) {
      const body = await response.text();
      logger.error(
        { status: response.status, appUserId },
        'RevenueCat customer deletion auth failure',
      );
      return {
        kind: 'retryable',
        message: `RevenueCat HTTP ${response.status}: ${body.slice(0, 200)}`,
      };
    }
    const body = await response.text();
    return { kind: 'dead', message: `RevenueCat HTTP ${response.status}: ${body.slice(0, 200)}` };
  } catch (err) {
    return { kind: 'retryable', message: err?.message || 'RevenueCat request failed' };
  }
}
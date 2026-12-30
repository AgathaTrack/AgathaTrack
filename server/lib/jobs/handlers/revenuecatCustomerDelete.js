import { deleteRevenueCatCustomerForJob } from '../../revenuecatServer.js';

/**
 * @param {object} payload
 * @returns {Promise<{ retryable: boolean, message?: string, subscriptionOutcome?: string }>}
 */
export async function runRevenuecatCustomerDeleteJob(payload) {
  const appUserId = payload?.app_user_id;
  if (!appUserId) {
    return { retryable: false, message: 'missing app_user_id' };
  }
  const outcome = await deleteRevenueCatCustomerForJob(appUserId);
  if (outcome.kind === 'not_configured') {
    return { retryable: false, subscriptionOutcome: 'not_configured' };
  }
  if (outcome.kind === 'succeeded') {
    return { retryable: false, subscriptionOutcome: 'completed' };
  }
  if (outcome.kind === 'retryable') {
    return { retryable: true, message: outcome.message };
  }
  return { retryable: false, message: outcome.message };
}
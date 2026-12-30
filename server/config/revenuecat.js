/**
 * RevenueCat server API (secret key only — never use the public SDK key here).
 */

export const REVENUECAT_SECRET_API_KEY = process.env.REVENUECAT_SECRET_API_KEY || '';
export const REVENUECAT_API_BASE = (
  process.env.REVENUECAT_API_BASE || 'https://api.revenuecat.com/v1'
).replace(/\/$/, '');
/**
 * Pilot web build flag (#2982). Production pre-UAT builds use the shipped
 * compile-time default (on) without setting `E2E_CARE_FIRST_COMPACT`.
 * `e2e/scripts/run-care-first-pilot-e2e.sh` sets `E2E_CARE_FIRST_COMPACT` and
 * `CARE_FIRST_COMPACT` dart-define for explicit off/on pilot matrix runs.
 */
export function isCareFirstCompactBuild(): boolean {
  const raw = process.env.E2E_CARE_FIRST_COMPACT;
  if (raw === 'false') return false;
  return true;
}

export function isCompactViewportWidth(width: number): boolean {
  return width < 600;
}

/** Care-first compact shell applies below 600px when the build flag is on. */
export function careFirstCompactActiveAtWidth(width: number): boolean {
  return isCareFirstCompactBuild() && isCompactViewportWidth(width);
}

export function requireCareFirstCompactBuild(reason: string): void {
  if (!isCareFirstCompactBuild()) {
    throw new Error(
      `${reason} — rebuild with CARE_FIRST_COMPACT=true (see e2e/scripts/run-care-first-pilot-e2e.sh)`,
    );
  }
}
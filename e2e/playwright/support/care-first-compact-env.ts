/**
 * Pilot web build flag (#2982). Set by `e2e/scripts/run-care-first-pilot-e2e.sh`
 * via E2E_CARE_FIRST_COMPACT=true after building with CARE_FIRST_COMPACT.
 */
export function isCareFirstCompactBuild(): boolean {
  return process.env.E2E_CARE_FIRST_COMPACT === 'true';
}

export function requireCareFirstCompactBuild(reason: string): void {
  if (!isCareFirstCompactBuild()) {
    throw new Error(
      `${reason} — rebuild with CARE_FIRST_COMPACT=true (see e2e/scripts/run-care-first-pilot-e2e.sh)`,
    );
  }
}
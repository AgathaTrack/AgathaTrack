/**
 * Pilot web build flag (#2982). Set by `e2e/scripts/run-care-first-pilot-e2e.sh`
 * via E2E_CARE_FIRST_COMPACT after building with matching CARE_FIRST_COMPACT dart-define
 * (shipped web default is on; pilot script builds true and false explicitly).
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
---
title: Quality scorecard
owner: Documentation Team
audience: both
status: active
last_updated: 2026-09-29
tags: [quality, metrics]
---
# Quality scorecard

Living metrics for Agatha Track quality. Update when CI or test counts change materially.

**Last updated:** live metrics block below (`generate-scorecard-metrics.mjs`)

---

## Live metrics

<!-- scorecard-metrics:begin -->
**Auto-generated block** — refresh with `node scripts/quality/generate-scorecard-metrics.mjs --write-scorecard` (2026-12-21).

| Metric | Value | Enforced by |
|--------|------:|-------------|
| Flutter unit/widget (active CI) | 462 | 6 shards (`ci_shards.json`) |
| Flutter frozen / excluded tests | 0 / 2 | frozen-domains manifest |
| Flutter unowned tests | 0 | `flutter-shards.mjs check` |
| Flutter integration flows | 1 | `flutter-integration` job |
<<<<<<< HEAD
| Jest (active / frozen) | 352 / 9 | `jest.config.active.cjs` |
=======
| Jest (active / frozen) | 354 / 9 | `jest.config.active.cjs` |
>>>>>>> origin/main
| Playwright (active / frozen) | 46 / 0 | `shard-files.mjs` + frozen list |
| BDD active scenarios | 264 (16 frozen excluded) | `check_bdd_coverage.js` |
| BDD mapped (active) | 87.1% (230/264) | gate **179/264 (68%)** |
| BDD title drift (active) | 0 | `generate-scorecard-metrics.mjs --check` |
| BDD uncovered (active) | 34 | informational |
| Pre-UAT shard orphans | 0 | `validate-shard-manifest.mjs` |
| @smoke-ci / @smoke-uat / @smoke-a11y | 9 / 18 / 11 | `check-smoke-tags.mjs` |
| Flutter domain coverage gate | **8%** | `check_domain_coverage.js` |
<!-- scorecard-metrics:end -->

## Test counts (reference)

| Layer | Gate |
|---|---|
| Flutter unit/widget | CI shards on every Flutter PR (`ci_shards.json`) |
| Flutter integration | Blocking `flutter-integration` job |
| Node Jest | `jest.config.active.cjs` on `main` |
| Playwright E2E | Pre-UAT E2E (9 duration-balanced shards, post-merge) |
| BDD → Playwright | `e2e/scripts/check_bdd_coverage.js` (68% of active scenarios) |
| Test quality depth | `node e2e/scripts/check_test_quality.js --report-only` (governance) |
| Scorecard invariants | `node scripts/quality/generate-scorecard-metrics.mjs --check` (governance) |

## CI security

| Check | Where | Blocks `main`? |
|---|---|---|
| `node scripts/npm_audit_gate.js --package server\|e2e` | server, e2e | Yes |
| CodeQL (JavaScript) | `.github/workflows/codeql.yml` | Yes (default query suite) |
| Dependabot | weekly PRs | Via review |
| axe (critical + serious) | `uat-live-e2e.yml` (advisory) | No — not prod-ready deploy gate |

## Static analysis

| Check | Blocks `main`? |
|---|---|
| `flutter analyze` | Yes |
| BDD scenarios mapped ≥ 68% of active | Yes |
| Hand-written file size ≤ 500 lines | Yes (grandfather ratchet) |

## Coverage

| Layer | Status |
|---|---|
| Flutter domain (`lib/**/domain/**`) | **8% line coverage gate** (CI; policy target 70%) |
| Flutter lcov (full app) | CI artifact |
| Jest Istanbul | CI artifact (report-only) |

Domain gate: `flutter_app/scripts/check_domain_coverage.js` (runs after `run_tests_ci.sh` merges per-file lcov). Repository interfaces with no executable lines are excluded automatically.

## Modularity debt (grandfathered >500 lines)

CI blocks **new** files above 500 lines. The file-size gate now also covers hand-written `.js` under `scripts/**` and `.github/scripts/**` (S13, #2776). **`scripts/file-size-allowlist.json` again lists grandfathered offenders**: the 13 script files over 500 lines at #2776 each carry a ratchet `maxLines`, and `node scripts/check_file_size.js` reports the live total. The "empty allowlist" state from Sprint 5.4b is historical.

| File | Lines | Sprint |
|---|---:|---|
| `organization_providers.dart` | 6 (barrel) | 5.4b — Done |
| `landing_screen.dart` | 219 | 5.4b — Done |
| `other_event_form_screen.dart` | 301 | 5.4b — Done |
| `health_entry_card.dart` | 190 | 5.4b — Done |
| `placements_routes.dart` | 12 (composer) | 5.4 — Done |
| `pet_foster_placement_section.dart` | 178 | 5.4 — Done |
| `placementsRouter.js` | 1 (re-export) | 5.4 — Done |
| `pet_form_screen.dart` | 464 | Sprint 2 — Done |
| `server/routes/healthEntries.js` | 1 (re-export) | Sprint 4 — Done |

See `docs/archived/quality-review-2026-07-08.md` and `docs/debt/refactoring-log.md`.

## npm audit (server)

Run `cd server && node ../scripts/npm_audit_gate.js --package server` locally (dual prod + allowlisted dev gate). Production dependencies must stay clean; dev-only highs may use `scripts/npm-audit-allowlist.json` until they expire. See `docs/pipelines/ci-cd-gates.md` §npm audit gate.

---

## Changelog

| Date | Change |
|---|---|
| 2026-08-04 | Organisation UX v3 phase 11: BDD **188/266** mapped; gate ratchet **180/266**; EN+FR l10n parity (1402 keys); `org-v3-demo` seed + E2E privacy/discover helpers |
| 2026-08-03 | ci-test-depth-abc9 F0: BDD **177/241** mapped; gate **150/241**; Pre-UAT vs deploy-tier doc alignment |
| 2026-08-03 | ci-test-depth-abc9: D1–D6 scorecard, 12-shard Pre-UAT manifest, PR domain Flutter shards, org v2 E2E depth + redacted pet |
| 2026-08-02 | Organisation v2 8a–9: BDD 167/231 mapped; gate ratchet **150/231**; admin contacts + permissions E2E |
| 2026-07-08 | Sprint 5.5–5.6: GDPR export completeness; @P0/@P1/@P2 on all 161 scenarios + CI gate |
| 2026-07-08 | Sprint 5.4b: all 5 remaining monoliths split; grandfather allowlist cleared |
| 2026-07-08 | Sprint 5.4: placements split; grandfather allowlist 8→5 |
| 2026-07-08 | Sprint 5.1: review doc; CI BDD + file-size gates; integration-branch policy |
| 2026-07-08 | Sprint 4.3 BDD gate met: 81/161 scenarios mapped; Playwright 79 tests |
| 2026-07-08 | Sprint 4.3 BDD journey matrix; 50% gate = 81/161 scenarios; Playwright 47 |
| 2026-07-08 | Sprint 3 complete; Flutter tests 449; Playwright E2E 31; auth_routes.dart → 14 lines (PR #94) |
| 2026-07-07 | Sprint 3.1–3.3: screen splits merged; Flutter tests 442 |
| 2026-07-07 | Sprint 2.9: Flutter domain coverage gate (65%) |
| 2026-07-07 | Initial scorecard; Plans A+B governance and CI hardening |

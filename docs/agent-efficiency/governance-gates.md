---
title: Governance gates (commands and CI)
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [agent-efficiency, ci, governance]
---

# Governance gates

Blocking gates enforced in CI (`test-suite` / `flutter-coverage` jobs) and locally via `./scripts/pre-push-changed.sh` / `./scripts/pre-push.sh`. **Canonical registry:** `scripts/ci/governance-blocking-steps.mjs` (`prepush` scope + commands). Universes and thresholds match `docs/engineering/active-codebase-baseline/README.md` §Measured universes unless noted.

| Gate | Command | Universe | Threshold / semantics | CI job (blocking via `ci-gate`) |
|------|---------|----------|----------------------|----------------------------------|
| Dart format | `dart format --output=none --set-exit-if-changed flutter_app/lib flutter_app/test` | `flutter_app/lib`, `flutter_app/test` | No diff vs formatter | `flutter-analyze / Flutter (analyze & format)` |
| BDD priority tags | `node scripts/check_bdd_priority_tags.js` | Gherkin features | Every scenario has `@P0` / `@P1` / `@P2` | `test-suite / Governance` |
| Documentation validation | `bash scripts/validate_docs.sh --strict` | `docs/**` placement, links, frontmatter, manifest | Zero errors in `--strict` | `test-suite / Governance` |
| Frozen domain boundaries | `bash scripts/check_frozen_domain_boundaries.sh` | Active `flutter_app/lib`, `server/lib`, `server/routes`, `server/bin` | No imports of manifest-frozen roots | `test-suite / Governance` |
| Cross-feature imports | `node scripts/check_feature_imports.js` | `flutter_app/lib/**` minus generated files (`*.g.dart`, `*.freezed.dart`, `*.mocks.dart`, `lib/l10n/`) and the frozen `sourceRoots` and `activeSurfacesToRemove` in `docs/engineering/frozen-domains/manifest.json` | Block-new vs `scripts/feature-import-baseline.json`: R1, R2, R3, R6, R7 violation identities and R4 feature edges. Stale baseline entries also fail (shrink with `--update-baseline`). R5 (feature cycle) and R8 (layer order) always fail and are never baselined. Rules and eligibility: see the note below this table. | `test-suite / Governance` |
| File size | `node scripts/check_file_size.js` | Hand-written `.dart` in `flutter_app/lib`; `.js` in active server roots and `scripts/**`, `.github/scripts/**` (`.mjs` not scanned) | ≤ 500 lines (allowlist ratchet for legacy; S13 widened 2026-11-30, #2776) | `test-suite / Governance` |
| ESLint ratchet | `node scripts/validate_eslint.js` | Active `server/lib`, `server/services`, `server/routes` | No new violations vs `server/eslint-baseline.json` | `test-suite / ESLint` |
| BDD traceability | `node e2e/scripts/check_bdd_coverage.js` | Active Gherkin scenarios (frozen patterns excluded) | ≥ 68% of **gated** mapped scenarios | `test-suite / Governance` |
| Flutter domain coverage | `bash flutter_app/scripts/merge_flutter_coverage.sh` | `lib/features/*/domain/**` for active features | Line % ≥ threshold in `flutter-domain-coverage-threshold.json` (**8%** measured; policy target **70%**) | `flutter-coverage / Flutter domain coverage` |
| Backend coverage ratchet | `node server/scripts/check_coverage_ratchet.js` | `server/lib`, `server/services`, `server/routes` (frozen routes excluded) | Per-area floors in `server/coverage-ratchet.json` | `test-suite / Backend` |
| Server architecture | `npx jest test/architecture --forceExit` (from `server/`) | Active server tree | E.3 transaction ownership; H.4/I2.4 server direction rules | `test-suite / Backend` |

**Cross-feature import gate (`check_feature_imports.js`) rules, as implemented:**

- **Scan set:** `.dart` files under `flutter_app/lib`, minus generated files (`*.g.dart`, `*.freezed.dart`, `*.mocks.dart`, `lib/l10n/`), the frozen `sourceRoots` and the `activeSurfacesToRemove` entries. Each `import`, `export` and `part` directive with a `lib/` target is classified. A file under `features/<name>/` belongs to feature `<name>`. Core, lib-root and app files have no feature.
- **R6 non-public import** (baselined by identity, `rule|importer|target`): any cross-feature directive whose target is not exactly `features/<name>/<name>.dart`. It applies to every importer, including core and lib-root files, with no composition exemption.
- **R1 domain-to-experience** (baselined): an importer that is a feature other than `experience`, importing `features/experience/**`. When R1 matches, R2 and R3 are not evaluated for that directive. R6 still applies.
- **R2 cross-feature data** (baselined): a target under `features/X/data/**` from any importer outside X, including core, lib-root and the `experience` composition layer. There is no composition exemption.
- **R3 cross-feature presentation** (baselined): a target under `features/X/presentation/**` from any importer outside X, except composition importers: `features/experience/**`, `core/router/**` and `lib/*.dart`. Other `core/` files are not exempt.
- **R7 entrypoint exports data** (baselined): `features/<name>/<name>.dart`, where `<name>` is in `ACTIVE_FEATURE_ENTRYPOINTS` (`scripts/lib/feature_entrypoint_exports.js`), makes a file from any `data/` directory of that feature public. R7 follows `export` directives through files of the same feature, so nested barrels are covered. The identity is `R7|<entrypoint>|<data file>`. `import` directives are not checked by R7.
- **R4 new feature edge** (baselined by edge, `from->to`): a feature-to-feature edge with two distinct feature endpoints. Every directive from a feature file counts toward an edge, including entrypoint imports and directives that also raise R1 or R6. Edges are compared with the baseline `edges` list.
- **R5 feature cycle** (structural, never baselined): any strongly connected component of more than one feature in the feature edge graph.
- **R8 layer order** (structural, never baselined): every active feature must be in `FEATURE_LAYER`; a missing one fails as `R8|unmapped-feature|<name>`. Edges are checked per feature pair. A pair fails when: `experience` imports a feature at layer 6 or higher other than `experience`; a layer-7 feature (`subscription`, `about`, `help`, `support`) imports anything except `auth`; `care_item` imports any mapped feature; `pet_profile` imports one of its D21 forbidden features; a feature in layer 4 or 5 imports a different feature in the same layer; or the importer's layer number is lower than the target's. Edges into `experience` from other features are left to R1.
- **Baseline comparison:** check mode fails on new identities and new edges, and on stale baseline entries (`RESOLVED`) until they are removed with `--update-baseline`. `--update-baseline` never adds entries. `--accept-new "<reason>"` (human approval recorded on the PR) adds baselinable identities and edges and writes them to the `exceptions` array. It refuses R5 and R8 and refuses to run while any structural violation exists. Check mode does not read `exceptions`; an edge passes because it is listed in `edges`.
- **Summary:** `--summary` prints counts without failing.
- **Fixtures:** `node --test scripts/check_feature_imports.test.js` (21 tests) covers R1 through R8, the baseline ratchet and `--accept-new`.

## Deploy safety and agent tooling (Governance job)

These gates previously ran only in local pre-push; they are registered in `governance-blocking-steps.mjs` and block in **`test-suite / Governance`** (Refs #3170).

| Gate | Command | What it guarantees |
|------|---------|-------------------|
| Prod deploy DB commands | `bash scripts/ci/assert-prod-deploy-db-commands.sh` | **Fails** when a scanned file names a prohibited database operation (bootstrap, seed, reset, truncate, `psql`, `dropdb`, `DROP`/`TRUNCATE` SQL), when a scanned file is missing, or when `prod-ssh-backend-deploy.sh` or `uat-ssh-backend-deploy.sh` has no `node scripts/migrate.js up` line. Scans `deploy-prod.yml`, `uat-ssh-backend-deploy.sh`, `prod-ssh-backend-deploy.sh`, `prepare-prod-ssh-remote.sh` and `assert-node-modules-symlink.lib.sh`. It is a text scan: it catches mistakes, not deliberate workarounds, and does not prove migrations ran. Fixture `scripts/test/assert-prod-deploy-db-commands.test.sh`. |
| UAT SSH action pin | `bash scripts/ci/check-uat-ssh-action-pin.sh` | `appleboy/ssh-action` digest pin in `deploy-uat.yml` and `script_path` points at repo scripts (not only actionlint ShellCheck). |
| Non-prod migrate wrappers | `bash scripts/test/require-non-prod-wrappers.test.sh` | Fixture: destructive migrate entrypoints require non-prod wrappers. |
| Occurrence writes | `node scripts/check_occurrence_writes.js` | Care occurrence persistence rules. |
| PG pool bootstrap | `node scripts/check_pg_pool_bootstrap.js` | Single pool bootstrap pattern in server code. |
| Care Item boundary | `bash scripts/check_care_item_boundary.sh` | Leaf boundary for Care Item module; fixture `scripts/test/check_care_item_boundary.test.sh`. |
| Hardcoded shell `returnTo` | `node scripts/check_hardcoded_shell_return_to.js` | No hardcoded shell return targets in scripts. |
| Skill frontmatter | `node scripts/check_skill_frontmatter.js` | `.cursor/skills/**/SKILL.md` frontmatter shape. |
| Cursor fast model ban | `node scripts/check_cursor_fast_model_ban.js` | Live agent config tree has no `composer-2.5-fast` references (fixture test remains in pipeline manifest). |
| Execute-plan snapshot drift | `node scripts/validate_execute_plan_snapshot.js --drift-test` | Drift tests for execute-plan snapshot schema. |
| Pre-push / CI tooling | `prepush-parity.test.mjs`, `check-ci-retry-budget-refs.test.mjs`, `e2e_debug_*.test.mjs` | Registry parity, retry-budget doc refs, e2e-debug scripts. |

**Script test reachability:** `scripts/test/script-test-reachability.test.js` inventories `.test.js`, `.test.mjs`, and `.test.sh` under `scripts/` (plus `.github/scripts/*.test.js`). Every file must be owned by the pipeline manifest, a named CI `run:` step, or a documented allowlist entry in `scripts/ci/script-test-reachability.mjs`.

**Local changed-files routing:** `./scripts/pre-push-changed.sh` calls `scripts/ci/run-prepush-governance.mjs`, which selects steps from `scripts/ci/prepush-routing.mjs` from the git diff. Diffs that touch only `.github/workflows/*` and `scripts/ci/*` (plus listed prepush docs) run tooling/workflow checks locally without handing off to `./scripts/pre-push.sh` or Flutter shards; unknown paths fall back to the full `prepush_governance_core` list. CI scope is unchanged (full suite on workflow edits).

**Merge gate:** autonomous merge (`babysit_merge_preflight.sh --ci-state`, `summarizeCiRollup`) requires a green `ci-gate / CI passed` (or `CI passed`) on the **PR head SHA**. Local `./scripts/pre-push-changed.sh` is advisory unless `PREPUSH_MERGE_REQUIRED=1` (see `autonomous-pr-policy.md` §Merge gates).

**CI deduplication (P4):** cPanel startup entry + fixture test run only inside `scripts/ci/pr-startup-smoke.sh` (not twice in the startup-smoke workflow). `ci_pr_eligibility.test.js` runs once via `scripts/ci/assert-ci-gate.test.sh` (not a separate Governance step). `validate_docs.sh --strict` runs in CI only in the Governance job of `test-suite`, for every path scope including docs-only. That checkout is shallow, so the script skips `check_docs_canonical.js` there; the `Docs canonical` job in `.github/workflows/docs-gate.yml` runs it on every PR with full history. The standalone `docs-validation.yml` workflow was removed after a ruleset audit found its check required on no branch ([#3182](https://github.com/AgathaTrack/AgathaTrack/issues/3182)).

Each gate has a **fixture test** that fails on a deliberate violation (see `scripts/ci/governance-blocking-steps.mjs` → `fixture` column). `node --test scripts/ci/assert-ci-gate.test.js` asserts these steps stay **blocking** in `.github/workflows/_reusable-test.yml` and `_reusable-flutter-coverage.yml`, and that `ci-gate` still aggregates `test-suite` and `flutter-coverage`. Prepush parity: `node --test scripts/ci/prepush-parity.test.mjs`.

## Branch protection (manual human step)

Agents and repository files **cannot** read GitHub branch protection or rulesets. A human with admin access must confirm that required checks on `main` include at least:

- `ci-gate / CI passed` (umbrella — covers the gates above)
- `Analyze JavaScript` (CodeQL)

See `docs/pipelines/ci-cd-gates.md` §1 for the maintained check-name table.

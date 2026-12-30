---
title: Database schema bootstrap plan
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [database, bootstrap, plan]
---
# Database schema bootstrap — phased plan

**Status:** Phases 3–5 were reconciled against code, tests and CI on 2026-12-30 ([#3314](https://github.com/AgathaTrack/AgathaTrack/issues/3314), D-DB-BOOT-004). Phases 3 and 4 are complete. Phase 5 is delivered except for one CI assertion gap ([#3312](https://github.com/AgathaTrack/AgathaTrack/issues/3312)). The execute-plan `db-schema-bootstrap-345` stays `revoked` in [.agents/plans/README.md](../../.agents/plans/README.md) as a historical record and must not be reactivated. Phase 1 and 2 statuses are as recorded and were not part of this reconciliation.

**Principle:** Forward-only migrations are the production authority. The canonical schema is a **CI-verified snapshot** for fast bootstraps and drift detection — not a hand-edited alternate truth.

See also: [DEPLOYMENT_DB.md](../../DEPLOYMENT_DB.md) (deploy commands), [calendar-dates.md](../architecture/calendar-dates.md) (wire format).

**Artifact presence (reviewed on `main` at `7388e95`, 2026-12-29).** The files below exist. Their presence does not prove a phase exit criterion, and it does not prove that a running database matches the snapshot:

- `e2e/scripts/bootstrap-db.sh`: on an empty database, applies `db/schema/canonical.sql`, then `server/scripts/seed-migration-ledger.js`.
- `scripts/db/uat-reset.sh` lines 25–29: runs `bootstrap-db.sh`, then `server/scripts/seed.js --scenario=all`.
- `server/scripts/seed.js`: calls `assertNonProduction` before seeding.
- `scripts/ci/assert-prod-deploy-db-commands.sh`: scans the prod workflow, the UAT and prod SSH deploy scripts, and the files bundled into the prod SSH script (scope extended by D-DB-BOOT-004, after the review above).

The schema sources of truth are the migration manifest, [db/schema/migration-manifest.json](../../db/schema/migration-manifest.json) (read its tail for the current incremental range), and the snapshot, [db/schema/canonical.sql](../../db/schema/canonical.sql).

---

## Operating model

| Artifact | Path | Role | Production? |
|----------|------|------|-------------|
| **Incremental migrations** | `db/migrations/NNN_*.sql` | Authoritative upgrade path | **Yes** — `migrate.js up` only |
| **Migration manifest** | `db/schema/migration-manifest.json` | Ledger of incrementals; CI integrity | No (metadata) |
| **Canonical snapshot** | `db/schema/canonical.sql` | Generated end-state DDL; drift check | No (bootstrap only) |
| **Legacy baseline** | `db/migrations/archive/v3__initial_uuid_schema.sql` | Regeneration + CI legacy path only | Never in deploy |
| **UAT/demo seeds** | `server/db/seeds/` | Idempotent synthetic personas (Node) | **Never** |

### Bootstrap profiles

There is **one** checked-in schema artifact (`db/schema/canonical.sql`). UAT does not use a second “canonical with data” SQL file. Synthetic data is applied **after** a clean bootstrap.

| Profile | Steps | Typical use |
|---------|--------|-------------|
| **clean** | Apply `canonical.sql` on an empty database → `server/scripts/seed-migration-ledger.js` | Dev, CI/E2E, clean UAT (schema only, no personas) |
| **uat-demo** | **clean** → `node server/scripts/seed.js` (scenarios) | UAT reset, demos, rich manual/Playwright testing |

**Commands:**

| Profile | Command |
|---------|---------|
| clean | `APP_ENV=development e2e/scripts/bootstrap-db.sh` (empty DB) or existing DB → `node scripts/migrate.js up` |
| uat-demo (full wipe) | `scripts/db/uat-reset.sh` (non-prod; drop DB + clean + all scenarios) |
| uat-demo (data only) | `scripts/db/uat-refresh-demo.sh` (truncate app tables, re-seed; keeps schema) |

**Production and long-lived databases:** only `node scripts/migrate.js up` (forward SQL + registered JS hooks). Do not apply `canonical.sql` to replace data on a database that has served real users without an approved backup and migration plan (a dedicated runbook is **out of scope** here; one-off manual prod emptying is in `docs/ops/care-tick.md`).

### Data categories

| Type | Examples | Where |
|------|----------|-------|
| **Reference data** | Rows the app assumes exist on day one in every environment | Forward migration only |
| **Demo / UAT data** | Alice, Happy Paws Clinic, foster scenarios | `server/db/seeds/` via `seed.js` only; **uat-demo** profile |

### Code migrations (`code_migrations` in manifest)

Some incrementals pair SQL with Node backfills (`CODE_MIGRATIONS` in `server/scripts/migrate.js`). On an **empty** database:

- **clean** bootstrap applies end-state DDL from `canonical.sql` only (generated after the legacy path ran once).
- JS backfills do **not** run on fast bootstrap (nothing to backfill).
- `seed-migration-ledger.js` still records those files in `_migrations` so `migrate.js up` will not replay them.

### Safeguarding (principle)

Operational workflows for prod export/restore before any destructive reset are tracked separately ([Care tick — production reset](../ops/care-tick.md#production-reset-one-off-2026-10) is a documented **manual** exception, not `uat-reset` / `uat-refresh-demo`).

| ID | Rule | Enforced by |
|----|------|-------------|
| P1 | Clean bootstrap (`canonical.sql`, migration ledger seed) is **non-production only**. | `scripts/db/lib/require-non-prod.sh` at start of `e2e/scripts/bootstrap-db.sh`; tests in `scripts/test/require-non-prod-wrappers.test.sh` |
| P2 | Production deploy paths may invoke **only** `migrate.js up`. | `scripts/ci/assert-prod-deploy-db-commands.sh`: fails if the prod workflow, the UAT or prod SSH deploy script, or the prod SSH bundle inputs name a prohibited database operation, or if either SSH deploy script lacks `node scripts/migrate.js up`. Text scan only; fixtures in `scripts/test/assert-prod-deploy-db-commands.test.sh`. |
| P3 | Destructive reset / truncate refuses when env is missing or `production` (including `server/.env`). | `require-non-prod.sh` on `uat-reset.sh`, `uat-refresh-demo.sh`, and DB-drop equivalence scripts; Node `assertNonProduction` in `seed.js` / `truncate-data.js` |
| P4 | Regenerating `canonical.sql` is dev/CI tooling — not prod deploy. | `require-non-prod.sh` on `regenerate-canonical.sh`, `bootstrap-legacy-db.sh`; prod deploy audit (same as P2) |
| P5 | Synthetic seeds never run in production. | Shell guard before `seed.js`; `assertNonProduction` in `seed.js` and `truncate-data.js` |
| P6 | `code_migrations` in the manifest matches `CODE_MIGRATIONS` in `server/scripts/migrate.js`. | `scripts/db/check-migration-manifest.js` (pre-push, governance CI via schema-equivalence smoke) |
| P7 | Up-migration SQL changes in a PR include `migration-manifest.json` + `canonical.sql` updates. Data-only SQL may use `-- canonical: no-schema-change` in the file header. | `scripts/db/check-migration-canonical-freshness.js` (pre-push; PR startup smoke via `check-schema-equivalence.sh`). PR-scoped: on `main` (CI full audit) HEAD is its own merge base, so `check-schema-equivalence.sh` passes `--allow-no-pr-diff` and the check is skipped with a logged reason (D-DB-BOOT-002). |

**Anti-pattern:** Running `uat-reset`, drop-and-recreate, or `canonical.sql` against a database that holds or held production data without an approved backup and migration plan.

Set an explicit non-production `APP_ENV` (e.g. `development`, `ci`, `uat`) before any bootstrap/reset script; guards **fail closed** when it is unset.

### Decision log

| ID | Date | Decision |
|----|------|----------|
| D-DB-BOOT-001 | 2026-11-20 | Single clean schema snapshot; UAT = clean + Node seeds (no second canonical SQL). Prod authority remains incremental `migrate.js up`. One-off prod emptying stays manual per `docs/ops/care-tick.md`, not the automated bootstrap profiles. |
| D-DB-BOOT-002 | 2026-12-15 | P7 freshness is a per-PR diff gate. When base == HEAD and no explicit PR base SHA is supplied (CI full audit on `main`), `check-schema-equivalence.sh` skips it via `--allow-no-pr-diff`; schema equivalence still runs. Direct CLI calls (pre-push) and an explicit PR base equal to HEAD still fail closed. |
| D-DB-BOOT-004 | 2026-12-30 | Owner approved extending `assert-prod-deploy-db-commands.sh` (#3312) to the prod SSH deploy script and its bundle inputs, widening the prohibited list, and failing instead of warning when `migrate.js up` is missing from an SSH deploy script. |
| D-DB-BOOT-003 | 2026-12-21 | **Authority and column order (#3129).** Forward migrations (`v3` baseline + `migrate.js up` via `bootstrap-legacy-db.sh`) are schema truth; `canonical.sql` changes only through `scripts/db/regenerate-canonical.sh`, never by hand-editing DDL. Column order is schema: `normalize-schema-dump.js` keeps DDL order, and a column-order-only diff means a database's history differs from the migration order. On 2026-12-21 the committed snapshot already matched the legacy build (`users.weight_unit` at ordinal 14 from 092, then `is_support_staff` at 15 from 106), so regeneration changed nothing. The drift seen on #3107 can only have come from a local database with another history (for example 092 rolled back and re-applied after 106). Such a database shows a column-order-only diff under `RESET_DB=false` and must be reset (`bootstrap-db.sh` on an empty database). `server/test/db/schemaBootstrapPaths.integration.test.js` covers legacy bootstrap + `RESET_DB=false` and legacy vs canonical bootstrap; a `RESET_DB=true` run seeds from `canonical.sql` and cannot see canonical drift on its own |
| D-DB-BOOT-004 | 2026-12-30 | **Phases 3–5 reconciled (#3314).** Phase 3 (#252) and Phase 4 (#253) are complete. Phase 5 (#255) is delivered, but its "no seed/reset in prod deploy scripts (CI assertion)" criterion is only partly met, because the assertion does not scan `scripts/ci/prod-ssh-backend-deploy.sh` (#3312). The plan's `revoked` status reflects an expired approval window, not missing work. The live host's `APP_ENV` and database roles were not verified. |
| D-DB-BOOT-005 | 2026-12-30 | **D-DB-1 draft runbook ([#3348](https://github.com/AgathaTrack/AgathaTrack/issues/3348)).** Owner authorised **drafting** only. `db/schema/canonical.sql` is the proposed single-transaction load source for a future approved first-production provision. The P1 exception (clean bootstrap / `canonical.sql` on production) takes effect **only** when the owner approves the rehearsed [first-production DB runbook](../ops/first-production-db-runbook.md) for a specific execution. Until then P1 is unchanged. |

---

## Phase 1 — Validation infrastructure (historical label)

**Outcome:** Prove the bootstrap path produces a schema that matches the committed canonical snapshot, without changing prod/UAT deploy behaviour.

### Deliverables

| Item | Purpose |
|------|---------|
| `db/schema/migration-manifest.json` | Authoritative list of `NNN_*.sql` files |
| `db/schema/canonical.sql` | Generated snapshot of the v3 baseline plus migrations 001–020. Historical scope of this phase only; the current incremental range is the manifest, not this row. |
| `scripts/db/check-migration-manifest.js` | Manifest ↔ disk integrity |
| `scripts/db/normalize-schema-dump.js` | Stable `pg_dump` comparison |
| `scripts/db/check-schema-equivalence.sh` | Bootstrap path → dump → diff canonical |
| `scripts/db/regenerate-canonical.sh` | Regenerate snapshot after schema PRs |

### Developer workflow (schema change PR)

1. Add the next forward-only `db/migrations/NNN_*.sql` file. `021_feature.sql` is the historical example from the original plan; take the next free number from the tail of `db/schema/migration-manifest.json`.
2. Append filename to `db/schema/migration-manifest.json`.
3. Run `scripts/db/regenerate-canonical.sh` and commit `canonical.sql`.
4. Run `scripts/db/check-schema-equivalence.sh` locally (Postgres required).
5. Production/UAT deploy unchanged: `node scripts/migrate.js up` only.

### Exit criteria

- [x] Manifest lists all incremental migrations on disk.
- [x] Canonical snapshot regenerated from the v3 baseline plus migrations 001–020. Historical result at the time of this phase; the current range is in `db/schema/migration-manifest.json`. Current schema equivalence has not been re-verified in this document.
- [x] Equivalence check passes locally.
- [x] Manifest check in governance pre-push (lightweight, no Postgres).
- [x] Equivalence check in PR startup smoke (Postgres already provisioned).

### Non-goals (Phase 1)

- No bootstrap path switch (still `v3` + incrementals).
- No seed layer.
- No prod credential or deploy changes.

---

## Phase 2 — Blocking CI gate

**Outcome:** Schema drift cannot merge to `main`.

**Status:** Delivered alongside Phase 1 — `pr-startup-smoke` runs equivalence after bootstrap (already behind `ci-gate / CI passed`).

### Remaining work

1. ~~Add equivalence check to PR startup smoke~~ (done).
2. Document in [ci-cd-gates.md](./ci-cd-gates.md) (optional follow-up).
3. `pre-push-changed.sh`: schema-path changes run equivalence when Postgres is up (done).

### Exit criteria

- [x] PR with stale `canonical.sql` fails CI (via startup smoke).
- [x] PR with manifest/disk mismatch fails governance.
- [x] `ci-gate / CI passed` includes schema drift (via startup-smoke).

---

## Phase 3 — Fast bootstrap switch

**Outcome:** New environments apply one canonical file instead of v3 + 20 replay steps.

**Status (verified 2026-12-30):** Complete, delivered in #252. `bootstrap-db.sh` applies `canonical.sql` and the migration ledger; v3 is archived. `check-bootstrap-paths-equivalence.sh` passes and runs in PR startup smoke.

### Delivered

1. `e2e/scripts/bootstrap-db.sh` — canonical snapshot + `seed-migration-ledger.js` on empty DB
2. `server/scripts/seed-migration-ledger.js` — pre-seeds `_migrations` from manifest
3. `scripts/db/check-bootstrap-paths-equivalence.sh` — legacy ≡ fast path (CI)
4. `db/migrations/v3__initial_uuid_schema.sql` → `archive/` (legacy regeneration + CI only)

### Exit criteria

- [x] Fast bootstrap path in E2E/CI
- [x] Dual-path equivalence CI gate
- [x] v3 archived; docs updated

---

## Phase 4 — UAT/demo seed layer

**Outcome:** Human testers get stable personas without API signup friction.

**Status (verified 2026-12-30):** Complete, delivered in #253. The reset and re-seed work, and both refuse production. The scenario list has changed since delivery; the current one is in [uat-demo-data.md](../e2e/uat-demo-data.md#scenarios).

### Delivered

- `server/scripts/seed.js` — originally scenarios `guardian`, `org-clinic`, `all` (`org-clinic` has since been removed)
- `scripts/db/uat-reset.sh` — drop + bootstrap + seed (non-prod only)
- `scripts/db/guard-non-prod.js` — shared production refusal helper
- `docs/e2e/uat-demo-personas.md` — stable credentials and UUIDs

### Exit criteria

- [x] Documented one-command UAT refresh (`scripts/db/uat-reset.sh`)
- [x] `APP_ENV=production` refuses seed/reset
- [x] Jest coverage for guard + demo constants

---

## Phase 5 — Production hardening

**Outcome:** Prod can only run the narrow migration path; destructive ops impossible by design.

**Status (verified 2026-12-30):** Delivered in #255 with one open gap. The guards and production policy are in place. The CI assertion does not scan the production SSH deploy script ([#3312](https://github.com/AgathaTrack/AgathaTrack/issues/3312)); that script contained no banned command when checked. Guard hardening found during the reconciliation, outside the original exit criteria, is tracked in [#3346](https://github.com/AgathaTrack/AgathaTrack/issues/3346).

### Delivered

1. `APP_ENV=production` guards on `regenerate-canonical`, `uat-reset`, `seed`, legacy bootstrap, and DB-reset equivalence checks
2. `scripts/ci/assert-prod-deploy-db-commands.sh` — deploy scripts must not reference bootstrap/seed
3. Production policy table in `DEPLOYMENT_DB.md` (credentials + expand-and-contract)

### Exit criteria

- [x] Prod deploy checklist documented
- [x] Separate migration DB role documented (recommended policy)
- [ ] No seed/reset in prod deploy scripts (CI assertion): partly met, `prod-ssh-backend-deploy.sh` is not scanned ([#3312](https://github.com/AgathaTrack/AgathaTrack/issues/3312))

---

## Command reference

| Command | Postgres? | When |
|---------|-----------|------|
| `node scripts/db/check-migration-manifest.js` | No | Every schema PR; governance (+ `code_migrations` ↔ `migrate.js`) |
| `node scripts/db/check-migration-canonical-freshness.js --base-ref <ref> [--allow-no-pr-diff]` | No | Pre-push + PR startup smoke (with merge base); `--allow-no-pr-diff` skips when there is no PR diff (main) |
| `scripts/db/check-schema-equivalence.sh` | Yes | After schema changes; CI Phase 2 |
| `scripts/db/regenerate-canonical.sh` | Yes | After new migration committed |
| `node scripts/migrate.js up` | Yes | **Prod/UAT deploy only** |
| `e2e/scripts/bootstrap-db.sh` | Yes | **clean** profile — canonical + migration ledger |
| `scripts/db/uat-reset.sh` | Yes | **uat-demo** profile — drop + clean + `seed.js --scenario=all` |
| `scripts/db/bootstrap-legacy-db.sh` | Yes | Regenerate canonical + CI path equivalence only |

### Schema change checklist (every PR)

1. Add forward-only `db/migrations/NNN_*.sql` for production (`migrate.js up` never runs `*_down.sql`; committed `*_down.sql` files are for optional local rollback only).
2. Register JS hook in `migrate.js` when needed; add name to manifest `code_migrations` (must match `CODE_MIGRATIONS` keys exactly).
3. Append filename to `db/schema/migration-manifest.json` (sorted).
4. Run `scripts/db/regenerate-canonical.sh`; commit `db/schema/canonical.sql`.
5. Data-only migration with no schema impact: add `-- canonical: no-schema-change` as its own header line (see P7); otherwise freshness gate requires manifest + canonical in the same PR.
6. Run `scripts/db/check-bootstrap-paths-equivalence.sh` and `scripts/db/check-schema-equivalence.sh` when Postgres is available.
7. Update demo scenarios under `server/db/seeds/scenarios/` only when **uat-demo** data must change.

---

## Migration authoring rules (all phases)

1. **Forward-only** — no `down` in prod path; add a new migration to revert.
2. **No `gen_random_uuid()` in SQL** — generate UUIDs in Node (see `016` pattern).
3. **Reference vs demo** — prod-required rows in migrations; personas in seeds only.
4. **Expand-and-contract** for breaking changes: add → backfill → deploy code → drop (later migration).

---

## Related debt

| Item | Tracking |
|------|----------|
| v3 drift (inlines 001–007 only) | Resolved by canonical snapshot; v3 retired Phase 3 |
| Hand-merge policy in DEPLOYMENT_DB.md | Superseded by regenerate script |
| E2E API-only seeds | Phase 4 — promote stable personas to SQL |

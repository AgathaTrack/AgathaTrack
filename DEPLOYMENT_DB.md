---
title: Agatha Track — Database Deployment Guide
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [deployment,operations]
---
# Agatha Track — Database Deployment Guide

## Overview

Agatha Track uses PostgreSQL as its primary database. The application is designed to be database-portable: all connection details come from environment variables, so the same codebase can point to different databases (dev / staging / prod) with no code changes.

**Related guides:** cPanel Node.js hosting (§2 database migration only) — [DEPLOYMENT_CPANEL_NODEJS.md](DEPLOYMENT_CPANEL_NODEJS.md). Phased bootstrap model — [docs/pipelines/db-schema-bootstrap-plan.md](docs/pipelines/db-schema-bootstrap-plan.md).

## Database state classification

Before bootstrap or migration, classify the target database. **`e2e/scripts/bootstrap-db.sh` checks only whether `public.users` exists** — that is **not** sufficient to prove a database is empty or safe to bootstrap.

| State | How to recognise | Operator action |
|-------|------------------|-----------------|
| **Verified empty** | No application tables in `public` (e.g. `information_schema.tables` where `table_schema = 'public'` returns no app objects), and no partial `_migrations` ledger | Non-production only: `APP_ENV=development e2e/scripts/bootstrap-db.sh` after [connection targeting](#connection-targeting-pg-variables-vs-database_url) is aligned |
| **Existing valid application DB** | `public.users` exists, no extra orphan objects suggesting a partial bootstrap, and `node scripts/migrate.js status` reports no unexpected pending state — **status is ledger-only** (it does not prove full schema parity; a complete `_migrations` ledger also does **not** prove a complete schema — use schema check **E** in [first-production DB runbook](docs/ops/first-production-db-runbook.md) when parity matters) | `cd server && node scripts/migrate.js up` or `status` |
| **Partially provisioned / inconsistent** | e.g. other `public` tables exist but `users` is missing; `_migrations` rows without matching schema; ledger/schema mismatch | **Stop and escalate** — do not run bootstrap or `migrate.js up` until an operator resolves state |
| **Unknown** | You have not run the checks above | **Stop and escalate** |

Destructive/bootstrap scripts refuse production via `APP_ENV` / `require-non-prod.sh` ([AGENTS.md](AGENTS.md) PostgreSQL section). That guard does **not** replace state classification on shared hosts.

## Connection targeting (PG* variables vs `DATABASE_URL`)

Write tooling (bootstrap, migrate, seed, UAT reset, and related `scripts/db/*` helpers) resolves **one** database target before any write. Implementation: `server/lib/db/connectionTarget.js`, `server/scripts/connection-target.js`, and `scripts/db/lib/connection-target.sh` (**D-DB-2**, [#3323](https://github.com/AgathaTrack/AgathaTrack/issues/3323)).

**Enforcement rules (fail closed before writes):**

1. Compare host, port, user and database. Host compares case-insensitively; port compares as a number.
2. Only an **explicitly set, non-empty** `PG*` value can conflict. Built-in defaults never do.
3. Values from `server/.env` and the process cwd `.env` count as explicit (write scripts load both via `connection-target.js` / `migrate.js` in that order: `server/.env` first, then cwd `.env`; dotenv never overrides variables already set in the shell). Shell `DATABASE_URL` or `PG*` that disagree with file-backed values are a conflict.
4. `localhost` and `127.0.0.1` are different hosts.
5. A password-only difference logs a warning; `DATABASE_URL` wins for Node. Error text never includes passwords or URLs.
6. No flag bypasses the check.

**Limit:** if both PG\* and `DATABASE_URL` name the **same** but **wrong** database, this check cannot detect it. [Database state classification](#database-state-classification) is still required.

| Entrypoint | Target resolution | Notes |
|------------|-------------------|-------|
| `e2e/scripts/bootstrap-db.sh`, `scripts/db/bootstrap-legacy-db.sh`, `scripts/db/uat-reset.sh`, `scripts/db/uat-refresh-demo.sh`, `scripts/db/check-*-equivalence.sh`, `scripts/db/regenerate-canonical.sh` | `use_connection_target` → aligned PG\* + `DATABASE_URL` for `psql` and child Node | Refuses before `DROP DATABASE` / `psql` / ledger seed |
| `server/scripts/migrate.js` (`up` and `status`), `seed-migration-ledger.js`, `seed.js`, `db/seeds/truncate-data.js` | `resolveConnectionTarget` then `createPool.js` | **`status` is not read-only** — it may create `_migrations` after the check passes |
| Application runtime (`server/bin/start.js`) | `createPool.js` only (unchanged) | No `connectionTarget` guard at app startup |

**Contract A (operator procedure):** On disposable databases, prefer **matching** PG\* and `DATABASE_URL`, or set **only one** family and let tooling derive the other. When they disagree, scripts exit non-zero before any write.

**Inherited / file-backed values:** Precedence is **shell** → `server/.env` → cwd `.env`. Both dotenv files participate in the check; `server/.env` wins over cwd `.env` for the same key. URL-only bootstrap/migrate works when shell PG\* are unset and a dotenv file names the target. CI pins both where both tools run (see `server/test/db/schemaBootstrapPaths.integration.test.js`).

| Variable pattern | Safe use |
|------------------|----------|
| PG\* only, `DATABASE_URL` unset | Bootstrap and migrate use PG\* end-to-end |
| `DATABASE_URL` only (shell PG\* unset) | Bootstrap and migrate use the URL (PG\* exported for `psql`) |
| Matching PG\* + `DATABASE_URL` | Recommended when mixing shell and Node in one workflow |
| Conflicting PG\* vs `DATABASE_URL` | Scripts **refuse** before writes — fix env, then retry |
| Dotenv-only (`server/.env` and/or cwd `.env`, shell unset) | Valid when the files name one consistent target; `server/.env` overrides cwd `.env` |
| `APP_ENV=development` refused / production | Bootstrap and destructive profiles **refused** — not a connection mismatch |

Never log passwords or full connection strings in tickets or CI output.

### Non-production bootstrap contract

Use this sequence on **disposable** databases only (`APP_ENV=development` or another value accepted by `scripts/db/lib/require-non-prod.sh`):

1. **Classify** the target using [database state classification](#database-state-classification). **Partial** or **unknown** → stop and escalate (no bootstrap, no `migrate.js up`). **Existing valid** → use `migrate.js up` / `status`, not bootstrap.
2. **Align** PG\* and `DATABASE_URL` (and any `server/.env` defaults) to the **same** database before any write.
3. **Invoke** `APP_ENV=development e2e/scripts/bootstrap-db.sh` only when state is **verified empty** and targets are aligned.
4. On later runs, `bootstrap-db.sh` branches on **`public.users` only** (same limitation as [classification](#database-state-classification)). If `users` exists but state is still **partial** or **unknown**, **stop** — do not rerun bootstrap expecting safety.

**Conflicting targets:** if PG\* and `DATABASE_URL` name different hosts, ports, users, or databases, scripts exit non-zero at step 2 with no writes (Contract **B** / D-DB-2).

### Contract A — disposable verification matrix

Automated tests in `server/test/db/connectionTarget.integration.test.js` and `server/test/scripts/connectionTargetGuards.test.js` exercise Contract **B** enforcement. The matrix below is the operator-oriented view of the same cases.

| Case | Setup | Action | Expected outcome |
|------|--------|--------|------------------|
| **PG-only** | `PGDATABASE=<disposable>`; unset `DATABASE_URL` | `APP_ENV=development e2e/scripts/bootstrap-db.sh` | Bootstrap on disposable DB via PG\* |
| **URL-only** | `DATABASE_URL` → disposable; unset shell PG\* | `APP_ENV=ci node scripts/migrate.js status` | May create `_migrations` only; no app tables on verified-empty disposable |
| **Matching** | Same host/port/user/DB in PG\* and `DATABASE_URL` | `APP_ENV=development e2e/scripts/bootstrap-db.sh` | `users` present; schema + ledger on disposable DB |
| **Conflicting** | PG\* → disposable A; `DATABASE_URL` → disposable witness B | Run bootstrap/migrate/uat-reset | Non-zero exit; **zero writes** to either database |
| **Dotenv-only** | Unset shell PG\* / `DATABASE_URL`; rely on `server/.env` | `node scripts/migrate.js status` | Uses `.env` target; may create `_migrations` — not a substitute for empty-DB classification |
| **Empty** | Fresh disposable DB; aligned PG\* + URL (or PG-only / URL-only) | `APP_ENV=development e2e/scripts/bootstrap-db.sh` | Clean bootstrap succeeds |
| **Populated** | Existing local app DB with `users` | `node scripts/migrate.js status` | Status against existing DB; witness unchanged |
| **Refused** | Aligned disposable DB | `APP_ENV=production e2e/scripts/bootstrap-db.sh` | Script exits non-zero; no bootstrap |

**Witness rule:** keep a second disposable database (**witness**) that never appears in PG\* or `DATABASE_URL` during the matrix. After all cases, `public` on the witness must still have **zero** tables.

**Idempotence:** run `APP_ENV=development e2e/scripts/bootstrap-db.sh` twice on the same aligned disposable DB; the second run must complete via migrate-only path (no duplicate snapshot failure).

**Evidence (programme #3320 P2):** local run 2026-12-29 — log without credentials at `/opt/cursor/artifacts/db-contract-a-p2-verification.log` (attach to phase PR). Host/port/user/password values were localhost dev defaults only.

## First production database (escalation — D-DB-1)

**First use of an empty production database is blocked** until the **database / operations owner** approves a controlled procedure (**D-DB-1**). This guide does **not** substitute for that approval.

Until approved, operators must **not**:

- Run `e2e/scripts/bootstrap-db.sh`, `scripts/db/bootstrap-legacy-db.sh`, or apply `db/migrations/archive/v3__initial_uuid_schema.sql` on production
- Run standalone `node server/scripts/seed-migration-ledger.js` to “catch up” an empty production database
- Assume `maybeAutoSeedMigrationLedger` inside `migrate.js up` creates schema or proves parity on an empty production target

**Routine production deploys** on an **existing** application database: production SSH backend deploy runs `node scripts/migrate.js up` only (`scripts/ci/prod-ssh-backend-deploy.sh`, assembled via `scripts/ci/prepare-prod-ssh-remote.sh`). CI audits this path with `scripts/ci/assert-prod-deploy-db-commands.sh`.

A **draft** rehearsed procedure lives in [docs/ops/first-production-db-runbook.md](docs/ops/first-production-db-runbook.md) ([#3348](https://github.com/AgathaTrack/AgathaTrack/issues/3348)). It is **not approved for execution** on production; P1 and the prohibitions above remain in force until the owner approves each run.

## Application runtime vs migration role

| Role | Purpose | Typical credentials |
|------|---------|---------------------|
| **Application runtime** | API + web serving (`server/bin/start.js`) | DML-only DB user recommended |
| **Migration runner** | `node scripts/migrate.js up` / `status` | DDL-capable user; not used for routine app traffic |

Use separate users where the host allows it. Never run bootstrap, seed, or reset tooling with production app credentials.

## Prerequisites

- PostgreSQL 14 or newer
- Node.js 22+ (CI and server dependencies; see `AGENTS.md` and `server/package-lock.json` `helmet` engines)
- The `DATABASE_URL` environment variable set
- Other server runtime variables (auth, mail, rate limits): [`docs/engineering/server-environment.md`](docs/engineering/server-environment.md)

## 1. Provision a New Database

### Option A: Managed PostgreSQL (recommended for production)

Choose any managed PostgreSQL provider (e.g. Neon, Supabase, AWS RDS, Google Cloud SQL, Azure Database for PostgreSQL, DigitalOcean). Create a database instance and note the connection string.

### Option B: Self-hosted

```bash
sudo apt install postgresql
sudo -u postgres createuser agatha_user -P
sudo -u postgres createdb agatha_track -O agatha_user
```

## 2. Set Environment Variables

The application reads connection details from a single environment variable:

```bash
export DATABASE_URL="postgresql://user:password@host:5432/database_name"
```

For SSL connections (e.g. Neon, or any provider requiring SSL):

```bash
export DATABASE_URL="postgresql://user:password@host:5432/database_name?sslmode=require"
```

Production signing secret (required when `NODE_ENV=production`; dev/CI may use a fallback):

```bash
export JWT_SECRET="your-secure-random-secret-here"
# Legacy alias still accepted:
export SESSION_SECRET="your-secure-random-secret-here"
```

See [`server/config/jwtSecret.js`](server/config/jwtSecret.js). `migrate.js` and `bin/start.js` load `server/.env` via dotenv when variables are not already set in the shell.

Optional:

```bash
export PORT=3000  # `server/bin/start.js` defaults to 3000
```

PG\* variables (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`) work when `DATABASE_URL` is unset — same resolution as [`server/lib/db/createPool.js`](server/lib/db/createPool.js).

## 3. Run Migrations

The migration runner lives at `server/scripts/migrate.js` and exposes two commands.

### Apply pending migrations (up) — for existing databases

```bash
cd server
node scripts/migrate.js up
```

This will:
- Create the `_migrations` tracking table if it does not exist
- Apply any pending `NNN_*.sql` migration files from `db/migrations/`
- Skip migrations already recorded in `_migrations`

### Show status

```bash
cd server
node scripts/migrate.js status
```

Lists every migration file with `[applied]` or `[PENDING]`.

### Migration files

Migration files live in `db/migrations/`:

- `NNN_short_name.sql` — incremental migrations applied by `up` (**production authority**)
- `db/schema/canonical.sql` — **generated** end-state snapshot; verified by `scripts/db/check-schema-equivalence.sh`
- `db/migrations/archive/v3__initial_uuid_schema.sql` — archived legacy baseline (regeneration + CI only)

**Phased bootstrap model:** [docs/pipelines/db-schema-bootstrap-plan.md](docs/pipelines/db-schema-bootstrap-plan.md)

### Bootstrap profiles (non-production)

| Profile | What you get | Command |
|---------|----------------|---------|
| **clean** | Migration head, empty app data | `APP_ENV=development e2e/scripts/bootstrap-db.sh` on an empty database |
| **uat-demo** | clean + synthetic personas | `scripts/db/uat-reset.sh` (drop DB) or `scripts/db/uat-refresh-demo.sh` (re-seed only) |

There is a single generated schema file (`db/schema/canonical.sql`). Demo data lives in `server/db/seeds/` and is applied with `node server/scripts/seed.js` — not a second canonical SQL file.

**Existing production or UAT with real data:** run `node scripts/migrate.js up` only. Do not use clean bootstrap or `uat-reset` to replace a database that holds production or customer data without a dedicated backup and migration runbook (see safeguarding rules in the bootstrap plan).

Fresh dev/E2E installs use the **clean** profile. Production deploy uses `migrate.js up` only.

1. Create the next numbered file (e.g. `021_add_feature.sql`).
2. Append the filename to `db/schema/migration-manifest.json`.
3. Run `scripts/db/regenerate-canonical.sh` and commit `db/schema/canonical.sql`.
4. Run `scripts/db/check-schema-equivalence.sh` (requires local Postgres).

Do **not** hand-edit `canonical.sql`. The runner does not support `down`; use a new forward migration to revert schema changes.

## 4. Start the Server

Build the Flutter web bundle first (`cd flutter_app && flutter build web --release --no-tree-shake-icons`), then:

```bash
cd server && node bin/start.js
```

The server will:
- Connect via `DATABASE_URL` or PG\* (through `createPool.js`)
- Serve the Flutter web build from `flutter_app/build/web` ([`server/bin/server.js`](server/bin/server.js))
- Listen on `PORT` (default **3000**) at `http://localhost:3000/` with API routes under `/backend`

Note: the server does **not** apply schema changes on startup. Run `node scripts/migrate.js up` (or non-production `e2e/scripts/bootstrap-db.sh` on a **verified empty** database) before first start.

## 5. Environments

### Development (Replit)

Replit automatically provides `DATABASE_URL` pointing to the built-in PostgreSQL instance. Set `JWT_SECRET` (or `SESSION_SECRET`) in Replit Secrets for production-like runs.

### Staging / Production

Set `DATABASE_URL` and `JWT_SECRET` in your deployment platform's environment configuration. For an existing database, run `node scripts/migrate.js up` before starting the server (SSH bundle: `scripts/ci/prod-ssh-backend-deploy.sh`).

#### Production database policy

| Allowed in production | Forbidden in production |
|----------------------|-------------------------|
| `node scripts/migrate.js up` on an **existing valid** application DB | `e2e/scripts/bootstrap-db.sh` |
| Conditional `maybeAutoSeedMigrationLedger` during `up` (ledger bookkeeping only — see [First production](#first-production-database-escalation--d-db-1)) | Standalone `node server/scripts/seed-migration-ledger.js` on empty prod |
| | `scripts/db/uat-reset.sh` |
| | `scripts/db/regenerate-canonical.sh` |
| | `node server/scripts/seed.js` |
| | `scripts/db/bootstrap-legacy-db.sh` |
| | Archived baseline SQL `db/migrations/archive/v3__initial_uuid_schema.sql` as a deploy recipe |

Production SSH migrate: `scripts/ci/prod-ssh-backend-deploy.sh`. `scripts/ci/assert-prod-deploy-db-commands.sh` scans `deploy-prod.yml`, both SSH deploy scripts and the prod SSH bundle inputs; it fails on prohibited database operations or when an SSH deploy script lacks `node scripts/migrate.js up`.

Set `APP_ENV=production` on production hosts. Destructive/bootstrap shell scripts use `scripts/db/lib/require-non-prod.sh`: they refuse when `APP_ENV`/`NODE_ENV` is missing, `production`, or when `server/.env` sets production unless the caller overrides with an explicit non-production value. Node seed/truncate code adds a second `assertNonProduction` check.

**Safeguarding:** principles P1–P5 and the **Enforced by** column in [docs/pipelines/db-schema-bootstrap-plan.md](docs/pipelines/db-schema-bootstrap-plan.md#safeguarding-principle). `assert-prod-deploy-db-commands.sh` rejects deploy workflows that reference bootstrap/seed/reset tooling (it does not prove every SSH step is migration-only). One-off production emptying is manual — [care-tick runbook](docs/ops/care-tick.md#production-reset-one-off-2026-10), not `uat-reset` or `bootstrap-db.sh`.

**Database credentials (recommended):** application runtime user — DML only (`SELECT`, `INSERT`, `UPDATE`, `DELETE`). Migration user — DDL for `migrate.js up` only; no `DROP DATABASE`. Never use superuser credentials in the app `.env`.

**Breaking schema changes:** use expand-and-contract (add → backfill → deploy code → drop in a later migration). See `docs/pipelines/db-schema-bootstrap-plan.md`.

> Replit-managed production deployments use the **Publish** flow (which provisions and migrates the production DB through the Replit UI) — do **not** run `fresh` against a Replit-managed prod DB.

### CI / deploy automation (verified entrypoints)

This repository does **not** ship a root `docker-compose.yml` or application `Dockerfile` for local full-stack runs. Use local PostgreSQL per [AGENTS.md](AGENTS.md) and the bootstrap contract above.

| Verified automation | Database step |
|---------------------|---------------|
| GitHub Actions SSH UAT/prod backend deploy | `node scripts/migrate.js up` in the remote bundle (`scripts/ci/uat-ssh-backend-deploy.sh`, `scripts/ci/prod-ssh-backend-deploy.sh`) |
| CI database tests | Disposable Postgres + pinned env in workflows (see `server/test/db/schemaBootstrapPaths.integration.test.js`) |

Do not copy generic third-party pipeline YAML into runbooks — wire your platform to run `cd server && node scripts/migrate.js up` with aligned `DATABASE_URL` / PG\* before `node bin/start.js`.

## 6. Backup & Restore

```bash
# Backup
pg_dump "$DATABASE_URL" > backup_$(date +%Y%m%d).sql

# Restore
psql "$DATABASE_URL" < backup_20260306.sql
```

## Security Notes

- Never commit `DATABASE_URL`, `JWT_SECRET`, or `SESSION_SECRET` to version control
- Use strong, unique passwords for production databases
- Enable SSL for all production connections
- Restrict database access to application servers only (firewall / VPC)
- For EU compliance, host the database in an EU region

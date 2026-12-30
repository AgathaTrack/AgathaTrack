---
title: First production database provisioning (D-DB-1)
owner: Database / Operations
audience: both
status: draft
last_updated: 2026-12-30
tags: [ops, deployment, database, postgresql]
---

# First production database provisioning (D-DB-1)

**DRAFT. NOT APPROVED FOR EXECUTION. Tracked in [#3348](https://github.com/AgathaTrack/AgathaTrack/issues/3348).**

Merging the runbook documentation into `main` does **not** authorise production execution. Each production run requires a named owner, separate written authorisation, and satisfaction of every approval condition below.

## 1. When to use this

Use this runbook **only** when provisioning a **brand-new, empty** production PostgreSQL database for Agatha Track.

| Situation | Action |
|-----------|--------|
| Production data lost or database damaged | **Restore from backup** per [prod backup & restore plan](prod-backup-restore-plan.md) — not this runbook |
| Existing valid application database | `node scripts/migrate.js up` only ([DEPLOYMENT_DB.md](../../DEPLOYMENT_DB.md)) |
| Partial provision, unknown state, or ledger/schema mismatch | **Stop and escalate** — do not bootstrap, load `canonical.sql`, or run `migrate.js up` until an owner decides |
| Recovery needed but **no usable backup** | Escalate to the owner — **never** fall through to this runbook |

## 2. Approval conditions

All nine must be satisfied **before** any production execution (copied from [#3348](https://github.com/AgathaTrack/AgathaTrack/issues/3348)):

1. A named owner, and separate authorisation for each execution.
2. Confirmation that this is a new database, not a recovery. Recovery uses restore.
3. Proof of target identity and emptiness, with deploys paused.
4. Separate migration and runtime roles, with tested grants.
5. A single-transaction schema load from a pinned release commit.
6. A full schema comparison and ledger check before the app connects.
7. A working backup and a successful test restore before real data is accepted.
8. A rehearsal on a disposable database with the same PostgreSQL version and host restrictions, including an interrupted load.
9. Abort rule: discard and recreate the database. Never repair it in place.

## 3. Execution record

Complete before starting; both operators sign each gate. **No passwords or secrets on this form.**

| Field | Value |
|-------|-------|
| Owner (name) | |
| Operator | |
| Second checker | |
| Date (UTC) | |
| Release commit SHA | |
| `PGHOST` / `PGPORT` | |
| Database name | |
| Migration role name | |
| Application role name | |
| PostgreSQL `server_version` | |
| Authorisation link (ticket / issue comment) | |
| Gate 6 — target identity (A) | PASS / FAIL |
| Gate 7 — emptiness (B) | PASS / FAIL |
| Gate 9 — schema load (D) | PASS / FAIL |
| Gate 10 — schema check E (before migrate) | PASS / FAIL |
| Gate 10 — `migrate.js up` | PASS / FAIL |
| Gate 10 — schema check E (after migrate) | PASS / FAIL |
| Gate 10 — ledger check F | PASS / FAIL |
| Gate 11 — runtime role tests | PASS / FAIL |
| Gate 12 — backup / restore scratch | PASS / FAIL |
| Gate 13 — go-live | PASS / FAIL / N/A |
| Final result | |

## 4. Prerequisites

| Requirement | Who checks | If not met |
|-------------|------------|------------|
| Release commit includes connection-target guard (**[#3323](https://github.com/AgathaTrack/AgathaTrack/issues/3323)** / D-DB-2 on `main`) **and** a second person verifies target identity before **every** write | Owner | Pick a pinned SHA that contains the guard; never run alone on production |
| Understand guard limits | Both | [#3323](https://github.com/AgathaTrack/AgathaTrack/issues/3323) refuses when PG\* and `DATABASE_URL` **conflict** (`migrate.js` exits before any write). It does **not** detect PG\* and `DATABASE_URL` **agreeing on the wrong database** — human checks (command **A**, execution record) remain mandatory |
| Release commit has **green CI** on `main` | Operator | Pick another SHA |
| `psql` and `pg_dump` client major version ≥ server major | Operator | Install matching clients |
| Backup tooling per [prod-backup-restore-plan.md](prod-backup-restore-plan.md) | Owner | **Blocks execution today** — rollout not started (status board ⬜) |
| Clean git checkout of release SHA at repo root; **no** `.env` in repo root, `server/`, or cwd | Both | Remove or rename files before load |
| `node_modules` installed under `server/` (for `migrate.js`) | Operator | `cd server && npm ci` on the pinned SHA |
| `db/schema/canonical.sql` present in checkout (not in SSH deploy bundle alone) | Operator | Deploy bundle carries manifest + migrations only — load requires full repo |
| Production deploy supplies **separate migration credentials** (`MIGRATION_DATABASE_URL`, [prod backup plan](prod-backup-restore-plan.md) Step 9) for `migrate.js up` | Owner | **BLOCKING today** — deploy runs `migrate.js up` with the **application** database settings (`scripts/ci/prod-ssh-backend-deploy.sh`), which fails for a restricted app role (`permission denied for schema public`). **Do not** widen app-role privileges; wire migration URL in deploy first |

## 5. Pause everything

| Step | Who | Command / action | Expected | On failure |
|------|-----|------------------|----------|------------|
| Disable production deploy workflow | **Owner** | GitHub → Actions → **Deploy Production** → **Disable workflow** | Workflow shows disabled | Wait until enabled path is confirmed off |
| Confirm no deploy in progress | **Owner** | Actions UI — no running prod/UAT prod dispatch | Idle | Wait for completion or cancel per owner policy |
| Stop application and cron | **Owner** | Stop Passenger app; pause `care_tick` cron | No live traffic to DB | Keep deploys disabled |
| Note UAT auto-promotion | **Operator** | Read [deploy-uat.yml](../../.github/workflows/deploy-uat.yml) | While prod workflow disabled, automatic prod dispatch **fails** — expected | Document in execution record |

## 6. Set and prove the target

**Who:** Operator runs **command A**; operator and second checker compare output to the execution record.

```bash
export PGHOST=<host> PGPORT=<port> PGUSER=<migration_role> PGDATABASE=<database>
read -rs PGPASSWORD && export PGPASSWORD
export DATABASE_URL="postgresql://${PGUSER}@${PGHOST}:${PGPORT}/${PGDATABASE}"
psql -X -At -c "SELECT current_database(), current_user, inet_server_addr(), inet_server_port(), current_setting('server_version'), pg_is_in_recovery()"
```

**Expected:** Row matches host, port, database name, migration role, PostgreSQL version, and `pg_is_in_recovery` = `f` for a writable primary.

**If it fails:** Stop — fix credentials or network; do not write.

**SSL:** If the provider requires TLS, append `?sslmode=require` to `DATABASE_URL` and `export PGSSLMODE=require`.

**Password in URL:** Do **not** put passwords in `DATABASE_URL` in tickets, logs, or this runbook. The `pg` client uses `PGPASSWORD` when the URL has no password segment (verified in disposable rehearsal). Wrong passwords are rejected at connect time.

**Step 10b:** Export `MIGRATION_DATABASE_URL` (migration role, no password in URL) when deploy provides it; otherwise use the same migration-target exports as command A for `(cd server && node scripts/migrate.js up)`.

## 7. Prove it is empty

**Who:** Operator runs **command B**; second checker confirms.

```sql
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg\_%';
```

**Expected:** `0`.

**Also:** List non-system schemas and installed extensions; record anything unexpected and escalate if not explained.

```sql
SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname NOT IN ('information_schema') ORDER BY 1;
SELECT extname FROM pg_extension ORDER BY 1;
```

**If count ≠ 0:** Abort — do not load. If this is not a verified-new database, use restore or migration paths ([§1](#1-when-to-use-this)).

## 8. Roles and privileges

**Who:** Operator as **migration role**, **before** schema load (**commands C**).

```sql
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO <app_role>;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO <app_role>;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO <app_role>;
```

**Expected:** Statements succeed.

**Host limits:** cPanel / o2switch may restrict `CREATE ROLE` or `GRANT` — **TO CONFIRM BY OWNER**. Gate 11 runtime tests decide whether the setup is acceptable.

**After schema load (still migration role):**

```sql
REVOKE ALL ON public._migrations FROM <app_role>;
```

`canonical.sql` contains no table `GRANT`s; default privileges above apply to tables created during load.

## 9. Load the schema

**Who:** Operator from **repository root** on pinned SHA (**commands D**).

```bash
test "$(git rev-parse HEAD)" = "<release_sha>" \
  && test -z "$(git status --porcelain)" \
  && psql -X -q -1 -v ON_ERROR_STOP=1 -f db/schema/canonical.sql \
  && echo "LOAD OK" || { echo "STOP: load not completed"; false; }
```

**Expected:** Prints `LOAD OK`; exit code `0`.

**Integrity:** The clean checkout of the pinned SHA (command D guard) is the integrity check before load. Schema check **E** catches a partial load if one slips through (see [§16](#16-rehearsal-evidence) cases 3 and 7).

**If load fails:** Transaction rolls back (single-transaction mode). Follow [§14](#14-abort-rule).

## 10. Verify the schema, then record the ledger

**Order is mandatory:** schema check (**E**) → `migrate.js up` → schema check (**E**) again → ledger check (**F**).

**Never** run `migrate.js up` before the first schema check passes.

**Why:** On PostgreSQL 16, an interrupted load that created `users` (and `audit_events`) but not the full schema can cause `maybeAutoSeedMigrationLedger` to record **all** manifest migrations while constraints and most tables are missing. `migrate.js status` then looks complete while schema check **E** still fails ([#3348](https://github.com/AgathaTrack/AgathaTrack/issues/3348) verified facts).

| Step | Who | Command | Expected | On failure |
|------|-----|---------|----------|------------|
| 10a Schema (before migrate) | Operator | **E** | Prints `SCHEMA OK` | Abort — §14 |
| 10b Ledger seed via runner | Operator | `(cd server && node scripts/migrate.js up)` | Exit `0`; may insert ledger rows only | Abort — §14 |
| 10c Schema (after migrate) | Operator | **E** again | `SCHEMA OK` | Abort — §14 |
| 10d Ledger manifest match | Operator | **F** | `LEDGER OK` | Abort — §14 |

**Command E** (reuse same `WORK` directory):

```bash
WORK="$(mktemp -d)"
pg_dump --schema-only --no-owner --no-privileges > "$WORK/raw.sql" \
  && node scripts/db/normalize-schema-dump.js "$WORK/raw.sql" > "$WORK/norm.sql" \
  && test -s "$WORK/norm.sql" \
  && diff -u db/schema/canonical.sql "$WORK/norm.sql" \
  && echo "SCHEMA OK" || { echo "STOP: schema check failed"; false; }
```

Check `pg_dump` exit code and non-empty `raw.sql` / `norm.sql` — two empty dumps also "match" after normalization.

**Command F** (read-only — `migrate.js up` runs only in step 10b):

```bash
psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT name FROM _migrations" > "$WORK/ledger.raw" \
  && LC_ALL=C sort "$WORK/ledger.raw" > "$WORK/ledger.txt" \
  && node -e "console.log(require('./db/schema/migration-manifest.json').incremental_migrations.join('\n'))" > "$WORK/manifest.raw" \
  && LC_ALL=C sort "$WORK/manifest.raw" > "$WORK/manifest.txt" \
  && test -s "$WORK/ledger.txt" \
  && diff "$WORK/ledger.txt" "$WORK/manifest.txt" \
  && echo "LEDGER OK" || { echo "STOP: ledger mismatch"; false; }
```

## 11. Test the runtime role

**Who:** Operator in a **separate terminal** from migration work, connected as the **application role** only.

Before any test, run `SELECT current_user;` — it must return the app role name. If not, stop.

After app-role tests, run command **E** again in the **migration-role** terminal (same `WORK` directory).

| Test | Command | Expected | On failure |
|------|---------|----------|------------|
| Read app data | `SELECT 1 FROM users LIMIT 1;` | Succeeds (table may be empty) | Abort — §14. Correct the procedure, then restart on a recreated database. |
| No DDL | `CREATE TABLE ddb1_gate11_probe(id int);` | Permission denied | Abort — §14. Correct the procedure, then restart on a recreated database. |
| No destructive DDL on `users` | `DROP TABLE users;` | Permission denied | Abort — §14. Correct the procedure, then restart on a recreated database. |
| No truncate | `TRUNCATE users CASCADE;` | Permission denied | Abort — §14. Correct the procedure, then restart on a recreated database. |
| No ledger read | `SELECT * FROM _migrations LIMIT 1;` | Permission denied | Abort — §14. Correct the procedure, then restart on a recreated database. |
| Write on app tables | Migration role: `CREATE TABLE ddb1_gate11_write_test(id int);` — then app role: `INSERT INTO ddb1_gate11_write_test VALUES (1);` | Insert succeeds | Abort — §14. Correct the procedure, then restart on a recreated database. |
| Cleanup | Migration role: `DROP TABLE ddb1_gate11_write_test;` | Dropped | — |
| Re-verify schema | **E** (migration role) | `SCHEMA OK` | Abort — §14. Correct the procedure, then restart on a recreated database. |

## 12. Backup and restore gate

**Who:** Operator (migration role on primary database). **Blocked for real prod** until [prod-backup-restore-plan.md](prod-backup-restore-plan.md) ships; still document timing when tooling exists.

| Step | Who | Action | Expected |
|------|-----|--------|----------|
| a. Backup | Operator | `pg_dump -Fc -f /path/to/pre-golive.dump` (no secrets in logs) | Exit `0`; non-empty file |
| b. Scratch DB | Operator | Create empty scratch database (same major PG version) | Database exists |
| c. Retarget scratch | Operator (**separate terminal**) | Set **both** `PGDATABASE` and `DATABASE_URL` to scratch (migration role; `PGPASSWORD`; no password in URL). Run `SELECT current_database();` | Returns scratch name |
| d. Emptiness | Operator | Command **B** on scratch | Count **`0`** |
| e. Restore | Operator | `pg_restore --exit-on-error --no-owner --no-privileges -d <scratch_db> /path/to/pre-golive.dump` | Exit `0` |
| f. Verify restore | Operator | `SELECT current_database();` again, then **E** and **F** only (still scratch terminal) | `SCHEMA OK`; `LEDGER OK` |

**Never** run `migrate.js` on the scratch database — it can refill a missing ledger and hide a bad restore.

Command **B** is required **before** restore (scratch must be empty). **Do not** expect **B** `0` after restore — the restored schema is non-empty. Without switching `PGDATABASE` / `DATABASE_URL` to scratch in step c, **E** and **F** silently test the **original** provisioned database and can pass while restore is broken.

Record backup size and restore duration on the execution record.

## 13. Go-live

| Step | Who | Action | Expected |
|------|-----|--------|----------|
| Owner sign-off | Owner | Confirms all gates PASS on execution record | Written approval |
| Start app | Owner / operator | Start Passenger with **application role** credentials only | Health check OK |
| Health | Operator | `GET /backend/health` | Success |
| Resume cron | Owner / operator | Re-enable the `care_tick` cron paused in [§5](#5-pause-everything), using **application-role** credentials, or install it per [care-tick.md](care-tick.md) if this is a new host | One scheduled run completes successfully, verified as described in [care-tick.md](care-tick.md) |
| Re-enable workflow | Owner | Enable **Deploy Production** in Actions | Enabled |
| Post-deploy migrate | Operator | Deploy runs `migrate.js up` with **`MIGRATION_DATABASE_URL`** (migration role), not app credentials | Logs show nothing to migrate |

**Go-live is not complete** until the **Resume cron** row passes (including a successful `care_tick` run per [care-tick.md](care-tick.md)).

Production deploy runs `migrate.js up` without pre-checking database state ([`scripts/ci/prod-ssh-backend-deploy.sh`](../../scripts/ci/prod-ssh-backend-deploy.sh)). Today it uses the **application** database settings only — that **blocks** go-live until [prod backup plan](prod-backup-restore-plan.md) Step 9 wires `MIGRATION_DATABASE_URL`. Gates above must be complete **before** the app connects; **do not** grant DDL to the app role as a workaround.

## 14. Abort rule

On **any** failure before go-live:

1. Stop immediately; preserve terminal logs.
2. Owner confirms target identity and that it holds **no real user data**.
3. **Drop and recreate** the database (or provision a new empty database) and restart from [§6](#6-set-and-prove-the-target).

**Never:** repair in place, hand-edit `_migrations`, re-run `canonical.sql` over a partial load, or run bootstrap shortcuts ([§15](#15-forbidden-shortcuts)).

After **real production data** exists, this runbook no longer applies — use migrate + backup/restore only.

## 15. Forbidden shortcuts

Do **not** use on production for first provision:

- `e2e/scripts/bootstrap-db.sh` / `scripts/db/bootstrap-legacy-db.sh`
- `scripts/db/uat-reset.sh`
- `node server/scripts/seed.js`
- Standalone `node server/scripts/seed-migration-ledger.js`
- Archived baseline `db/migrations/archive/v3__initial_uuid_schema.sql`
- `APP_ENV=development` or any `NODE_ENV` / `APP_ENV` override to bypass `require-non-prod.sh`

`APP_ENV=development` **bypasses** non-production guards — irrelevant on production hosts but must not be used to justify bootstrap tooling.

## 16. Rehearsal evidence

Disposable rehearsal on **PostgreSQL 16** (`localhost`), commands verified at merge commit `0248a310fa8e988f0f7572d42df9446492b17fa9` (pushed; see PR #3350 comment). Clean worktree at that SHA; roles/databases prefixed `ddb1_`. Commands D / E / F: fail-closed guards; read-only **F**.

**This rehearsal does not satisfy approval condition 8** (production PostgreSQL major version and host permission limits were not reproduced).

| # | Case | Expected | Result |
|---|------|----------|--------|
| 1 | Full procedure §§6–11 | All gates pass | **PASS** |
| 2 | `canonical.sql` cut after `users` + failing SQL, `psql -1` | Non-zero exit; 0 user objects | **PASS** (exit 3) |
| 3 | Same cut without failing SQL | Load exit 0; check **E** fails | **PASS** |
| 4 | `migrate.js up` on case 3 DB | Ledger complete; **E** still fails | **PASS** |
| 5 | `migrate.js up` on empty DB | Fails; `_migrations` exists; **B** ≠ 0 | **PASS** |
| 6 | `pg_dump -Fc` → scratch retarget; **B** `0` before restore; restore; **E** + **F** on scratch | **B** `0` before restore; **E** and **F** pass after | **PASS** |
| 7 | Wrong SHA in command D | Non-zero exit; 0 objects | **PASS** (exit 1) |
| 8 | **E** + **F** on empty database | Both fail | **PASS** |
| 9 | `migrate.js up` as app role | Permission denied (non-zero) | **PASS** (exit 1) |
| 10 | `PGDATABASE` ≠ database in `DATABASE_URL`; `migrate.js up` | Refuses; no writes to either witness DB | **PASS** |

Credential-free log pasted in [PR #3350](https://github.com/AgathaTrack/AgathaTrack/pull/3350) comment (2026-12-30 rerun).

## 17. Open items for the owner

| Item | Status |
|------|--------|
| Production PostgreSQL exact version | **TO CONFIRM BY OWNER** |
| Host permissions for roles, `GRANT`, default privileges (o2switch cPanel) | **TO CONFIRM BY OWNER** |
| Named database / operations owner and standing second checker | **TO CONFIRM BY OWNER** |
| Backup tooling readiness ([prod-backup-restore-plan.md](prod-backup-restore-plan.md)) | Not started — **blocks execution** |
| Connection-target guard ([#3323](https://github.com/AgathaTrack/AgathaTrack/issues/3323) on `main`) | Shipped — still require pinned release **including** the guard, second-person verification, and awareness that matching env on the **wrong** database is not auto-detected |
| Whether restore scratch database can be created on production host | **TO CONFIRM BY OWNER** |
| `MIGRATION_DATABASE_URL` in production deploy ([prod backup plan](prod-backup-restore-plan.md) Step 9) | **BLOCKING** — not implemented; app-only deploy URL breaks post-go-live `migrate.js up` for restricted app roles |

## Related documentation

- [DEPLOYMENT_DB.md](../../DEPLOYMENT_DB.md) — classification, routine `migrate.js up`, prohibitions
- [db-schema-bootstrap-plan.md](../pipelines/db-schema-bootstrap-plan.md) — safeguarding P1 (unchanged until owner approves execution of this runbook)
- [#3320](https://github.com/AgathaTrack/AgathaTrack/issues/3320) — documentation programme (escalation context)
- [#3348](https://github.com/AgathaTrack/AgathaTrack/issues/3348) — D-DB-1 decision tracking
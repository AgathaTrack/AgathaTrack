---
title: Server environment variables
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [engineering, server, configuration]
---

# Server environment variables

Canonical reference for **runtime** configuration read by the Node.js API under `server/`. Database **connection targeting** and bootstrap classification live in [`DEPLOYMENT_DB.md`](../../DEPLOYMENT_DB.md) — align `PG*` and `DATABASE_URL` there before any bootstrap or migrate.

**Precedence (runtime):** Variables already set in the process environment (shell, Passenger, Replit Secrets) win over values loaded from `server/.env` and then `cwd/.env` via [`server/config/loadEnv.js`](../../server/config/loadEnv.js). Host presets logged at startup: `JWT_SECRET`, `SESSION_SECRET`, `PGHOST`, `PGDATABASE`, `NODE_ENV`.

**Sensitivity:** `secret` = credential or signing key; `internal` = operational/token; `public` = non-secret behaviour flags.

## Reconciliation checklist (audit 15)

Every name below is referenced from tracked non-test server application code (`git grep process.env` / `env()` wrappers) or documented legacy aliases. CI-only names used only under `server/test/` are listed in §Test-only and are not required in production templates.

| Name | Source module | Purpose |
|------|---------------|---------|
| API_RATE_LIMIT_MAX | `server/config/rateLimit.js` | Max requests per API window |
| API_RATE_LIMIT_WINDOW_MS | `server/config/rateLimit.js` | API rate-limit window (ms) |
| APP_ENV | `server/lib/care/occurrence/careAsOf.js`, `server/lib/support/outbox/config.js`, `server/scripts/lib/guard-non-prod.js` | Deployment lane (`development` / `uat` / `production`) |
| APP_PUBLIC_URL | `server/lib/email/branding.js`, mail templates | Public site URL (no trailing slash) |
| AUDIT_COLD_DAYS | `server/config/observability.js` | Audit retention cold tier (days) |
| AUDIT_HOT_DAYS | `server/config/observability.js` | Audit retention hot tier (days) |
| AUDIT_PSEUDONYM_SALT | `server/config/observability.js` | Pseudonymization salt (falls back to JWT secret) |
| AUDIT_WARM_DAYS | `server/config/observability.js` | Audit retention warm tier (days) |
| AUTH_RATE_LIMIT_MAX | `server/config/rateLimit.js` | Auth endpoint max per window |
| AUTH_RATE_LIMIT_TEST | `server/config/rateLimit.js` | Set `1` to exercise auth limiter in tests |
| AUTH_RATE_LIMIT_WINDOW_MS | `server/config/rateLimit.js` | Auth rate-limit window (ms) |
| CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION | `server/lib/careIntelligence/projectionRolloutFlag.js` | `true` disables inbox projection writes |
| CARE_INTELLIGENCE_INTERNAL_EVAL | `server/routes/careIntelligence/reviewRelevanceRouter.js` | `1` allows internal eval route in production |
| CARE_INTELLIGENCE_PROJECTION_V2 | `server/lib/careIntelligence/projectionRolloutFlag.js` | Legacy test alias; prefer DISABLE flag |
| CARE_INTELLIGENCE_TTL_REUSE | `server/lib/careIntelligence/ttlReuseFlag.js` | `true` enables TTL reuse of stored evaluations |
| CARE_PROGRESSION_INTERNAL_EVAL | `server/routes/careProgression/reEvaluateRouter.js` | `1` allows internal re-eval in production |
| CLEANUP_JOBS_LEASE_MS | `server/lib/jobs/cleanupJobsApi.js` | Background cleanup lease (ms) |
| CLEANUP_JOBS_POLL_MS | `server/lib/jobs/cleanupJobsRunner.js` | Cleanup poll interval (ms) |
| CLEANUP_JOBS_RUNNER | `server/lib/jobs/cleanupJobsRunner.js` | `off` disables cleanup runner |
| CORS_ALLOWED_ORIGINS | `server/config/security.js` | Comma-separated allowed origins; prod denies cross-origin if unset |
| DATABASE_URL | `server/lib/db/createPool.js` | Postgres URL; takes precedence over `PG*` when set |
| E2E | `server/lib/care/occurrence/careAsOf.js`, `server/config/securityHeaders.js` | `1` enables local E2E behaviour |
| E2E_BYPASS_ALLOWED | `server/config/e2eBypass.js` | Must be `true` with token for test bypass |
| E2E_BYPASS_TOKEN | `server/config/e2eBypass.js` | Shared secret for E2E auth bypass |
| ENABLE_FROZEN_DOMAINS | `server/lib/frozenDomains.js` | `true` mounts frozen-domain routes |
| HEALTH_UPLOAD_DIR | `server/lib/privateHealthStorage.js` | Legacy health upload path override |
| HOUSEHOLD_INVITE_RATE_LIMIT_MAX | `server/config/rateLimit.js` | Household invite max per window |
| HOUSEHOLD_INVITE_RATE_LIMIT_WINDOW_MS | `server/config/rateLimit.js` | Household invite window (ms) |
| JWT_SECRET | `server/config/jwtSecret.js` | JWT signing secret (**required in production**) |
| LOG_LEVEL | `server/lib/logger.js` | `debug` / `info` (default info in prod) |
| NODE_ENV | `server/config/security.js`, mail, auth | `development` / `test` / `production` |
| ORG_UPLOAD_DIR | `server/lib/servePublicUpload.js` | Public org asset directory |
| PASSENGER_APP_ENV | `server/bin/start.js` | Passenger-detected entry mode |
| PET_PHOTO_UPLOAD_DIR | `server/lib/servePublicUpload.js` | Pet photo public upload root |
| PGDATABASE | `server/lib/db/createPool.js` | Postgres database name |
| PGHOST | `server/lib/db/createPool.js` | Postgres host |
| PGPASSWORD | `server/lib/db/createPool.js` | Postgres password |
| PGPORT | `server/lib/db/createPool.js` | Postgres port |
| PGUSER | `server/lib/db/createPool.js` | Postgres user |
| PHUSION_PASSENGER | `server/bin/start.js` | Set when running under Passenger |
| PORT | `server/bin/start.js` | HTTP listen port (default **3000**) |
| POSTHOG_HOST | `server/config/observability.js` | PostHog API host |
| POSTHOG_PERSONAL_API_KEY | `server/config/observability.js` | PostHog personal API key (**secret**) |
| POSTHOG_PROJECT_ID | `server/config/observability.js` | PostHog project id |
| PRIVATE_HEALTH_UPLOAD_DIR | `server/lib/privateHealthStorage.js` | Private health document storage root |
| PRIVATE_SUPPORT_SCREENSHOT_DIR | `server/lib/support/screenshots/storage.js` | Support screenshot storage root |
| PUBLIC_ACCESS_MODE | `server/config/publicAccess.js` | `open` / `coming_soon` gating |
| REVENUECAT_API_BASE | `server/config/revenuecat.js` | RevenueCat REST base URL (default `https://api.revenuecat.com/v1`) |
| REVENUECAT_SECRET_API_KEY | `server/config/revenuecat.js` | RevenueCat secret API key (**secret**); unset disables server-side subscriber deletion on account erasure |
| SEED_CARE_CLOCK | `server` seed scripts / care fixtures | Fixed clock for deterministic seeds |
| SESSION_SECRET | `server/config/jwtSecret.js` | Legacy alias for `JWT_SECRET` |
| STATIC_UPLOAD_RATE_LIMIT_MAX | `server/config/rateLimit.js` | Static upload max per window |
| STATIC_UPLOAD_RATE_LIMIT_WINDOW_MS | `server/config/rateLimit.js` | Static upload window (ms) |
| SUPPORT_GITHUB_REPO | `server/lib/support/outbox/config.js` | `owner/repo` for support outbox |
| SUPPORT_GITHUB_TOKEN | `server/lib/support/outbox/config.js` | GitHub token for outbox (**secret**) |
| SUPPORT_REPLY_TO | `server/config/mail.js` | Reply-To for support mail |
| TZ | `server/lib/db/createPool.js` | Optional Postgres session timezone |
| TZ_SHIFT_REPAIR_FORCE_APPLY | `server/lib/care/repair/tzShiftApplyGate.js` | Break-glass `1`/`true` for tz repair apply |
| UAT_MAIL_FROM | `server/config/mail.js` | SMTP From header |
| UAT_MAIL_PASS | `server/config/mail.js` | SMTP password (**secret**); alias `UAT_mail_pass` |
| UAT_MAIL_USER | `server/config/mail.js` | SMTP user (**secret**); alias `UAT_mail_user` |
| UAT_SMTP_HOST | `server/config/mail.js` | SMTP host; unset → JSON transport in dev/test |
| UAT_SMTP_PORT | `server/config/mail.js` | SMTP port (default 465) |
| UAT_SMTP_SECURE | `server/config/mail.js` | `true`/`false` TLS mode |

### Test-only / CI (not in `.env.example`)

| Name | Where used |
|------|------------|
| GOVERNANCE_FIXTURE_SERVER_ROOT | `server/test/architecture/serverDirection.test.js`, `transactionOwnership.test.js`; fixture harness in `scripts/test/architecture-checkers.fixture.test.mjs` |
| SCHEMA_EQUIV_DATABASE | `server/test/db/schemaEquivalence.integration.test.js` |
| CARE_PROPERTY_SEED | `server/test/db/careOccurrences.property.integration.test.js` |

## Groups (detail)

### PostgreSQL (`PG*` / `DATABASE_URL`)

See [`DEPLOYMENT_DB.md` §Connection targeting](../../DEPLOYMENT_DB.md#connection-targeting-pg-variables-vs-database_url). Defaults in dev: `user` / `password` / `localhost:5432` / `agatha_db` when unset.

### Authentication

| Variable | Default | Required when | Sensitivity |
|----------|---------|---------------|-------------|
| `JWT_SECRET` | dev fallback if `NODE_ENV` ≠ production | `NODE_ENV=production` | secret |
| `SESSION_SECRET` | same as JWT if set | production if `JWT_SECRET` unset | secret |

### HTTP / process

| Variable | Default | Units | Notes |
|----------|---------|-------|-------|
| `PORT` | `3000` | TCP port | Replit deploy uses `5000` in `.replit` run line only |
| `NODE_ENV` | — | — | Drives error redaction and mail transport |
| `APP_ENV` | — | — | Non-production guard for destructive scripts |
| `LOG_LEVEL` | `debug` / `info` | — | |

### CORS

| Variable | Default | Required when | Dev/test |
|----------|---------|---------------|----------|
| `CORS_ALLOWED_ORIGINS` | permissive (non-prod) / deny (prod) | cross-origin API in production | local Flutter dev server |

### Rate limits (four families)

All use `WINDOW_MS` (milliseconds) and `MAX` (integer requests). Skipped when `NODE_ENV=test` or `E2E=1`, except `AUTH_RATE_LIMIT_TEST=1` forces auth limiter in tests.

| Family | Prefix |
|--------|--------|
| Auth | `AUTH_RATE_LIMIT_` |
| General API | `API_RATE_LIMIT_` |
| Household invites | `HOUSEHOLD_INVITE_RATE_LIMIT_` |
| Static uploads | `STATIC_UPLOAD_RATE_LIMIT_` |

### Upload directories

| Variable | Role | Default layout |
|----------|------|----------------|
| `PRIVATE_HEALTH_UPLOAD_DIR` | Health documents | under server storage helper |
| `HEALTH_UPLOAD_DIR` | Legacy health path | fallback |
| `PRIVATE_SUPPORT_SCREENSHOT_DIR` | Support screenshots | |
| `ORG_UPLOAD_DIR` | Org public files | |
| `PET_PHOTO_UPLOAD_DIR` | Pet photos | |

### Mail (SMTP via `mail.js` wrapper)

Reads `UAT_SMTP_*` and `UAT_MAIL_*` through `env()` with legacy lowercase aliases. Unconfigured SMTP in non-production uses JSON transport (no network send).

### Support outbox

`SUPPORT_GITHUB_REPO` enables GitHub issue creation; token via `SUPPORT_GITHUB_TOKEN`. `getSupportEnvironmentValue()` maps `APP_ENV` `uat`/`production` to org issue fields.

### E2E local testing

| Variable | When set |
|----------|----------|
| `E2E=1` | Relaxed headers, care-as-of test clock |
| `E2E_BASE_URL` | **Playwright** base URL (set in shell, not read by server) |
| `E2E_BYPASS_*` | Optional auth bypass (never in production) |

### Observability / feature flags

PostHog trio optional. Care intelligence flags default to production-safe behaviour; internal eval routes require explicit `*_INTERNAL_EVAL=1` in production.

## Template

Copy [`server/.env.example`](../../server/.env.example) to `server/.env` for local work — it lists the most common keys only; this document is the full inventory.

## Decision log

| Date | Decision |
|------|----------|
| 2026-12-30 | SETUP #3342 — canonical env doc; name-by-name reconciliation table added |
| 2026-12-30 | Added RevenueCat variables introduced by #3362 |
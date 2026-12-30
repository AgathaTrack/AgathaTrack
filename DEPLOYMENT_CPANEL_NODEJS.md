---
title: Deployment Guide to cPanel Node.js
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [deployment,operations]
---
# Deployment Guide to cPanel Node.js

## Prerequisites Checklist

✅ **Already Configured in cPanel (o2switch / CloudLinux nodevenv):**
- Node.js 22.x runtime (e.g. 22.22.3)
- Application root: `uat.agathatrack.com/backend` (on disk: `~/uat.agathatrack.com/backend`)
- Application URL: `uat.agathatrack.com`
- Application startup file: **`bin/start.js`** (see §4 — do **not** use `bin/server.js` on cPanel)
- Environment variables configured:
  - `PGDATABASE`: your_db_name
  - `PGHOST`: localhost
  - `PGPASSWORD`: your_db_password
  - `PGPORT`: 5432
  - `PGUSER`: your_db_user
  - `PORT`: 3000

## Additional Requirements

### 1. **Install Node.js Dependencies**

On o2switch / CloudLinux, **do not** run bare `npm install` in the application root.

Use **cPanel → Setup Node.js App → Run NPM Install** (creates `backend/node_modules` as a symlink into `~/nodevenv/...`).

See `docs/pipelines/uat-backend-node-modules-runbook.md` for recovery steps and forbidden commands.

### 2. **Verify database migration**

Canonical database operations live in [**DEPLOYMENT_DB.md**](DEPLOYMENT_DB.md): state classification, connection targeting (PG\* vs `DATABASE_URL`), non-production bootstrap, and production policy.

**Existing UAT/production application database** (schema already present): run migrations only from SSH or a file-backed shell — Passenger does not inherit cPanel variables for one-off jobs.

```bash
cd server
# Set DATABASE_URL or PG* to the target database (see DEPLOYMENT_DB.md).
node scripts/migrate.js status   # ledger view; may CREATE _migrations if missing — classify DB state first (DEPLOYMENT_DB.md)
node scripts/migrate.js up       # apply pending incrementals from db/migrations/
```

Align PG\* and `DATABASE_URL` to the **same** database before any migrate invocation — set **only one** family, or make host, port, user and database match exactly in the backend `.env` and the SSH shell. If they disagree, `migrate.js` **refuses before any write** ([#3323](https://github.com/AgathaTrack/AgathaTrack/issues/3323) / D-DB-2). Confirm UAT and production env before merging deploys that include this guard.

**First use of an empty production database** is **blocked** pending owner approval (**D-DB-1** in DEPLOYMENT_DB.md). A **draft** procedure is in [docs/ops/first-production-db-runbook.md](docs/ops/first-production-db-runbook.md) — **not approved for execution**. Do **not** apply archived baseline SQL or bootstrap scripts on production from this guide.

**Non-production disposable databases:** use `APP_ENV=development e2e/scripts/bootstrap-db.sh` only when DEPLOYMENT_DB.md classifies the target as **verified empty** and env is aligned.

Production SSH deploy runs `node scripts/migrate.js up` via `scripts/ci/prod-ssh-backend-deploy.sh` ([`DEPLOYMENT_DB.md` — routine production](DEPLOYMENT_DB.md#first-production-database-escalation--d-db-1)).

### 3. **Configuration and secrets (Passenger vs file-backed processes)**

Use a **hybrid** model on cPanel: Passenger should receive secrets from the **managed Node.js app environment**; a backend `.env` file is for **non-Passenger** processes that do not inherit that environment.

| Operator scenario | Required guidance |
|-------------------|-------------------|
| Passenger receives all required values through cPanel | Configure **cPanel → Setup Node.js App → Environment variables**. Do **not** copy secrets into a backup `.env` solely for Passenger. After **Restart**, confirm the app starts and production JWT configuration is satisfied (see below) without printing secret values. |
| SSH deploy helper, `migrate.js`, cron (`care_tick.js`), or another non-Passenger job needs a file | Confirm that process’s **own** working directory and environment. Keep a `.env` only if that process loads it (`server/config/loadEnv.js`, `server/scripts/migrate.js`, `server/scripts/care/care_tick.js`). Limit file contents to what that process needs. **Never** assume an SSH shell inherits Passenger’s cPanel variables — `migrate.js` documents that SSH runs do not. |
| A file is required and every necessary reader can run as its verified owner | Use mode **`0600`** on that file after confirming owner, parent-directory traversal, ACLs, and which identity deploy writes use. Re-check after deployment. UAT SSH backend deploy may create or update `backend/.env` and set **`chmod 600`** after writes (`scripts/ci/uat-e2e-env.lib.sh`). |
| Ownership is unknown, or a required reader cannot use an owner-only file | **Stop** the host change. **Never** fall back to world-readable modes (for example `0644` on `.env`). Hosting and security owners must decide how that process receives configuration (managed environment or an approved owner arrangement). This guide does not prescribe a permission exception. |

**JWT / production startup:** The backend resolves the signing key as `JWT_SECRET || SESSION_SECRET`. When `NODE_ENV=production`, the server **refuses to start** if neither is set. Generate a strong value with `openssl rand -hex 32` and set it in the **cPanel environment** for Passenger (and in `.env` only when a file-backed process also needs it). Outside production a dev/test fallback allows local runs and CI without extra setup.

`loadEnv.js` loads `server/.env` (and a distinct cwd `.env` when present) and logs which keys were already preset on the host environment — useful when debugging hybrid configuration without exposing values.

**Owner action (separate from this guide):** If the legacy `chmod 644` recommendation on `.env` may have been applied, hosting and security owners should assess current and historical file access privately and record outcomes in a restricted channel. This guide correction does not establish exposure or safety and does not block publication.

#### Operator verification checklist — UAT (`~/uat.agathatrack.com/backend`)

**Read-only:** record observations only. Do not change configuration or permissions, restart applications, run `chmod`, or perform host investigation beyond what your role already authorizes. **Do not** paste secrets into tickets or PRs.

1. **Configuration source:** List whether Passenger uses cPanel env only, `.env` only, or both; which keys live where (names only).
2. **Process users:** Passenger/nodevenv user; user used for SSH/cron/migrate on this host.
3. **File readers:** For each process that reads `backend/.env`, confirm working directory and load path.
4. **Deploy writer:** Note whether GitHub Actions SSH deploy updates `.env` (E2E flags) and sets mode **600** after writes.
5. **Owner, mode, parent path, ACLs:** Record effective owner and mode on `.env` (if present); note parent directory permissions without changing them in this exercise.
6. **Startup evidence:** From existing cPanel error/debug logs or recent deploy output, verify the app has started successfully; note HTTPS `/backend/health` result per §8 (`{"status":"OK"}`) or the last known good check. For an intentional **Restart**, use §8 only when that operation is separately authorized — not as part of this checklist.
7. **Jobs:** Confirm migrate/cron behavior matches whether `.env` is required for those entrypoints.

Do **not** delete `.env` only because Passenger uses managed variables — non-Passenger jobs may still need it.

#### Operator verification checklist — PROD (`~/agathatrack.com/backend`)

**Read-only** (same rules as UAT). Repeat the same seven steps **independently** for production. UAT outcomes do not substitute for prod verification.

### 3b. **Password reset email (SMTP)**

In production, forgot-password must send the 6-digit reset code by email when SMTP is configured. Configure a sender mailbox in cPanel (**Email Accounts**), then set these variables in the **Node.js app environment** (Passenger) and/or in `.env` when a file-backed process needs them — names align with `server/config/mail.js`:

```
UAT_SMTP_HOST=your-server.o2switch.net
UAT_SMTP_PORT=465
UAT_SMTP_SECURE=true
UAT_MAIL_USER=noreply@uat.agathatrack.com
UAT_MAIL_PASS=your-email-account-password
UAT_MAIL_FROM=Agatha Track <noreply@uat.agathatrack.com>
APP_PUBLIC_URL=https://uat.agathatrack.com
```

- `APP_PUBLIC_URL` is the public site URL (no trailing slash) used in branded email links and footers.

**o2switch notes:**
- Use the server hostname from your “Bienvenue chez o2switch” email (`*.o2switch.net`), not always `mail.yourdomain.com`, to avoid SSL certificate errors.
- Port **465** requires `UAT_SMTP_SECURE=true`. If `UAT_SMTP_SECURE` is omitted, the app defaults to secure when the port is 465.
- `UAT_MAIL_USER` must be the **full email address**; the password is the mailbox password (not your cPanel login).
- Legacy names `UAT_mail_user` / `UAT_mail_pass` still work if already set.

**Production API behavior for `POST /backend/api/auth/forgot-password`:** The public response uses one generic message for every successful-looking outcome so callers cannot infer whether an account exists. Development may expose a reset `code` in JSON — production does not.

| Request or outcome | HTTP | Public response | Operator interpretation |
|--------------------|------|-----------------|-------------------------|
| Email missing | 400 | Validation error | Fix the client request. |
| Unknown email | 200 | `{"message":"If that email exists, a reset code has been sent."}` | No reset email is sent. |
| Mail submission succeeds | 200 | Same generic `message` | Submission does not prove inbox delivery. |
| Sending throws | 200 | Same generic `message` | Server logs `Password reset email failed.` and **attempts** to delete the new token. |
| Sending and cleanup both throw | 200 | Same generic `message` | Both failures are logged (`Password reset email failed.` and `Failed to remove password reset token after email failure.`). A token may remain — escalate cleanup failure privately. |

These rows do not enumerate every possible server error. A proposal to return **500** on mail failure requires separate product and security review and is **not** part of this guide.

**Diagnostics (no account enumeration):** Compare configured `UAT_SMTP_HOST`, `UAT_SMTP_PORT`, `UAT_SMTP_SECURE`, `UAT_MAIL_USER`, `UAT_MAIL_FROM`, and credential variable **names** against `server/config/mail.js`. In cPanel error logs, search for the redacted signatures above — do **not** paste raw SMTP errors, addresses, tokens, or passwords into issues or PRs. Never infer account existence or delivery from HTTP **200**.

After changing SMTP values, **Restart** the Node.js app.

### 4. **Application startup file (important)**

On o2switch/cPanel, CloudLinux runs the startup file as a **script** (`node <startup-file>`). Use:

| File | Role |
|------|------|
| **`bin/start.js`** | **cPanel startup file** — loads env, imports the Express app, calls `listen()` on `PORT` |
| `bin/server.js` | App module (routes, `/backend/health`) — used by Jest and `start.js`; **not** a cPanel startup file |

Set **Fichier de démarrage** to **`bin/start.js`**.

**Do not** point cPanel at `bin/server.js`: it only exports the Express app (ESM `export default`) and never calls `listen()`, so Passenger/nodevenv will hang or fail to spawn.

**No top-level `await` in `bin/start.js`:** Passenger’s internal loader uses `require()` on the startup file. Top-level `await` makes Node throw `ERR_REQUIRE_ASYNC_MODULE` and the site returns a Passenger 500 (manual `node bin/start.js` in SSH still works). Use an `async function` plus `.catch()` instead. CI enforces this via `node scripts/check_cpanel_startup_entry.js`.

**Production mode** in cPanel is fine with `bin/start.js` — it sets `NODE_ENV=production` for error redaction, JWT enforcement, and SMTP.

### 5. **Set Correct File Permissions**
Ensure executable startup and sensible permissions on dependencies metadata:

```bash
chmod 755 ~/uat.agathatrack.com/backend/bin/start.js
chmod 644 ~/uat.agathatrack.com/backend/package.json
```

When a `backend/.env` file is **required** for non-Passenger processes (§3) and all readers share the verified owner, set **`chmod 600`** on that file after confirming owner, parent-directory traversal, and ACLs. **Do not** use `0644` on `.env`. If readers or ownership are unclear, stop and involve hosting/security owners — do not loosen file mode in this guide.

### 6. **CORS and public URLs**

The Flutter web app is served **same-origin** with the API under `/backend/…`. In production, cross-origin browser access is denied unless `CORS_ALLOWED_ORIGINS` lists explicit origins (`server/config/security.js`). **Do not** relax CORS or expose a separate public API on raw port **3000** for browser testing — use HTTPS on the site vhost, for example `https://uat.agathatrack.com/backend/health`.

Passenger may still listen on an internal `PORT` (often 3000) behind the reverse proxy; operators validate the **public** HTTPS paths only unless o2switch documentation for your account says otherwise.

### 7. **SSL/TLS (HTTPS)**
If using HTTPS, cPanel typically handles this. The backend should work with or without SSL.

### 8. **Restart the Application**
In cPanel, click "Restart":
- Go to **Node.js App Manager**
- Select your application
- Click **Restart**

Then verify (certificate verification enabled — no `-k`):

```bash
curl -sS https://uat.agathatrack.com/backend/health
```

Expected response: `{"status":"OK"}`

### 9. **GitHub Actions SSH (optional)**

UAT behavior is implemented in `.github/workflows/deploy-uat.yml` with `scripts/ci/uat-ssh-backend-deploy.sh` and post-deploy gates in `scripts/ci/assert-uat-gates.sh`. This section is an **operator decision table**, not a substitute for RELEASE-owned workflow definitions.

#### When `UAT_SSH_ENABLED` is not `true`

| Situation | What happens | Operator follow-up |
|-----------|--------------|-------------------|
| Push-triggered deploy | Job **warns**; `backend/node_modules` symlink invariant checks are **skipped**; FTP deploy may still complete | Set `UAT_SSH_ENABLED=true` in GitHub **Environments → UAT → Variables** before relying on automated drift protection |
| Manual `workflow_dispatch` without bypass | Job **fails** at SSH invariant enforcement unless `allow_unverified_deploy=true` | Prefer enabling SSH invariants; emergency bypass requires documented owner follow-up per `docs/pipelines/uat-backend-node-modules-runbook.md` — do not treat bypass as normal operations |

#### When `UAT_SSH_ENABLED=true`

| Situation | What happens | Operator follow-up |
|-----------|--------------|-------------------|
| Missing `UAT_CPANEL_API_TOKEN` / SSH secrets | `configured=false`; SSH steps **skipped** with warnings; FTP may still upload files | Add secrets under **GitHub → Environments → UAT**; restart may require cPanel **Run NPM Install** + **Restart** |
| Whitelist clear/add/verify steps | `continue-on-error: true` — connectivity prep may soft-fail | Read workflow warnings; fix API token / firewall whitelist before expecting SSH deploy |
| **UAT backend deploy via SSH** succeeds | Hard step (no `continue-on-error`); runs `uat-ssh-backend-deploy.sh` | Confirm logs show deploy begin/end and invariant OK lines |
| **UAT backend deploy via SSH** fails | Deploy job **fails** (hard step) even if FTP succeeded — typical on **manual** `workflow_dispatch` when SSH proof is required | Fix SSH path before expecting smoke/E2E to pass; inspect `UAT_SSH_DEPLOY_BEGIN` / `END` logs |
| Deploy proofs missing while SSH invariant enforced | Deploy may still complete with warnings on **push**-triggered runs, but **`pre_smoke_ok`** / **`deploy_verification`** outputs reflect missing proof | Treat missing proof as a deploy defect; do not assume FTP success means backend restart or invariants passed |

**SSH deploy proofs vs smoke job (`deploy-uat.yml`):** The **Build and deploy to UAT** job uses `environment: UAT`, so it reads **`UAT_SSH_ENABLED` from the UAT environment**. The **UAT post-deploy smoke** job does **not** declare `environment: UAT`; its “Require UAT SSH deploy proofs before smoke” step runs only when workflow-level `vars.UAT_SSH_ENABLED == 'true'`. If the variable is set only on the UAT environment (not at repository scope), the deploy job may enforce SSH invariants while the smoke job’s proof gate **does not run** — operators must not equate “smoke started” with “SSH proofs were enforced upstream.” **RELEASE ownership:** reconcile smoke (and related aggregate gates) with the UAT environment variable model; this guide does not change workflows.

| Smoke job context | Condition | What happens / operator follow-up |
|-------------------|-----------|-----------------------------------|
| Smoke proof gate active (`vars.UAT_SSH_ENABLED` visible to smoke job) | `pre_smoke_ok` not `true` | Smoke job **fails** (hard) — common when manual deploy expected SSH proof and deploy did not emit it |
| Smoke proof gate skipped (`vars.UAT_SSH_ENABLED` not `true` in smoke job context) | Deploy may have warned on push or failed on manual dispatch | Read **deploy** job summary and `deploy_verification` / `pre_smoke_ok` outputs; HTTP smoke alone does not prove SSH invariants |

**Migrations over SSH (`UAT_AUTO_MIGRATE`):**

| Variable | SSH backend deploy behavior |
|----------|-----------------------------|
| `UAT_AUTO_MIGRATE=true` | Runs `node scripts/migrate.js up` before collecting status |
| Not `true` | Runs **`migrate.js status` only**; pending migrations emit workflow warnings |

**Prod-ready migration gate (`assert-uat-gates.sh`):** When live status is collected (`MIGRATE_STATUS_COLLECTED=true`):

- **0 pending** → migration check **passes**
- **&gt; 0 pending** → `migrate_gate=fail` (blocks **prod-ready**), including when auto-migrate was enabled but migrations remain
- **Invalid pending count** → fail
- Status **not collected** → migration check **skipped** (deploy/smoke gates still apply)

Typical SSH deploy path when enabled and configured:

1. Whitelist the GitHub runner IP via o2switch **SshWhitelist** API ([docs](https://faq.o2switch.fr/cpanel/outils/exception-parefeu/))
2. Run `scripts/ci/uat-ssh-backend-deploy.sh` (Passenger restart trigger, optional migrate, E2E env lines on `.env` with mode **600** when written)
3. Remove the runner IP from the whitelist when the job finishes

**Do not** run `npm ci` over SSH on o2switch — it creates a real `backend/node_modules` folder and breaks CloudLinux's symlink. When `package.json` / `package-lock.json` change, use cPanel **Exécuter NPM Install** after deploy.

**PROD environment secrets required for SSH (o2switch firewall whitelist):**

| Secret | Where to get it |
|--------|-----------------|
| `PROD_CPANEL_API_TOKEN` | cPanel → **Security → Manage API Tokens** → Create (copy once) |
| `PROD_SSH_HOST` | Server hostname (e.g. `grenouille.o2switch.net`) |
| `PROD_SSH_USER` | cPanel username (e.g. `bixo5840`) |
| `PROD_SSH_PRIVATE_KEY` | Deploy SSH private key |
| `PROD_SSH_PASSPHRASE` | Optional (only if key has passphrase) |
| `PROD_SSH_PORT` | Optional (default `22`) |

Add these under **GitHub → Settings → Environments → PROD → Environment secrets**.

When `deploy-prod.yml` runs with `PROD_DEPLOY_ENABLED=true`, the workflow:

1. Whitelists the GitHub runner IP via o2switch **SshWhitelist** API ([docs](https://faq.o2switch.fr/cpanel/outils/exception-parefeu/))
2. Runs `node scripts/migrate.js up` and `touch tmp/restart.txt` over SSH (no `npm ci` on CloudLinux)
3. Removes the runner IP from the whitelist when the job finishes

**Do not** run `npm ci` over SSH on o2switch — use cPanel **Run NPM Install** when `package.json` changes.

**Note:** `remove_all` at deploy start clears existing SSH whitelist entries in the cPanel tool (max 5 slots). Re-add your home IP manually in **Exception pare-feu** if you rely on it outside CI.

**Production (agathatrack.com) cPanel layout** — mirrors UAT addon-domain paths:

| Setting | Value |
|---------|-------|
| Application root | `agathatrack.com/backend` (on disk: `~/agathatrack.com/backend`) |
| Application URL | `agathatrack.com` |
| Startup file | `bin/start.js` |
| FTP account directory | `~/agathatrack.com` (FTP login root — **not** a nested subfolder under the domain) |
| FTP frontend target | `./` (relative to FTP root) |
| FTP backend target | `./backend/` |
| SSH site root (on disk) | `~/agathatrack.com` |

**PROD FTP credentials (GitHub → Environments → PROD):**

| Secret | Requirement |
|--------|-------------|
| `PROD_FTP_SERVER` | Same host as UAT (e.g. `grenouille.o2switch.net` or `ftp.agathatrack.com`) |
| `PROD_FTP_USERNAME` | FTP account whose **directory** in cPanel is `agathatrack.com` / `~/agathatrack.com` |
| `PROD_FTP_PASSWORD` | That FTP account's password |

cPanel → **FTP Accounts** → create or edit the prod account so **Directory** is `/home/<cpanel-user>/agathatrack.com` (mirror UAT: UAT FTP logs into `~/uat.agathatrack.com/`, prod into `~/agathatrack.com/`).

**Do not** use an FTP account jailed to a subfolder (e.g. `~/agathatrack.com/PROD_user/`). With `server-dir: ./`, files land in that subfolder — Node/cPanel expect `~/agathatrack.com/backend/package.json`. SSH deploy now fails fast if `package.json` is missing at the app root.

**One-time cleanup after a misplaced deploy:** move `PROD_user/*` (or nested `agathatrack.com/*`) into `~/agathatrack.com/`, fix the FTP account directory, then re-run prod deploy.

**UAT environment secrets required for SSH:**

| Secret | Where to get it |
|--------|-----------------|
| `UAT_CPANEL_API_TOKEN` | cPanel → **Security → Manage API Tokens** → Create (copy once) |
| `UAT_SSH_HOST` | Server hostname (e.g. `grenouille.o2switch.net`) |
| `UAT_SSH_USER` | cPanel username (e.g. `bixo5840`) |
| `UAT_SSH_PRIVATE_KEY` | Deploy SSH private key |
| `UAT_SSH_PASSPHRASE` | Optional (only if key has passphrase) |
| `UAT_SSH_PORT` | Optional (default `22`) |

Add these under **GitHub → Settings → Environments → UAT → Environment secrets** (not repository-level secrets — the deploy job uses `environment: UAT`).

**Note:** `remove_all` at deploy start clears existing SSH whitelist entries in the cPanel tool (max 5 slots). Re-add your home IP manually if you rely on it outside CI.

## Troubleshooting

### Application won't start?
1. Check Node.js error logs in cPanel: **Error and Debug Logs**
2. **Startup file must be `bin/start.js`** — `bin/server.js` will not listen on cPanel
3. **Environment variables** in cPanel must be `KEY=value` (no bare emails). Values with spaces or `<>` (e.g. `UAT_MAIL_FROM`) can break the CloudLinux `nodevenv` wrapper — use a plain address like `noreply@uat.agathatrack.com` first
4. **Configuration:** If Passenger uses cPanel env, confirm required keys (including `JWT_SECRET` in production) there first. If non-Passenger jobs use `.env`, confirm the file exists only where needed, mode is **`0600`** when ownership is verified, and contents match §3 — do not duplicate secrets into `.env` for Passenger alone.
5. Verify PostgreSQL connection:
   ```bash
   psql -U your_db_user -h localhost -d your_db_name -c "SELECT 1;"
   ```

### Password reset email not received?
1. Confirm SMTP variable **names** match §3b and `server/config/mail.js`.
2. **Restart** after changes.
3. Search logs for `Password reset email failed.` or `Failed to remove password reset token after email failure.` — do not use HTTP **200** to infer account existence.
4. Remember production always returns the generic success message for the four **200** cases in §3b.

### Port conflicts?
- Change `PORT` in the cPanel environment or `.env` (whichever applies to the affected process) to an available port (3001, 3002, etc.)
- Update cPanel application URL accordingly

### Database connection fails?
- Verify PostgreSQL is running
- Check credentials in the cPanel environment and/or `.env` per §3
- Test manually: `psql -U your_db_user -h localhost -d your_db_name`

## API Endpoints

Once deployed, use **same-origin HTTPS** paths on your site vhost (authentication required except health):

- **Health Check**: `GET https://uat.agathatrack.com/backend/health`
- **List Pets**: `GET https://uat.agathatrack.com/backend/api/pets` (requires auth)
- **Get Pet**: `GET https://uat.agathatrack.com/backend/api/pets/{id}` (requires auth)
- **Create Pet**: `POST https://uat.agathatrack.com/backend/api/pets` (requires auth; JSON body)
- **Update Pet**: `PUT https://uat.agathatrack.com/backend/api/pets/{id}` (requires auth; JSON body)
- **Delete Pet**: `DELETE https://uat.agathatrack.com/backend/api/pets/{id}` (requires auth)

Replace the host with `https://agathatrack.com` for production.

## Backend

The repository ships a single **Node.js / Express** backend (`server/bin/start.js`) that serves the API and the Flutter web build.

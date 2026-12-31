---
title: UAT deploy operations
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-29
tags: [pipelines, uat, deploy, cd]
---

# UAT deploy operations

Operational runbook for the **merge → UAT tag → deploy → In UAT** path on product issues. Stage semantics and engine rows live in [github-issue-workflow-behaviour.md](../agent-efficiency/github-issue-workflow-behaviour.md). Promotion to production: [promotion-contract.md](./promotion-contract.md).

## Merge → UAT automation

Canonical trigger chain and proof inputs: [promotion-contract.md](./promotion-contract.md).

**Executable CD path (every merge to `main`):**

1. **[pre-uat-e2e.yml](/.github/workflows/pre-uat-e2e.yml)** on `push` → `main` — nine-shard localhost Playwright + CSP smoke; uploads **`pre-uat-tested-<sha>`** when green (does not block merge).
2. **[promote-uat.yml](/.github/workflows/promote-uat.yml)** via **`workflow_run`** after green Pre-UAT — creates `uat-YYMMDD-PR#` and **`promotion-manifest-uat-*`** on the artefact-bound commit.
3. **[deploy-uat.yml](/.github/workflows/deploy-uat.yml)** via **`workflow_run`** after promote success — reads `deploy_ref` from the promotion manifest (**not** a tag-push trigger).

**Org `Stage` and issue notify (engine vs legacy):** When **`ISSUE_PIPELINE_V2=on`** and the engine **owns** the tracking issue, only the **engine** advances org **`Stage`** (In Main → agent acceptance → In UAT → Done). Delivery agents do **not** write **`Stage`**, **`Acceptance`**, or close the issue. Legacy **[issue-agent-pr-merge.yml](/.github/workflows/issue-agent-pr-merge.yml)** and the **Notify linked agent issue** job in `deploy-uat.yml` still update **`Stage`** for **bootstrap** issues or issues outside engine scope — see [github-issue-workflow-behaviour.md](../agent-efficiency/github-issue-workflow-behaviour.md) §Delivery contract.

When legacy handlers run: merge notify sets **In Main** and posts the expected UAT tag; after all `deploy-uat.yml` gates pass, UAT notify sets **In UAT** (or adds `question` on failure). Merges with **no linked product issue** still run the same deploy path; results go to the coordination issue (`UAT_COORDINATION_ISSUE`, production **#313**) with marker `<!-- agent-uat-result:<tag> -->`. Prod notify selects by org **`Stage` = In UAT**, then **Done** and close.

An **execute-plan control issue** is not a UAT ticket (title starts with `execute-plan`). **Light-plan** tracking issues use `Refs #n` on the release PR; the delivery session ends after release squash **and** programme close-out (`pipeline_verdict.js done complete` when engine-launched, or `finish-work` when standalone) per [light-plan SKILL](../../.cursor/skills/light-plan/SKILL.md) §Release — not at squash alone. Post-close-out **Stage**, acceptance, and issue **Done** remain engine-owned when pipeline v2 applies (ISSUE-PIPELINE-D-002).

**Manual UAT rerun:** Actions → **Deploy UAT (uat.agathatrack.com)** → Run workflow with `deploy_ref` = your UAT tag (e.g. `uat-260709-122`).

- UAT promotion tag: `uat-YYMMDD-PR#` (created after green Pre-UAT on the tested commit — see promotion contract)

## UAT CD notes

Current UAT deploy (`deploy-uat.yml`) is FTP-based. When `UAT_SSH_ENABLED=true`, SSH deploy can restart the backend and run migrations (`UAT_AUTO_MIGRATE=true` for automatic `migrate.js up`). **`promote-uat.yml`** creates `uat-*` tags after green Pre-UAT; **Prod ready** (and legacy notify when applicable) require deploy + **blocking HTTP smoke** and YAML-named aggregate jobs — not full external-browser Playwright on the CD path.

### CloudLinux `node_modules` (cPanel Node.js Selector)

UAT backend dependencies are **not** shipped over FTP. CloudLinux stores packages under `~/nodevenv/...` and expects **`backend/node_modules` to be a symlink** it creates when you click **Run NPM Install** in **Setup Node.js App**.

| Do | Don't |
|----|-------|
| Deploy `package.json` + `package-lock.json` via FTP | Upload or keep a real `backend/node_modules/` folder on the server |
| Run **Run NPM Install** in cPanel after `package.json` changes | Run plain `npm install` in SSH outside the CloudLinux venv |
| Delete a stale real `backend/node_modules` once, then use cPanel npm | Assume destroying/recreating the Node app removes FTP files |

The deploy workflow strips any local `server/node_modules` before FTP and excludes `node_modules` from the upload. **FTP does not delete** an existing remote folder — a leftover real `node_modules` from an older SSH/cPanel install must be removed manually once.

**Forbidden on UAT** (see [uat-backend-node-modules-runbook.md](./uat-backend-node-modules-runbook.md)):

| Do not | Why |
|--------|-----|
| `npm ci` / `npm install` in `backend/` without nodevenv | Creates real `node_modules/` |
| Delete or FTP-overwrite `backend/.htaccess` | Breaks Passenger |
| Upload `node_modules/` via FTP | Breaks CloudLinux symlink |

**CI invariant (requires `UAT_SSH_ENABLED=true`):** `scripts/ci/assert-node-modules-symlink.sh` runs pre/post restart; deploy fails on exit `10` (missing), `11` (real dir), `12` (broken symlink). Manual `workflow_dispatch` deploys **fail** when SSH is disabled unless `allow_unverified_deploy=true` (emergency bypass). Push deploys warn in the Actions summary when SSH is off.

Deploy summary includes `ssh_invariant_enforced` (policy), `ssh_invariant` (execution), and `deploy_verification=verified|unverified` (derived). Emergency bypass: `allow_unverified_deploy` — see [uat-backend-node-modules-runbook.md](./uat-backend-node-modules-runbook.md).

**Verify backend after deploy:**

```bash
curl -sk -w "\nHTTP %{http_code}\n" "https://uat.agathatrack.com/backend/health"
# expect: {"status":"OK"} and HTTP 200
```

**Apache SPA routing:** `flutter_app/web/.htaccess` excludes `/backend` from the Flutter `index.html` fallback so API routes reach Passenger. CI stages a non-dot copy as `htaccess.spa` because FTP deploy may omit dotfiles; the UAT SSH step renames it to `.htaccess` at the domain root. **Never delete** cPanel-generated `backend/.htaccess` (Passenger) — backend FTP excludes `**/.htaccess`.

**UAT SSH and migrations (Phase 5):** when `UAT_SSH_ENABLED=true`, the SSH deploy bundle runs migrations (optional `migrate.js up` when `UAT_AUTO_MIGRATE=true`), restarts Passenger, records `node_modules` proofs, then appends live `migrate.js status` to the deploy state file for runner collection. **Prod ready** migration gate reads deploy job outputs (`migrate_status_collected`, `migrate_pending_count`, `migrate_auto_applied`) — pending &gt; 0 fails unless the deploy applied auto-migrate and still has pending (error path). Status not collected remains **skipped** with a notice. FTP-only deploys still require cPanel **Run NPM Install** and manual SQL when SSH is off. **Prod ready** also aggregates **blocking HTTP smoke** (`scripts/uat-post-deploy-smoke.sh`) and other jobs named in `deploy-uat.yml` — full localhost Playwright runs only on **`pre-uat-e2e.yml`**; advisory live browser smoke is **`uat-live-e2e.yml`** (manual `run_browser_smoke=true`).

**Production promotion:** **`deploy-uat.yml`** dispatches **`deploy-prod.yml`** (`workflow_dispatch` with `ref` + `uat_run_id`) after green **Prod ready** (stub `vX.Y.Z-rc.N` when `PROD_DEPLOY_ENABLED` is not `true`; full FTP + SSH when `true`). Standalone **`workflow_dispatch`** on prod remains for overrides. No `release` publish trigger. See [promotion-contract.md](./promotion-contract.md).
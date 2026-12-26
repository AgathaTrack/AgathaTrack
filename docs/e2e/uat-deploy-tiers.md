---
title: UAT deploy tiers
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-26
tags: [e2e, uat, deploy]
---
# UAT deploy tiers

Single source of truth for the UAT release pipeline (CI-driven, Jul 2026).

**Related:** [ci-cd-gates.md](../pipelines/ci-cd-gates.md) · [promotion-contract.md](../pipelines/promotion-contract.md) · [uat-promote-manual.md](./uat-promote-manual.md)

---

## Pipeline overview

```mermaid
flowchart TD
  PR["PR CI (@smoke-ci + unit tests)"] --> MERGE[merge to main]
  MERGE --> PRE["pre-uat-e2e.yml — 9-shard localhost E2E"]
  PRE -->|green| PROMOTE[promote-uat.yml — uat-* tag on the tested commit]
  PROMOTE --> DEPLOY["deploy-uat.yml — deploy + HTTP smoke"]
  DEPLOY --> READY[prod-ready]
  READY --> AAT["AAT prod gate (#2424, AAT_GATE)"]
  AAT --> PROD[deploy-prod.yml]

  NIGHTLY["uat-live-e2e.yml — in-host SSH smoke"] -.->|advisory| WARN[warning only]
  BROWSER["optional browser @smoke-uat"] -.->|WAF inconclusive| WARN
```

| Tier | Workflow | Blocking merge? | Gates UAT deploy? |
|------|----------|-----------------|-------------------|
| **PR** | `ci.yml` (`@smoke-ci`) | Yes (via `ci-gate`) | — |
| **1 — Pre-UAT E2E** | `pre-uat-e2e.yml` on `push: main` | **No** (async) | Yes |
| **2 — UAT deploy** | `deploy-uat.yml` (HTTP smoke) | — | Yes (`prod-ready`) |
| **3 — Live UAT** | `uat-live-e2e.yml` (in-host SSH loopback smoke) | **No** (advisory) | No |

**Promotion rule (AEC-D-019):** every green Pre-UAT run promotes the exact commit it tested, even when `main` has moved on since. Two guards in `scripts/ci/check-uat-promotable.sh`: the commit must be on `main`, and no `uat-*` tag may sit on a later commit. So UAT only moves forward.

**Ops replay:** `workflow_dispatch` on `pre-uat-e2e.yml` or `promote-uat.yml` — see [uat-promote-manual.md](./uat-promote-manual.md). A manual promote runs the same two guards as the automatic chain, so a replay of an older commit is refused.

---

## Tier 1: Pre-UAT localhost E2E

**Trigger:** every push to `main` (`concurrency: pre-uat-e2e`; **`cancel-in-progress: false`**). At most one run is in progress and at most one is pending. A push never cancels a running run. A newer push replaces the pending run. The pending run tests `origin/main` HEAD when it starts, so it covers every merge made while the previous run was going.

**Decision (2026-12-15, AEC-D-017):** Queue and coalesce instead of cancel, so a merge burst still ends with a completed green run on the latest head. This supersedes the cancel part of AEC-D-002. Runner minutes stay about the same: runs were already back to back, and a cancelled run only ends early. The cost is at most one completed run for a head that went stale during its run.

**`main` moves during a run:** the run still ends green and its commit is promoted; the pending run then covers the newer merges. UAT can trail `main` by the merges that landed during a run.

**Decision (2026-12-26, AEC-D-019):** the earlier rule promoted only a commit still at `origin/main` HEAD, so one merge per run (15–30 min) was enough to hold UAT back: 12 of the 64 completed runs since 2026-12-15 passed every test and were discarded. Test coverage is unchanged, because the tested commit is the one deployed. The cost is more UAT deploys, and so more production promotions, since each green `Prod ready` dispatches `deploy-prod.yml` (still behind the AAT gate).

**Covered PRs:** the tag names only the PR on the tested commit. `promotion-manifest.json` also lists `covered_pr_numbers` for the PRs merged since the previous green Pre-UAT head (`window_base_sha`). It is approximate: it counts from the last green Pre-UAT run, not the last promoted tag.

**Hand-off of the tested commit:** the gate uploads an artifact named `pre-uat-tested-<sha>`, and Promote UAT reads the commit from it. Deploy UAT reads the tag from the promote run's `promotion-manifest-<tag>` artifact. Neither uses a run's `head_sha`, which can be a different commit. A missing artifact fails the job.

**Steps:** resolve `origin/main` HEAD → build web → 9-shard Playwright → gate-summary.

**On green:** `promote-uat.yml` runs via `workflow_run` → `uat-*` tag → `deploy-uat.yml`.

**On failure:** no tag until a remedial merge fixes E2E. Agents (babysit+) open remedial PRs; CI re-runs automatically on the fix merge.

**Manual localhost replay:** `scripts/agent-uat-babysit.sh` (ops only — does not replace CI).

---

## Tier 2: UAT deploy (`deploy-uat.yml`)

**Trigger:** `workflow_run` after `promote-uat.yml` succeeds, `workflow_dispatch`, or `uat-*` tag push (PAT).

**Gates for `prod-ready`:**

1. Build Flutter web + deploy (FTP/SSH)
2. HTTP post-deploy smoke (`scripts/uat-post-deploy-smoke.sh`)
3. Live migration status (when SSH collects it)

**Does not run:** full localhost E2E, live `@smoke-uat`, or WAF browser warmup.

### HTTP smoke contract (`uat-post-deploy-smoke.sh`)

| Allowed | Forbidden |
|---------|-----------|
| `GET /backend/health` | Any `/backend/api/auth/*` |
| `GET /landing` (priming) | Playwright / `passHostingWaf` |
| `GET /backend/` root | |

**Basic Auth (optional):** when `UAT_BASIC_AUTH_ENABLED=true`, smoke proves anonymous `/backend/health` → **401** (or 403), then uses `curl -u` with `UAT_BASIC_AUTH_USER`/`PASSWORD` for all subsequent probes. Flag default **off** — localhost and pre-UAT E2E are unchanged. Canonical ops: [public-access.md](../ops/public-access.md).

---

## Tier 3: Live UAT verification (`uat-live-e2e.yml`)

**Trigger:** cron `0 2 * * *` UTC, `workflow_run` after successful **Deploy UAT**, and `workflow_dispatch`.

**Primary entry (WAF-proof):** SSH whitelist → `scripts/ci/uat-inhost-smoke-remote.sh` on the UAT host. The script starts `bin/start.js` on `127.0.0.1:<ephemeral>` with the deployed UAT `.env`/DB, then runs `server/scripts/uat-inhost-smoke.mjs` (signup → pet → health entry → pets list → public share preview → account delete). No HTTP request crosses Apache/Tiger Protect.

**Ops requirement:** loopback verification runs only when the **UAT** GitHub Environment has `UAT_SSH_ENABLED=true` and SSH secrets configured. If the variable is unset/false, the workflow completes with a **notice** (verification skipped) — not a product pass. When SSH is enabled, whitelist or smoke failure **fails** the job.

**SSH port:** `UAT_SSH_PORT` (secret, default 22) must match the port used for `appleboy/ssh-action` **and** the o2switch `SshWhitelist` API (`SSH_PORT` in CI). Whitelisting port 22 while SSH listens on a custom port causes dial timeouts from GitHub runners.

**Triggers after deploy:** any successful **Deploy UAT** completion (tag promote, `workflow_dispatch` replay, or `workflow_run`) starts in-host smoke via `workflow_run` — manual deploys are included.

**Concurrency:** `uat-live-e2e.yml` uses the same concurrency group id as `deploy-uat` (`deploy-uat`) so post-deploy verification does not overlap deploy SSH; rare overlap between cron and a deploy-triggered run is still possible and is accepted (low frequency).

**Optional browser gate:** `workflow_dispatch` input `run_browser_smoke` runs `scripts/ci/run-live-uat-gate.sh` (`@smoke-uat`) with `environment: UAT` (bypass/basic-auth secrets). Tiger Protect blocks are **inconclusive**, not product failures — see [uat-waf-queue-lessons.md](./uat-waf-queue-lessons.md).

**Failure:** advisory only — **does not block promotion** (except misconfiguration when `UAT_SSH_ENABLED=true` but SSH/smoke could not run).

**Local replay:** `scripts/ci/run-uat-inhost-smoke-local.sh` (PostgreSQL + migrations required).

---

## Promotion semantics

| Event | Outcome |
|-------|---------|
| Pre-UAT E2E green | `uat-*` tag created on the tested commit |
| Deploy + HTTP smoke pass | `prod-ready` green → PROD |
| Pre-UAT E2E red on `main` | No tag until remedial merge |
| `main` advanced during E2E | Tested commit still promotes; the next run covers the newer merges |
| Green commit older than the newest `uat-*` tag (late re-run) | Not promoted (`older_than_uat_tag`) |
| Green commit not on `main` | Not promoted (`commit_not_on_main`) |
| Live UAT E2E fail (nightly) | Advisory only |

**Removed:** UAT coordinator dispatch, queue ledger promote hold, per-merge agent UAT subagent as default path.

---

## Forbidden regressions

1. Making Pre-UAT E2E a **required** PR check (it is async post-merge only)
2. Curl or Node auth warmup in deploy smoke
3. `@smoke-uat` or full E2E shards inside `deploy-uat.yml`
4. `resetHostingWafSession()` in live smoke fixtures
5. Reintroducing UAT queue coordinator as promotion gate

---

## Execute-plan v2 observes this chain

Execute-plan v2 (`scripts/lib/execute_plan_uat_observe.js`, rules in
[state-machine.md](../agent-efficiency/plans/execute-plan-v2/state-machine.md) §4.2 U-rules) reads
this pipeline after a plan PR merges into `main`; it never changes it.

Proof run: proof-build-label-7f3a (2026-10-28).
Proof run: proof-build-label-7f3b (2026-11-01).

- **Reads:** `pre-uat-e2e.yml` runs on `main` (with their failed jobs, excluding `Pre-UAT E2E gate`),
  `uat-*` tags, `deploy-uat.yml` runs with their job conclusions, and `uat-live-e2e.yml` runs.
  "Contains the merge" is always `compare(merge_sha...candidate)` ∈ `ahead`/`identical`, never SHA equality.
- **`Prod ready` is the proof.** A Deploy UAT run can conclude `success` while every deploy job is
  `skipped` (a no-op); such runs never count. The plan is complete only when the `Prod ready` job
  succeeded and its log (`DEPLOY_REF: uat-…`, `gate_failure_class=none|infra_only|code`) names a tag
  whose commit contains the merge.
- **Writes (via the driver):** at most one Pre-UAT dispatch per `main` head, and one Deploy UAT
  re-dispatch per tag (only for `gate_failure_class=infra_only`). Anything else that fails opens a
  remedial PR (budgeted) or stops the plan.
- **Commands:** `watch-preuat`, `watch-deploy`, and `complete-plan` (verifies, then closes the control issue).

---

## Key files

| Concern | Path |
|---------|------|
| Pre-UAT E2E | `.github/workflows/pre-uat-e2e.yml` |
| Promote tag | `.github/workflows/promote-uat.yml` |
| Light deploy | `.github/workflows/deploy-uat.yml` |
| Advisory live verification | `.github/workflows/uat-live-e2e.yml` |
| In-host loopback smoke | `server/scripts/uat-inhost-smoke.mjs` · `scripts/ci/uat-inhost-smoke-remote.sh` |
| HTTP smoke | `scripts/uat-post-deploy-smoke.sh` |
| Prod-ready gates | `scripts/ci/assert-uat-gates.sh` |
| Manual runbook | `docs/e2e/uat-promote-manual.md` |
| Ops localhost replay | `scripts/agent-uat-babysit.sh` |

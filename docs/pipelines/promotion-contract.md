---
title: UAT promotion contract
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-29
tags: [uat, promotion, pipeline]
---
# Promotion contract

Canonical reference for **auto-promotion** on `AgathaTrack/AgathaTrack`: merge to
`main` → Pre-UAT E2E → UAT tag → UAT deploy → prod stub/release tag.

Pipeline tiers: [e2e/uat-deploy-tiers.md](../e2e/uat-deploy-tiers.md).

Implementation phases: PR **#A** (ci-gate) through **#F** (doc cleanup). Phase **#D**
(prod stub + auto semver) is implemented in `deploy-prod.yml`. Phase **#E**
(UAT DB migrations) is implemented in `deploy-uat.yml`. Phase **#F** (legacy
`release/uat-*` doc cleanup → tag-first model) is complete. Gate names
and branch rules: [ci-cd-gates.md](./ci-cd-gates.md).

Consumer docs (README, `e2e/README.md`, scoped sections of [ci-cd-gates.md](./ci-cd-gates.md) and
[uat-deploy-operations.md](./uat-deploy-operations.md), [CONTRIBUTING.md](../../CONTRIBUTING.md)) must
cross-link here for triggers and proof — not restate conflicting tables.

---

## Workflow triggers (canonical)

| Workflow file | `on:` (summary) | Role | Blocks merge to `main`? |
|---------------|-----------------|------|-------------------------|
| `ci.yml` (+ `codeql.yml`) | `pull_request` → `main`; manual | PR lint/test/build; CodeQL | **Yes** — ruleset contexts on PR (see [ci-cd-gates.md](./ci-cd-gates.md)) |
| `pre-uat-e2e.yml` | `push` → `main`; `workflow_dispatch` | Nine-shard localhost Playwright + CSP smoke on resolved `main` HEAD | **No** (async post-merge) |
| `promote-uat.yml` | `workflow_run` after **Pre-UAT E2E** `success`; `workflow_dispatch` (`commit_sha`, `pr_number`) | Create `uat-*` tag + `promotion-manifest-uat-*` artifact | No |
| `deploy-uat.yml` | `workflow_run` after **Promote UAT**; `workflow_dispatch` (`deploy_ref`) | Build, deploy, HTTP smoke, **Prod ready** aggregate | No (gates prod path) |
| `deploy-prod.yml` | **`workflow_dispatch` only** (`ref`, `uat_run_id`, …) | Stub or live prod tag/deploy (dispatched from UAT after green Prod ready) | No |
| `e2e.yml` | Weekly `schedule`; `workflow_dispatch` | Nine-shard localhost signal on `main` | **No** (advisory) |
| `uat-live-e2e.yml` | `schedule`; `workflow_run` after UAT deploy; `workflow_dispatch` | In-host SSH loopback; optional external browser smoke | **No** (advisory) |

**Not used:** `release` publish on prod; `push: tags: uat-*` to start UAT deploy (removed — #1941). Tag
creation does not fire tag-push workflows when using the default `GITHUB_TOKEN`.

---

## Workflow source matrix

Normative behaviour for operators and agents. Proof inputs are what scripts and jobs read — not
GitHub UI labels alone.

| Topic | Automatic path | Manual / replay path | Missing, failure, or non-verified |
|-------|----------------|----------------------|-----------------------------------|
| Pre-UAT commit + promote SHA | Green Pre-UAT `workflow_run` on `main`; gate uploads artefact **`pre-uat-tested-<sha>`** (see `pre-uat-e2e.yml` gate job). **`resolve-promote-commit-sha.sh`** resolves the promote target **only** from that artefact name (**no `head_sha` fallback**). Queue semantics: [uat-deploy-tiers.md](../e2e/uat-deploy-tiers.md) Tier 1 (AEC-D-017). | `workflow_dispatch` on `pre-uat-e2e.yml`. **`promote-uat` `workflow_dispatch`** with `commit_sha` + `pr_number` does **not** prove a green Pre-UAT run — only input validation + `check-uat-promotable.sh`. | Red shard / CSP → promote chain does not start. **No `pre-uat-tested-*` artefact** → automatic promote **fails closed**. |
| UAT tag | `promote-uat.yml` after successful Pre-UAT `workflow_run` | `workflow_dispatch` with `commit_sha` + `pr_number` | `promotion_block_reason`; no tag; no deploy chain |
| Promote → deploy handoff | `deploy-uat.yml` `workflow_run` after Promote success; `deploy_ref` from **`promotion-manifest-uat-*`** artefact name (`resolve-uat-deploy-trigger.sh`) | `workflow_dispatch` with `deploy_ref` | **Missing promotion manifest** after the tag job ran → **`resolve-trigger` errors** (workflow fails) — **not** a clean `proceed=false` skip. Clean skip when promote did not succeed or the tag job was intentionally skipped (`skip_reason`). |
| UAT deploy proof | `proceed=true`, deploy job outputs (`pre_smoke_ok`, `ssh_proofs_ok`, `deploy_verification`), then **blocking HTTP smoke** (`scripts/ci/assert-uat-pre-smoke-proof.sh` in smoke job — always runs; no `vars.UAT_SSH_ENABLED` in smoke) | `allow_unverified_deploy` emergency only (`pre_smoke_ok=true`, `ssh_proofs_ok=skipped`, UNVERIFIED warning) | `pre_smoke_ok` not exactly `true` → smoke **fails** (HTTP smoke and prod promotion blocked) even when deploy job warned on push |
| Conditional migration gate | SSH deploy runs `migrate.js status`; `migrate_*` fields are written to the deploy state file **after** post-restart `node_modules` proofs (so they survive collection). When `migrate_status_collected=true`, `assert-uat-gates.sh` fails **Prod ready** for any numeric pending count &gt; 0 (including after auto-migrate); `MIGRATE_AUTO_APPLIED` only changes the summary wording | Manual migrate — operator runbook [HOST #3274](https://github.com/AgathaTrack/AgathaTrack/issues/3274) (cPanel SSH); cite only here | **`migrate_status_collected=false`** → migration gate **`skipped` (not verified)** — notice in gate summary. Unparseable status → `migrate_pending_count=unknown` (fail when collected) |
| Prod dispatch | `trigger-prod-promotion` after green **Prod ready** (`ref` + `uat_run_id`) | `deploy-prod.yml` `workflow_dispatch` + guards | No `release` publish trigger |
| Production acceptance guard | `aat-prod-gate.js` after prod `resolve-trigger` (`AAT_GATE`) | `aat_override_reason` + `AAT_OVERRIDE_ACTORS` | Gate fail blocks prod steps |
| Live advisory smoke | `uat-live-e2e.yml` schedule / post-deploy `workflow_run` in-host SSH loopback | Browser `@smoke-uat` only `workflow_dispatch` + `run_browser_smoke=true` | SSH skipped when `UAT_SSH_ENABLED` ≠ `true` (notice). **WAF-inconclusive** optional browser (`continue-on-error`). **Non-WAF failures** there are **advisory**, not deploy-path failures — distinct from **blocking HTTP deployment smoke** on `deploy-uat.yml` |

Document **intended** contract above. If live Actions behaviour diverges (for example promote without
`pre-uat-tested-*`, or spurious run cancellation), file a product issue and add a short **Operator
alert** bullet under this section pointing to it — do not weaken the normative rows.

---

## Tag formats

| Kind | Pattern (regex) | Example | Created by |
|------|-----------------|---------|------------|
| **UAT** | `^uat-[0-9]{6}-[0-9]+$` | `uat-260716-170` | `promote-uat.yml` after Pre-UAT E2E green |
| **Prod (stable)** | `^v[0-9]+\.[0-9]+\.[0-9]+$` | `v1.0.3` | `deploy-prod.yml` when `PROD_DEPLOY_ENABLED=true` |
| **Prod (stub / pre-infra)** | `^v[0-9]+\.[0-9]+\.[0-9]+-rc\.[0-9]+$` | `v1.0.3-rc.1` | `deploy-prod.yml` when `PROD_DEPLOY_ENABLED` is not `true` |

**UAT tag composition:** `uat-` + `YYMMDD` (UTC) + `-` + PR number.

Malformed refs must be rejected in workflow validation via
[`scripts/ci/assert-uat-tag.sh`](../../scripts/ci/assert-uat-tag.sh) (added in Phase 1)
before any deploy or tag push.

GitHub tag rulesets (repository settings):

- **UAT tag** — `refs/tags/uat-*`, immutable
- **PROD tag** — `refs/tags/v*.*.*` (fnmatch; matches `v1.0.3`, `v1.0.3-rc.1`, etc.),
  immutable, requires successful **UAT** environment deployment before tag creation

  **Operator note:** ruleset **PROD tag** (id `19066125`) must use `refs/tags/v*.*.*`.
  If the UI shows `refs/tags/v**.**.*` (double-star typo), correct it — that pattern
  is not the intended semver glob.

---

## PR-only promotion

Every UAT tag must map to exactly one merged pull request.

| Condition | Behaviour | `promotion_block_reason` |
|-----------|-----------|--------------------------|
| 0 associated PRs | **Fail** — no tag, no deploy | `no_pr` |
| 2+ associated PRs | **Fail** — ambiguous | `ambiguous_pr` |
| 1 associated PR | Proceed | — |
| Direct push to `main` | Promotion fails (`no_pr`) | `no_pr` |

**Branch protection:** `main` must disallow direct pushes for all roles except
break-glass admins (`Main protection` ruleset). Promotion failure alone is not
sufficient if an admin can push untested commits.

PR resolution: GitHub REST
`GET /repos/{owner}/{repo}/commits/{sha}/pulls` (or equivalent). Emit
`promotion_block_reason` and related fields to `GITHUB_OUTPUT` and the Actions
step summary for alerting (`PROMOTION_WEBHOOK_URL` optional).

---

## Accepted trade-off: no CI re-run on `main`

After merge, **`pre-uat-e2e.yml`** runs full Playwright localhost shards (nine shards) on
`origin/main` HEAD resolved at run start (async, non-blocking). The green gate uploads
**`pre-uat-tested-<sha>`**; **`promote-uat.yml`** chains via `workflow_run` when Pre-UAT
concludes `success` and tags the SHA read from that artefact, even when `main` has moved on
(AEC-D-019, [uat-deploy-tiers.md](../e2e/uat-deploy-tiers.md)).

**Promote → deploy chain:** `promote-uat.yml` creates `uat-*` tags after Pre-UAT E2E green
(auto `workflow_run` or manual `workflow_dispatch` with `commit_sha` + `pr_number`). GitHub does **not** fire `on: push: tags` workflows for tags created with the default `GITHUB_TOKEN`. **`deploy-uat.yml`** listens for `workflow_run` after **Promote UAT** completes and reads the tag from the promote run's `promotion-manifest-<tag>` artifact. Manual UAT deploy uses **Run workflow** on `main` with a `uat-*` tag whose commit is on `main` (tag-push trigger removed; see issue #1941).

We rely on:

- `ci-gate / CI passed` + `Analyze JavaScript` on the PR
- Pre-UAT E2E on the merge SHA

A PR may squash-merge while behind `main` when GitHub reports the merge clean (`MERGEABLE`). Ruleset 18979034 (`Main protection`) keeps `strict_required_status_checks_policy` **false**, so a clean release is not blocked for being behind. A conflict is resolved on that release before merge. If GitHub rejects a clean behind merge as out of date, that flag has been turned back on — do not catch the branch up to `main` to get past it. A clean textual merge can still disagree semantically with commits that landed during CI; Pre-UAT on the merge SHA is that check.

Squash/rebase merge SHAs may differ from the last PR head SHA. Residual risk is
**accepted** in exchange for fast auto-promotion. See [ci-cd-gates.md](./ci-cd-gates.md).

---

## Idempotency

### UAT tag (`uat-YYMMDD-PR#`)

| State | Action |
|-------|--------|
| Tag absent | Create tag on merge commit, push, build artifact |
| Tag exists, **same SHA** | Exit **success** — `already_promoted=true` |
| Tag exists, **different SHA** | **Fail** — `promotion_block_reason=tag_sha_collision` |

### Prod stable tag (`vX.Y.Z`)

| State | Action |
|-------|--------|
| Tag absent | Create after green UAT `prod-ready` |
| Tag exists, **same SHA** as promoted UAT commit | **Success** — `already_released=true`, skip create |
| Tag exists, **different SHA** | Bump patch deterministically until free or same SHA |

### Prod stub tag (`vX.Y.Z-rc.N`)

While `PROD_DEPLOY_ENABLED` is not `true`, create **`-rc.N`** tags only (not
stable `vX.Y.Z`). Increment `N` per UAT promotion on the same base version.
Stable `v*` tags begin when prod infra is live and `PROD_DEPLOY_ENABLED=true`.

---

## Semver source of truth

| Phase | Rule |
|-------|------|
| **Stub** (`PROD_DEPLOY_ENABLED` ≠ `true`) | Latest `v*.*.*` (exclude `-rc`) → next patch → append `-rc.1`, or increment `-rc.N` on reruns |
| **Live prod** | Latest stable `v*.*.*` → patch +1; bootstrap `v1.0.0` if none (matches `pubspec.yaml` `1.0.0+1`) |

No manual version input at deploy time.

---

## Prod deploy behaviour

**Trigger and proof (#1941).** `deploy-prod.yml` runs only on `workflow_dispatch` with both `ref` and
`uat_run_id` (dispatched by `deploy-uat.yml` → `trigger-prod-promotion` after a green `Prod ready`; there is no
`release` trigger). `resolve-trigger` runs the guard from `main` (`scripts/lib/resolve_prod_dispatch_guard.js`) and
refuses unless:

1. `uat_run_id` is a `.github/workflows/deploy-uat.yml` run on `main` whose `uat.deploy_proof_job`
   (`.github/execute-plan.config.json`, today `Prod ready`) concluded `success`;
2. the deployed `uat-*` tag, read from that job's log (`DEPLOY_REF:`), resolves via `refs/tags/` to the same commit as `ref`;
3. that commit is on `main` — `compare(<sha>...main)` is `ahead` or `identical` (never `branches-where-head`,
   which only matches branch tips).

The deploy job checks out the validated `commit_sha`, not `ref`. `deploy-uat.yml` applies the same on-`main` check
to every `uat-*` tag before building (`scripts/ci/assert-uat-tag-commit-on-main.js`).

| `PROD_DEPLOY_ENABLED` | FTP/SSH deploy | Release tag | Workflow conclusion |
|-----------------------|----------------|-------------|---------------------|
| unset / `false` | **Skipped** | `vX.Y.Z-rc.N` | **Success** — job `Production deploy skipped (intentional)` |
| `true` | Full `deploy-prod.yml` path | Stable `vX.Y.Z` | Success after smoke |

When `PROD_DEPLOY_ENABLED=true`, repository/environment variable **`PROD_PUBLIC_MODE`** must be exactly `coming_soon` or `app` (fail closed if unset/invalid). Frontend path and post-deploy smoke expectations are documented in [ops/public-access.md](../ops/public-access.md) (canonical truth table for teaser vs Flutter promote).

Step summary must state explicitly:

> Prod deployment skipped intentionally (`PROD_DEPLOY_ENABLED` is not `true`).
> No FTP/SSH steps ran.

**Acceptance guard (#2424).** After `resolve-trigger` validates the dispatch, the step **AAT prod gate** runs
`scripts/ci/aat-prod-gate.js` against the promoted SHA. It is controlled by repository variable **`AAT_GATE`**:

| `AAT_GATE` | Behaviour |
|------------|-----------|
| unset / `off` (default) | No API calls; the step passes. |
| `dry-run` | Lists engine-owned issues in `In Main` or `In UAT` whose latest merge is contained in the promoted SHA and whose acceptance is not satisfied. Writes the list to the job summary and always passes. |
| `on` | Fails `resolve-trigger`, so `deploy-prod` does not run, when any such merge is unsatisfied. An API or configuration error also fails closed. |

The rules are the engine's (#2448), not a copy: `aatGateOn`, `deriveAatState`, `aatSatisfied` and `newestActionable`
in `scripts/issue_pipeline_v2_acceptance.js`. "Satisfied" means the newest actionable verdict for that merge is `pass`,
or the human `Acceptance` value is `Manual` / `Skipped` with an engine waive bound to that merge. A bare `Passed` value is not enough.

Which merges are gated:

- The issue is `In Main` or `In UAT`, or it is `In progress` and its newest actionable verdict for that merge is a
  `scope` or `implementation` fail (the rewind rows of #2448).
- The gate is active only when `aat.enabled` is `true` in `.github/pipeline-agents.json` and both org fields
  `Acceptance` and `Acceptance fail reason` exist. Otherwise nothing is read beyond the field definitions and nothing blocks.
  With `aat.enabled` `false` the guard makes no API calls, even in `on`.
- Follow-up issues (`v2:follow-up` body marker) and `manual-only` issues are exempt, as the engine exempts them.

An unknown `AAT_GATE` value runs as `dry-run`.

The guard reads the board with the secret **`AAT_GATE_READ_TOKEN`** (read-only). It is required; there is no fallback to
`GITHUB_TOKEN`, which cannot read the project board. The write-capable engine token is never passed to this workflow.

The override is the `workflow_dispatch` input **`aat_override_reason`**. It passes an `on` gate only when the
dispatching user (`github.actor`) is listed in the repository variable **`AAT_OVERRIDE_ACTORS`** (comma-separated logins).
An empty or unset list means no override is possible. An override from anyone else is ignored and the summary says so.
Authorised overrides are recorded in the job summary. `deploy-uat` never sets the input.

Summary and log text from issue fields, API errors and the dispatch input is reduced to plain text, so user-supplied
values cannot inject workflow commands.

---

## Concurrency

| Workflow | Group | `cancel-in-progress` | Rationale |
|----------|-------|----------------------|-----------|
| `promote-uat.yml` | `promote-uat-main` | `false` | Queue promotions — no lost tags |
| `deploy-uat.yml` | `deploy-uat` | **`false`** | **Queue** — preserve full E2E run as audit evidence; freshness via queue order |
| `deploy-prod.yml` | `deploy-prod` | `false` | One prod promotion at a time |

To prefer **freshness over audit continuity**, set repo variable
`UAT_CANCEL_IN_PROGRESS=true` (optional; default queue).

---

## Traceability

### `build-manifest.json` (inside web artifact)

Existing fields via `scripts/ci/write-build-manifest.sh`. Promotion phases add:

- `pr_number`
- `uat_tag`
- `promote_run_id`

### `promotion-manifest.json` (Actions artifact)

Written by `promote-uat.yml`; updated downstream with run IDs:

```json
{
  "commit_sha": "full40charsha",
  "pr_number": 170,
  "uat_tag": "uat-260716-170",
  "artifact_name": "web-build-abc1234",
  "promote_run_id": "12345678",
  "uat_deploy_run_id": "",
  "prod_run_id": "",
  "promotion_status": "promoted",
  "covered_pr_numbers": [169, 168],
  "window_base_sha": "full40charsha",
  "covered_note": "ok"
}
```

`covered_pr_numbers` lists the PRs merged since the previous green Pre-UAT head (`window_base_sha`). It is approximate and fails open to an empty list. `covered_note` says how the list was computed, such as `ok`, `no previous green Pre-UAT head` or `compare truncated; list may be partial`.

---

## UAT database migrations (phased)

| Stage | `UAT_AUTO_MIGRATE` | Behaviour |
|-------|-------------------|-----------|
| 5a | unset | `node scripts/migrate.js status` in summary; warn if pending |
| 5b | `true` | `node scripts/migrate.js up` over SSH (mirror prod) |
| 5c | enforce | Fail `prod-ready` when `migrate_status_collected=true` and numeric pending &gt; 0 (any cause, including after auto-migrate). `migrate_auto_applied` on the deploy outputs selects diagnostic text only — not a waiver |
| — | SSH off / status not collected | Migration gate **skipped** (not verified) in `assert-uat-gates.sh` |

---

## Machine-readable promotion outcomes

`promote-uat.yml` exports to `GITHUB_OUTPUT` and step summary:

| Field | Values |
|-------|--------|
| `promotion_status` | `promoted` \| `already_promoted` \| `blocked` |
| `promotion_block_reason` | `no_pr` \| `ambiguous_pr` \| `tag_sha_collision` \| `invalid_tag` \| `ci_gate_missing` (reserved) |
| `uat_tag` | e.g. `uat-260716-170` |
| `commit_sha` | merge commit |
| `pr_number` | integer |

Use these fields for webhooks and dashboards.

---

## Maintenance

- Any new **blocking** job added to `ci.yml` must be listed in `ci-gate` `needs:` —
  see [ci-cd-gates.md §1](./ci-cd-gates.md#1-blocking--pull-request-to-main).
- Tag regex or semver policy changes require updates to this file and
  [`scripts/ci/assert-uat-tag.sh`](../../scripts/ci/assert-uat-tag.sh) (Phase 1).

---
title: CI/CD gates
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-28
tags: [ci, gates, pipeline]
---
# CI/CD gate contract

Single source of truth for **blocking vs advisory** automation and PROD promotion
prerequisites. GitHub branch/environment settings must match the check names below.

See also: [ci-cd-baseline.md](./ci-cd-baseline.md) (metrics), [CONTRIBUTING.md](../../CONTRIBUTING.md) (contributor checklist),
[promotion-contract.md](./promotion-contract.md) (auto-promotion tags, idempotency, semver).

**Program status:** Phases -1–6 merged (#162–#168). Phase 7 (#169) closes build-artifact
hygiene. Gate contract below is the maintained source of truth for branch protection
and environment checks.

### Suggested next iteration track (post-program)

The hardening program (Phases -1–7) focused on gates, artifacts, and PR signal.
**Recommended follow-up initiative:** UAT deploy reliability.

| Metric | Baseline (2026-07-14) | Post-program sample (2026-07-15) | **Target (next 20 runs)** |
|--------|----------------------|----------------------------------|---------------------------|
| UAT deploy failure rate | 85% | 80% | **≤ 40%** |
| UAT deploy median duration | 42m | —* | **≤ 30m** (stretch) |

\* Re-measure with `scripts/ci/collect-baseline.sh` after a window of non-cancelled runs.

**Scope ideas (not yet scheduled):** live `@smoke` flake reduction (TLS/hosting),
localhost E2E stability on deploy-uat, supervised PROD promotion dry-run, regenerate
baseline table in [ci-cd-baseline.md](./ci-cd-baseline.md) when targets are met.

**Approved initiative (phased plan):** [e2e-ci-canary-plan.md](./e2e-ci-canary-plan.md) —
`@smoke-ci` on PR CI (retries 0), `@smoke-uat` on live UAT (retries 0), full E2E
shards unchanged for prod-ready. Prod security scans noted in Phase 6 (future).

## Quick reference

| Stage | Blocking? | Workflow |
|-------|-----------|----------|
| PR → `main` | **Yes** (2 required checks) | `ci.yml` → `ci-gate`, `codeql.yml` |
| Merge → `main` | **Yes** (async, does not block merge) | `pre-uat-e2e.yml` → `promote-uat.yml` → `uat-*` tag → `deploy-uat.yml` |
| PR granular CI jobs | Visible, not individually required | `ci.yml` (startup-smoke, test-suite, flutter-*, …) |
| PR startup smoke | **Yes** (via `ci-gate`) | `ci.yml` → `_reusable-pr-startup-smoke.yml` |
| PR hints | No (advisory) | `pr-governance-hints.yml` |
| All PRs → `main` (sensitive paths) | No — reported by `execute-plan-scope`, no owner review needed (CI-GATE-D-023) | `execute-plan-scope.yml` |
| `uat-*` tag deploy | **Yes** (UAT + `prod-ready`) | `deploy-uat.yml` (tag push or `workflow_run` after promote) |
| Weekly E2E on `main` | **No** (signal only) | `e2e.yml` |
| PROD deploy / stub tag | **Yes** (environment when live) | `deploy-prod.yml` (auto after UAT `prod-ready`) |

---

## 1. Blocking — pull request to `main`

Triggered by `.github/workflows/ci.yml` → `_reusable-pr-startup-smoke.yml`,
`_reusable-test.yml`, and `codeql.yml`.

### GitHub required check names (branch protection)

**Required for merge (2 checks):**

| GitHub required check name | Workflow |
|----------------------------|----------|
| `ci-gate / CI passed` | `ci.yml` → `_reusable-ci-gate.yml` (aggregator — see maintenance note below) |
| `Analyze JavaScript` | `codeql.yml` (separate workflow; weekly schedule preserved) |

**Sensitive paths:** every in-repo PR → `main` is scanned by required `execute-plan-scope` (trusted code on `main`). Hits are **reported, not blocked**: the status is green with title `forbidden-advisory` and no owner review is needed (CI-GATE-D-023). The rest of this paragraph applies only when `FORBIDDEN_GATE_MODE=enforce` is set to restore the gate. Owner approving review on the PR head clears forbidden hits; owner-authored PRs skip the scan ([#1980](https://github.com/AgathaTrack/AgathaTrack/issues/1980)). When `main` moves after that approval but before merge, a required rebase still changes the head SHA — by default GitHub drops the review from the new commit. **Hybrid carry-forward** (owner scope-ack across non-overlapping rebase): an owner `APPROVED` review on the pre-rebase head still counts on the current head when (1) every commit landed on the PR base since the old merge-base touches no path in the PR's changed-file set (including rename `previous_filename` values), (2) the PR's logical diff vs the base is unchanged (same changed paths and identical blob SHAs per path at both heads), and (3) the owner’s latest substantive review on the PR is still that `APPROVED` review (a newer `CHANGES_REQUESTED` or `DISMISSED` on any commit—including an intermediate head after a prior rebase—blocks carry-forward). Otherwise a fresh approving review on the current head is required. PRs with no plan ID to other bases (for example integration branches) are not scanned and make no GitHub reads; plan-ID PRs to other bases only look up their control issue.

#### `ci-gate` maintenance (dependency list drift)

The `ci-gate` job uses `needs:` on every blocking caller job in `ci.yml` and
`scripts/ci/assert-ci-gate.sh` mirrors the same list. **When you add, remove, or
rename a blocking CI job**, update **all three** in the same PR:

1. `.github/workflows/ci.yml` — new caller job + add to `ci-gate` `needs:` and `_reusable-ci-gate.yml` inputs
2. `scripts/ci/assert-ci-gate.sh` — `RESULTS` map and summary table row
3. This file — granular jobs table below (if the job is user-visible)

Missing an entry lets a failing job slip through while `ci-gate` stays green.

`ci-full-audit.yml` (`audit-gate`) calls the same script, with its own sparse checkout and env. When the script gains a
`require` or a job, update that caller too: list the file under `sparse-checkout`, and either pass the job result or
declare the job skipped in `CI_SCOPE_JSON` (the audit has no `ci-e2e-affected` job). `governance-blocking-steps.test.mjs`
runs the gate with exactly the files and env each caller provides, so a missed caller fails Governance.

Reusable workflow jobs appear as **`{caller_job_id} / {reusable_job_name}`** on PRs.
The umbrella gate uses caller id `ci-gate` and reusable job name **`CI passed`**
→ required check **`ci-gate / CI passed`**. Granular flutter/test jobs remain visible
but are not individually required once the ruleset is migrated.

#### Granular CI jobs (visible on PR, not individually required)

| GitHub check name (job) | Caller job (`ci.yml`) | Reusable job `name:` | Workflow file |
|----------------------------|----------------------|----------------------|---------------|
| `startup-smoke / PR startup smoke` | `startup-smoke` | `PR startup smoke` | `_reusable-pr-startup-smoke.yml` |
| `test-suite / Governance (BDD + file size)` | `test-suite` | `Governance (BDD + file size)` | `_reusable-test.yml` |
| `flutter-analyze / Flutter (analyze & format)` | `flutter-analyze` | `Flutter (analyze & format)` | `_reusable-flutter-analyze.yml` |
| `flutter-coverage / Flutter domain coverage` | `flutter-coverage` | `Flutter domain coverage` | `_reusable-flutter-coverage.yml` |
| `flutter-integration / Flutter integration` | `flutter-integration` | `Flutter integration` | `_reusable-flutter-integration.yml` |
| `flutter-build-web / Build Flutter web` | `flutter-build-web` | `Build Flutter web` | `_reusable-build-web.yml` |
| `ci-e2e-canary / Playwright @smoke-ci canary (localhost)` | `ci-e2e-canary` | `Playwright @smoke-ci canary (localhost)` | `_reusable-e2e-local.yml` |
| `test-suite / Backend (Node.js Jest + Dart analyze)` | `test-suite` | `Backend (Node.js Jest + Dart analyze)` | `_reusable-test.yml` |
| `test-suite / E2E package audit` | `test-suite` | `E2E package audit` | `_reusable-test.yml` |
| `test-suite / Backend integration (PostgreSQL)` | `test-suite` | `Backend integration (PostgreSQL)` | `_reusable-test.yml` |
| `test-suite / ESLint (Pet Care policy ratchet)` | `test-suite` | `ESLint (Pet Care policy ratchet)` | `_reusable-test.yml` |
| `Analyze JavaScript` | — | `Analyze JavaScript` | `codeql.yml` (direct job; **required separately**) |

**Legacy branch protection (replace in ruleset):** the nine individual flutter/test
checks listed in **Main protection** ruleset should be removed when
**`ci-gate / CI passed`** is added. Keep `Analyze JavaScript`.

**Optional (visible, not required individually):** `flutter-test (<shard>) / Flutter tests (<shard>)` —
one matrix leg per shard in [`flutter_app/test/ci_shards.json`](../../flutter_app/test/ci_shards.json); the
aggregate `flutter-test` result and `flutter-coverage / Flutter domain coverage` are enforced via `ci-gate`.

**Blocking via `ci-gate`:** `ci-e2e-canary / Playwright @smoke-ci canary (localhost)` —
PR Playwright canary (`@smoke-ci`, retries 0), including three org journeys (discovery, profile, dashboard) plus `flutter-helper-canary.spec.ts` (shared `enableFlutterAccessibility` on `about:blank`; **ci-canary only** — listed in `e2e/scripts/shard-files.mjs` `NON_SHARD_SPECS` so Pre-UAT shards and PR affected legs do not schedule it). Required when `flutter-build-web` succeeds; skipped when build fails (gate still fails on build). Enforced in `scripts/ci/assert-ci-gate.sh`. See [e2e-ci-canary-plan.md](./e2e-ci-canary-plan.md).

**Full org journey E2E** (frozen Shelter specs; 13 specs in `org-e2e-specs.mjs`) is run by **no workflow**: run it locally with `cd e2e && npm run test:org-journey`. It is **not** in `ci-full-audit.yml` (which runs only the `@smoke-ci` canary) or in active `pre-uat-e2e.yml` (9 **duration-balanced** Pet Care shards — see `node e2e/scripts/shard-files.mjs --summary`; indices shift when specs/timings change). Governance still runs `check-org-e2e-locators.mjs` when org Flutter changes without a matching E2E touch.

#### Path-scoped PR CI (`ci-scope`)

**Which PRs get CI:** PRs into `main`, into programme integration branches (`cursor/*-integration-*`) and
into agent work branches (`claude/**`) — the same PR tier everywhere, so phase PRs into an integration line
are no longer gated only by local pre-push (parallel-programmes §6 TEST.2).

`ci.yml` job **`ci-scope / Resolve CI scope`** classifies the PR diff (shared rules in
`scripts/ci/ci-scope-lib.sh`, also used by `pre-push-changed.sh`). Flutter jobs may be
**skipped** when out of scope; `ci-gate` accepts `skipped` only for jobs listed in
`skip_jobs` in the scope JSON.

| Always runs | May skip on narrow diffs |
|-------------|--------------------------|
| `startup-smoke`, `test-suite` (governance + backend + e2e audit), CodeQL | Flutter analyze*, shards, coverage, integration, build-web, `@smoke-ci` canary, `ci-e2e-affected` |

\*Flutter **analyze** still runs when `server/routes/**` or `server/lib/**` changed (API contract), even if `flutter_app/**` is untouched.

**E2E-only PRs** (`e2e/**` without `flutter_app/**`): skip the Flutter unit stack; run **cached web build** (when Flutter inputs unchanged) + `@smoke-ci` canary + **`ci-e2e-affected`** matrix legs chosen by `e2e/scripts/select-affected-specs.mjs` (≤720 s budget, ≤2 legs; broad infra edits keep tiers 0–1 only). `resolve-ci-scope.sh` drops `server/**` paths before selection so **backend-only PRs stay short** (canary + post-merge Pre-UAT cover server changes). `e2e/package.json` / `e2e/package-lock.json` still force the **full** CI stack.

**Web build cache:** `pre-uat-e2e.yml` on `main` **saves** `flutter_app/build/web`; PR `ci.yml` **restores** it (`web_cache: restore`). First PR after a cache miss builds normally. On cache **hit**, Flutter setup/build steps are skipped but **`verify-web-artifact.sh` still runs** on the restored tree. Cache key includes PostHog presence (`ph0`/`ph1`) and hashes build scripts plus `flutter_app` inputs.

**Force full suite:** PR label `ci-full`, commit message token `[ci-full]`, or `workflow_dispatch` with `force_full: true`. The label is read live but adding it does not start CI: add it before a push, or re-run the PR's CI. The token is read from the PR head commit. If the labels cannot be read, the full stack runs. The step summary names the escape that applied. Release and merge-gate tooling PRs use this as full-suite evidence (autonomous-pr-policy §Merge gates).

**Fail-closed scope (CI-GATE-D-022):** a reduced profile is only derived from a diff that was read successfully and is non-empty. The resolver validates base and head as commits, reads the diff NUL-delimited with `--no-renames` (both sides of a rename are classified), and checks the git exit status. A missing or shallow base, a missing merge base, a failed `git diff`, or an empty diff forces the full stack with a `::warning::` and a `Fail-closed` line in the step summary. The reason can contain PR-controlled path names (git allows newlines in filenames), so `%`, CR and LF are percent-encoded before they reach workflow-command output. A path no rule classifies forces the full stack, except docs (`docs/`, `.cursor/`, `.agents/`, root `*.md`, …) and the explicit tooling allowlist in `ci-scope-lib.sh` (`scripts/**`, `.github/scripts/**`, `.github/ISSUE_TEMPLATE/**`, `.claude/**`, two `.github/*.json` pipeline configs). Scope errors can therefore only add validation, and `ci-gate` still rejects any skip the scope did not list.

**Never skip (force full):** migrations, `server/config/security.js`, `flutter_app/lib/core/**`, `e2e/package.json`, `e2e/package-lock.json`, `.github/workflows/**`, server/flutter lockfiles, `scripts/ci/**`, and any unclassified path.

#### Flutter shards (manifest-driven matrix)

Shards are defined once in [`flutter_app/test/ci_shards.json`](../../flutter_app/test/ci_shards.json)
(shard id → test roots). `scripts/ci/flutter-shards.mjs` serves every consumer: the `flutter-test` matrix
in `ci.yml` / `ci-full-audit.yml` (via ci-scope `run_shards`), `run_tests_ci_shard.sh`,
`merge_flutter_coverage.sh` and `pre-push.sh`. Governance runs `node scripts/ci/flutter-shards.mjs check`:
every active `*_test.dart` must be owned by **exactly one** shard (frozen roots from the frozen-domains
manifest and the integration dir are excluded). Adding or splitting a shard = editing the manifest only.

**Batched runner.** `run_tests_ci_shard.sh` → `scripts/ci/flutter-shard-runner.mjs` runs each shard in
batches of up to 24 files, one `flutter test --concurrency 4 --coverage` process per batch (instead of one
process per file, ~5–6 s startup each). Linux `flutter_tester` intermittently segfaults while collecting
coverage and the tool can then hang, so every batch runs under a no-progress watchdog (90 s): a failed batch
re-runs only its non-passing files one per process; a killed batch re-runs all its files one per process.
A file that passes only in isolation is reported as a warning in the job summary. Roots in the manifest's
`perFileRoots` (currently `test/features/auth`, which crashes the collector when batched) always run one
file per process. Coverage is merged in Node (`scripts/ci/lcov-merge.mjs`), so shards and the coverage job no
longer install apt `lcov`. Measured on a 4-vCPU box (2026-09-30): the six shards take 46–75 s each
(`auth`, whose files run one per process, is the longest); the `health` shard alone took 315 s with one process per file.

**Local pre-push runs shards without coverage.** No local gate reads coverage, so `pre-push.sh` sets
`FLUTTER_SHARD_COVERAGE=0` (`PREPUSH_FLUTTER_COVERAGE=1` restores it). The runner then drops `--coverage`,
runs each shard as one batch, and batches `perFileRoots` too, since their isolation exists only for
collector crashes. The watchdog and isolated re-run of a failed batch still apply. CI shard jobs keep
coverage on (the default). `pre-push-changed.sh` runs `flutter test` at the same concurrency as the runner
(`min(4, cpus)`, override `FLUTTER_TEST_CONCURRENCY`).

**All shards run whenever the Flutter stack runs.** Per-domain shard selection was removed in plan
`test-health-ci-5f3a`: with batched shards a full run costs about the wall-clock of one shard, and running
every shard keeps the domain coverage gate and cross-domain widget tests on every Flutter PR (they were
skipped on narrow PRs, and CI does not run on push to `main`). `pre-push-changed.sh` still narrows locally
by running `flutter test` under `test/features/<domain>/`.

**Drift backstop:** non-blocking **`CI full audit (main)`** (`ci-full-audit.yml`) runs the **full** suite on `main` once **12 merges** have landed since the last audited commit, or when no audit ran in the last **7 days**. The check runs after each successful UAT promotion (`scripts/ci/merge-audit-counter.sh`) and reads the last audit from the workflow's own run history; it keeps no saved state, because this workflow may not write the Actions cache. A failed audit still counts as an audit. A failed audit turns the run red and opens a `ci-audit` issue for manual triage; while that issue is open, later failures comment on it (`scripts/ci/spawn-ci-audit-agent-issue.sh`). `audit-gate` must not set `continue-on-error`, which would hide the failure from the alert job. Weekly `audit-advisory.yml` runs raw `npm audit --audit-level=high` on `main` (unfiltered; opens debt issues).

#### npm audit gate (blocking PR / pre-push)

Blocking checks use `node scripts/npm_audit_gate.js --package server|e2e` (not bare `npm audit`):

1. **Production tree** — `npm audit --audit-level=high --omit=dev` must report zero high/critical findings (no allowlist).
2. **Full tree** — any remaining high/critical must match an active row in `scripts/npm-audit-allowlist.json` scoped to that package. Expired rows fail the gate until removed or renewed with owner approval.
3. **Fail closed on unmapped findings** — any high/critical advisory in the full tree without a parseable GHSA id fails the gate, even when other findings are allowlisted (the allowlist is keyed by GHSA id only).

| Decision | Date | Rationale |
|----------|------|-----------|
| Dual prod-then-allowlist gate | 2026-11-18 | **GHSA-fc5q-39xc-vjpf** (picomatch, Jest dev-deps only) has no patched npm release; prod tree is clean; owner approved a 30-day exception ([#2436](https://github.com/AgathaTrack/AgathaTrack/issues/2436)). Rejects hiding production vulnerabilities. |
| Keep `audit-advisory.yml` unfiltered | 2026-11-18 | Weekly job remains belt-and-suspenders visibility; blocking PR gate is the only place allowlist applies. |
| Allowlist warns when advisory disappears | 2026-11-18 | Stale rows are logged so agents remove them after upstream fix ships. |
| Remove GHSA-fc5q-39xc-vjpf allowlist row | 2026-11-18 | Registry reports no high/critical for picomatch; the row was stale. Owner asked for removal now rather than waiting for the 2026-12-18 expiry. The gate fails again if the advisory returns. |

Refs: [#2436](https://github.com/AgathaTrack/AgathaTrack/issues/2436) · owner approval 2026-11-18.

#### Issue pipeline v2 offline suite (convention-discovered)

Governance job step `Issue pipeline v2 offline tests` runs `node scripts/ci/run-issue-pipeline-v2-tests.mjs`. The files come from the shared glob manifest `scripts/ci/pipeline-test-manifest.mjs` (`PIPELINE_TEST_GLOBS`), so no list is edited by hand. The manifest covers `scripts/issue_pipeline*.test.js`, `scripts/pipeline_*.test.js`, `scripts/pipeline_runners/*.test.js`, `scripts/github_issue_workflow*.test.js`, `scripts/issue_busy_watchdog*.test.js`, `scripts/check_delivery_issue_skill*.test.js`, `scripts/lib/pipeline_*.test.js`, `scripts/lib/execute_plan_*.test.js`, `scripts/test/deploy_prod_*.test.js`, `.github/scripts/*.test.js` and the registry test `scripts/test/script-test-reachability.test.js`. Globs are single-directory (`*` within one segment; no `**`). The runner prints one summary line (`suite=issue-pipeline-v2 files=N tests=T pass=P fail=F skipped=S exit=E result=…`) and fails on any test failure, on zero test files, or on zero tests run. Registry id `issue-pipeline-v2-tests` (`scripts/ci/governance-blocking-steps.mjs`) is the same command used by `pre-push-changed.sh` (governance scope), so pre-push and CI share one gate. `run_governance()` no longer hand-lists manifest-owned files; `scripts/test/script-test-reachability.test.js` fails if it does. Changes under `scripts/pipeline_runners/`, `.github/pipeline-agents.json` and `.github/workflows/issue-pipeline-v2.yml` set the governance scope explicitly.

#### Script test reachability registry (S11, #2750)

`scripts/ci/script-test-reachability.mjs` puts every `.test.js` under `scripts/` (recursive) and directly under `.github/scripts/` in exactly one bucket: **manifest** (the runner above), **ci** (`CI_REACHED`: a named workflow step whose `needle` appears in the workflow and names each covered file, literally or by a `*` glob), or **allowlist** (`ALLOWLIST`: an explicit gap with a reason of at least 10 characters and a tracking issue). The registry test fails on a file in zero or two buckets, a stale or duplicated entry, a needle missing from its workflow, or a manifest glob that matches nothing. A new pipeline test goes in the manifest, not the allowlist. The allowlist is empty: the 33 suites that only pre-push ran (#2750, #3032) now run in the governance step `Script tests formerly run only by pre-push`.

#### Unreached script tests (#2784)

Nineteen `scripts/**/*.test.js` files were reached by no CI step before. They now run in three places:

- **CI:** the governance job step `Script test files without another gate (#2784)` in `_reusable-test.yml` runs all 19. It is blocking, with no `continue-on-error`.
- **Pre-push:** both scripts run all 19 through the shared governance list (below).

These files are listed in the reachability registry (`scripts/ci/script-test-reachability.mjs`, #2750): as CI-reached, not as pipeline-owned manifest files.
#### One pre-push governance list

`scripts/lib/prepush-governance.sh` holds the one governance list. `pre-push-changed.sh` runs it when governance is in scope; `pre-push.sh` runs it in its `governance` stage (plus `docs-validation`) and runs the issue-pipeline manifest in its `pipeline` stage. The full suite is therefore a superset of the changed-files gate. A diff whose scope is full (`ci_scope` `FORCE_FULL`: workflows, `scripts/ci`, migrations, lockfiles, core Flutter) makes `pre-push-changed.sh` hand off to `pre-push.sh`, so one local run covers the whole suite. Neither script is a merge gate: CI on the PR head is ([autonomous-pr-policy.md](../agent-efficiency/autonomous-pr-policy.md) §Merge gates). A full-suite pass writes the same per-SHA pass record (`scripts/lib/prepush-pass-stamp.sh`); `universal_babysit.sh` reads it only to skip a duplicate local run.

The scorecard metrics block is checked, never rewritten, by pre-push and CI (`--check --allow-stale-block`): a stale block is a warning, so a run never dirties the tree or conflicts with `main`. Refresh it with `--write-scorecard` in a docs change.

#### Accepted trade-off: no CI re-run on merge to `main`

Auto-promotion (`promote-uat.yml`) does **not** re-run CI on the merge commit.
See [promotion-contract.md](./promotion-contract.md). PR gates are the pre-merge trust boundary. The combined tree is checked by Pre-UAT on the merge SHA. Ruleset 18979034 must leave "require branches to be up to date" off.

#### Atomic branch-protection migration (`ci-gate`)

**Pre-merge (on the introducing PR):**

1. Wait for a **green CI run** showing **`ci-gate / CI passed`**.
2. Copy exact check name from the run:

```bash
gh pr checks <PR_NUMBER> | rg '^ci-gate'
```

**Merge + ruleset (single edit):**

1. **Settings → Rules → Rulesets** → **Main protection**
2. **Add** `ci-gate / CI passed`
3. **Remove** the nine legacy individual flutter/test checks (keep `Analyze JavaScript`)
4. Save once

**Verify:**

```bash
gh api repos/AgathaTrack/AgathaTrack/rulesets/18979034 --jq '.rules[] | select(.type=="required_status_checks")'
```

**Troubleshooting — “Expected — Waiting for status to be reported” for `CI passed`:**

The workflow reports **`ci-gate / CI passed`**, not bare **`CI passed`**. If the
ruleset lists `CI passed`, GitHub waits forever while `ci-gate / CI passed` is
already green (two different checks). Fix: remove `CI passed` from the ruleset,
add **`ci-gate / CI passed`** exactly (copy from `gh pr checks <PR>`).

```bash
gh pr checks 193 | rg '^ci-gate'
# ci-gate / CI passed    pass    …
```

#### Atomic branch-protection migration (Flutter parallel shards — historical)

Merging this change **removes** the legacy monolithic Flutter job from CI. Until branch
protection is updated, `main` may be briefly under-protected (no Flutter gate) or PRs may
be blocked (legacy required check never reports). Treat protection update as part of the
same rollout window as the merge — not a follow-up chore.

**Pre-merge (on the introducing PR — e.g. #170):**

1. Wait for a **green CI run** on the PR targeting `main`.
2. Copy exact check names from the run (do not guess):

```bash
gh pr checks <PR_NUMBER> | rg '^flutter-'
```

Expected new contexts — **verified on PR #170** (no `(pull_request)` suffix on this repo):

- `flutter-analyze / Flutter (analyze & format)`
- `flutter-coverage / Flutter domain coverage`
- `flutter-integration / Flutter integration`
- `flutter-build-web / Build Flutter web`

Re-verify before editing branch protection (names can differ by org/ruleset):

```bash
gh pr checks 170 | rg '^flutter-'
# or via API (authoritative check-run names):
gh api repos/AgathaTrack/AgathaTrack/commits/$(gh pr view 170 --json headRefOid -q .headRefOid)/check-runs \
  --jq '.check_runs[] | select(.name | startswith("flutter-")) | .name'
```

If your ruleset UI shows a `(pull_request)` suffix, use the **exact** string from
`gh pr checks` / the API — do not strip or add suffixes by hand.

**Merge + protection (single operator session, one ruleset save):**

1. Merge the PR to `main`.
2. Open **Settings → Branches** (classic) or **Settings → Rules → Rulesets**.
3. In **one edit**, before saving:
   - **Add** all four `flutter-*` checks listed above (and keep existing non-Flutter checks).
   - **Remove** `test-suite / Flutter (analyze, test, build web)` only after the four are added.
4. **Save once** (atomic). Do not remove the legacy check in a separate save first.

**Verify immediately after save:**

```bash
gh api repos/AgathaTrack/AgathaTrack/branches/main/protection \
  --jq '.required_status_checks.contexts'
# or for rulesets: inspect the ruleset required-check list in the UI
```

**Optional shard checks** (`flutter-test (<shard>) / Flutter tests (<shard>)`) need
not be required individually — `ci-gate` fails when any matrix leg fails.

**Codegen contract:** `flutter-prep` (`_reusable-flutter-prep.yml`) runs canonical `build_runner` +
legal sync once and uploads `flutter-prep-<sha>.tar.gz`; the `flutter-test` matrix and
`flutter-integration` download, verify, and restore that archive (no redundant prep in shards).
`flutter-analyze` runs its own codegen in parallel (it analyzes the mocks) and no longer gates shards.
`flutter-build-web` needs no prep: `build_runner` only generates test mocks and the web build uses the
committed legal assets, so it starts right after `ci-scope` (its canary path is the PR critical path).
Missing or corrupt prep artifacts fail at download/verify/restore with `::error::` annotations.

**Stability note:** Keep `ci.yml` caller ids (`startup-smoke`, `test-suite`, `flutter-analyze`, etc.) and reusable
job `name:` fields aligned with this table when renaming — branch protection matches these
display strings exactly.

| GitHub check name (job) | Workflow file | What it enforces |
|-------------------------|---------------|------------------|
| `startup-smoke / PR startup smoke` | `_reusable-pr-startup-smoke.yml` | Postgres bootstrap, `node bin/start.js`, `/backend/health` + root |
| `test-suite / Governance (BDD + file size)` | `_reusable-test.yml` | BDD mapping gate (`check_bdd_coverage.js`; run `--report-only` for live counts — gate is 68% of active scenarios), priority tags, file size ≤ 500 lines. The file-size universe includes hand-written `.js` under `scripts/**` and `.github/scripts/**` (S13, #2776); no new workflow jobs were added |
| `flutter-prep / Flutter prep (codegen + legal assets)` | `_reusable-flutter-prep.yml` | canonical codegen + legal sync; uploads `flutter-prep-<sha>` for shards and integration |
| `flutter-analyze / Flutter (analyze & format)` | `_reusable-flutter-analyze.yml` | format, codegen, analyze |
| `flutter-test (<shard>) / Flutter tests (<shard>)` | `_reusable-flutter-test-shard.yml` | matrix leg per shard in `flutter_app/test/ci_shards.json`, per-shard coverage |
| `flutter-coverage / Flutter domain coverage` | `_reusable-flutter-coverage.yml` | merge shard lcov, domain coverage ≥ 70% |
| `flutter-integration / Flutter integration` | `_reusable-flutter-integration.yml` | pet profile integration tests |
| `flutter-build-web / Build Flutter web` | `_reusable-build-web.yml` | web release build + `web-build-<sha>` artifact |
| `test-suite / Backend (Node.js Jest)` | `_reusable-test.yml` | Database-free unit coverage (`server npm run test:unit -- --forceExit --coverage`, excludes `test/db`), `npm_audit_gate.js` (server) |
| `test-suite / Backend integration (PostgreSQL)` | `_reusable-test.yml` | `server/test/db` suite on ephemeral PostgreSQL 16 (bootstrap-db + canonical schema), F-17 |
| `test-suite / ESLint (Pet Care policy ratchet)` | `_reusable-test.yml` | `validate_eslint.js` ratchet on policy modules, F-20 |
| `test-suite / E2E package audit` | `_reusable-test.yml` | e2e `npm_audit_gate.js` and blocking helper unit tests (`e2e npm run test:unit`) |
| `Analyze JavaScript` | `codeql.yml` | CodeQL static analysis |

Required database tests remain strict: the PostgreSQL integration job runs
`server/test/db` against real PostgreSQL, and local full pre-push still runs
`npm test` with those suites included. Do not turn a missing database into a
passing or skipped required test. The unit-only CI command separates execution
environments; it does not replace transaction or concurrency verification.

**Note:** Exact check names appear in the GitHub PR checks UI. Verify periodically with:

```bash
gh pr checks <PR_NUMBER>
```

**Not run on every PR commit:** full Playwright E2E (too slow). Full E2E runs on UAT deploy and weekly cron.

#### Branch protection setup (`main`)

After Phase 6 merged (#168), add the startup smoke check using the **exact** string from
`gh pr checks` (not the job `name:` alone):

**Required new check:** `startup-smoke / PR startup smoke`

**GitHub UI (classic branch protection):**

1. Open **Settings → Branches** → edit the rule for **`main`** (or **Add rule**).
2. Enable **Require status checks to pass before merging**.
3. Leave **Require branches to be up to date before merging** off (`strict_required_status_checks_policy: false`). A clean behind PR may merge. See [promotion-contract.md](./promotion-contract.md).
4. In **Status checks that are required**, search for and add (see **Atomic branch-protection migration** above — add all four before removing legacy):
   - `startup-smoke / PR startup smoke` ← **new (Phase 6)**
   - Flutter parallel checks:
     - `flutter-analyze / Flutter (analyze & format)`
     - `flutter-coverage / Flutter domain coverage`
     - `flutter-integration / Flutter integration`
     - `flutter-build-web / Build Flutter web`
   - Existing CI checks if not already listed (see table above), e.g.:
     - `test-suite / Governance (BDD + file size)`
     - `test-suite / Backend (Node.js Jest + Dart analyze)`
     - `test-suite / E2E package audit`
     - `Analyze JavaScript`
5. **Remove** `test-suite / Flutter (analyze, test, build web)` in the **same** ruleset edit (step 4), then save once.
6. **Save changes**.

**Rulesets (if your org uses Rules → Rulesets instead of Branches):**

1. **Settings → Rules → Rulesets** → open the ruleset targeting **`main`**.
2. Under **Require status checks to pass** → **Add checks**.
3. Search `startup-smoke / PR startup smoke` and select it.
4. Save / publish the ruleset.

**Verify (admin or maintainer):**

```bash
gh pr checks 168   # or any open PR to main — copy exact check names
gh api repos/AgathaTrack/AgathaTrack/branches/main/protection \
  --jq '.required_status_checks.contexts'
```

If the search box does not show the new check, push a commit to a PR targeting `main` and
wait for one green **CI** run — GitHub only lists checks that have reported at least once.

---

## 2. Advisory — pull request to `main`

| Check / action | Workflow | Behavior |
|----------------|----------|----------|
| `Governance hints (advisory)` | `pr-governance-hints.yml` | PR comment only; does not block merge |
| `execute-plan-scope` | `execute-plan-scope.yml` (`pull_request` + `pull_request_review` submitted or dismissed; **commit status** posted with `GITHUB_TOKEN`; runner checks out trusted `main` only) | **All** in-repo PRs to `main`: `agent-safety-lib` forbidden-path scan (`scripts/lib/execute_plan_scope_nonplan.js`); hits are report-only (CI-GATE-D-023); owner-authored PRs skip the scan. Execute-plan branches still run the snapshot scope matcher (phase/release/sync rules). Non-plan PRs: config, PR-load, file-list and reviews-read errors use reason `error` (enforce) or `error-advisory` (report-only). Plan PRs: an unreadable review list means no owner ack; ordinary (non-support) plan PR read/list errors throw and publish no status (pending); `PullFilesOverflow` publishes `too-many-files`; support-head read/list failures publish `error` (see execute-plan-v2 decision log, 2026-11-18). In the default report-only mode a GitHub outage does not fail non-plan PRs. Fork PRs: the read-only workflow token cannot post status — the required check stays pending/failed and merge is blocked (same outcome as before, without a fork-specific message). Trust for same-repo PRs: trusted `main` checkout. Spec: [execute-plan-schema §v2 scope](../agent-efficiency/execute-plan-schema.md) · shipped [#1980](https://github.com/AgathaTrack/AgathaTrack/issues/1980) |

---

## 3. Blocking — UAT release pipeline

Full tier model: [e2e/uat-deploy-tiers.md](../e2e/uat-deploy-tiers.md).

**CI owns promotion:** every merge to `main` triggers async **Pre-UAT E2E**
(`pre-uat-e2e.yml` on `push`). A green run chains to
**Promote UAT** (`promote-uat.yml` via `workflow_run`) → `uat-*` tag → **Deploy UAT**
(`deploy-uat.yml` via `workflow_run`). The tested commit is promoted even when `main` has
advanced, unless a later commit already has a `uat-*` tag (AEC-D-019).

Pre-UAT does **not** block merge — it runs post-merge only. Manual replay:
`workflow_dispatch` on `pre-uat-e2e.yml` or `promote-uat.yml`; ops localhost replay:
`scripts/agent-uat-babysit.sh` (see [e2e/uat-agent-babysit.md](../e2e/uat-agent-babysit.md)).

| Stage / job | Blocking? | Purpose |
|-------------|-----------|---------|
| Pre-UAT E2E (`pre-uat-e2e.yml`) | **No** (post-merge async) | Full localhost Playwright on `origin/main` HEAD |
| Pre-UAT `csp-prod-smoke` (`csp-prod-smoke` job) | **No** for merge; **Yes** for promotion (required by `gate-summary`) | `security.csp-prod.spec.ts` (`--grep @csp-prod`) on a server started **without** `E2E=1` (production CSP). Needs `resolve-commit` and `build-web`; CI-GATE-D-019 |
| `Pre-UAT E2E gate` (`gate-summary`) | **No** for merge; **Yes** for promotion | Aggregates `build-web`, all `e2e-full` shards, and `csp-prod-smoke`; requires all three green and records the tested commit as artifact `pre-uat-tested-<sha>`, so Pre-UAT E2E ends `success` and the automatic UAT tag path in `promote-uat.yml` can run (`workflow_run` still fires on failed Pre-UAT runs, but tagging jobs are skipped unless conclusion is `success`) |
| Promote UAT (`promote-uat.yml`) | **Yes** (implicit) | Create `uat-*` tag on the commit a green Pre-UAT tested |
| `Build Flutter web` (`build-web`) | **Yes** | Web build + artifact for UAT deploy |
| `Build and deploy to UAT` (`deploy`) | **Yes** | FTP/SSH deploy |
| `UAT post-deploy smoke` (`smoke`) | **Yes** | HTTP health on live UAT (`scripts/uat-post-deploy-smoke.sh`) |
| `Prod ready` (`prod-ready`) | **Yes** (aggregate) | Required for PROD environment gate |

**Advisory (non-blocking):** `uat-live-e2e.yml` — nightly in-host SSH loopback API smoke (WAF-proof); optional manual browser `@smoke-uat` (WAF inconclusive).

**`prod-ready` validation:** `scripts/ci/assert-uat-gates.sh` — deploy + HTTP smoke + migrations only.

**Phase 4 build experiment:** UAT `build-web` skips `flutter clean` by default (`run_clean=false`).
Set repo variable `UAT_FLUTTER_CLEAN=true` on push, or `workflow_dispatch` input
`run_clean=true`, to restore the pre-experiment path. Manifest + job summaries record
`run_clean` for duration comparisons.

**Backend FTP staging (Phase 5):** UAT and PROD use `scripts/ci/stage-backend-deploy.sh`
(`--target uat` → `.uat-backend-deploy/`, `--target prod` → `.prod-backend-deploy/`).
Excludes `node_modules`, tests, and `.env`; copies `db/migrations/` into the staging tree.
Job summaries record `staging_dir` and `migration_count`.

**UAT database migrations (Phase 5):** when `UAT_SSH_ENABLED=true`, the SSH deploy
bundle runs `node scripts/migrate.js status` and records `migrate_pending_count` in
`~/.uat-deploy-state.env`. Set UAT environment variable `UAT_AUTO_MIGRATE=true` to
also run `migrate.js up` over SSH (mirrors prod). `prod-ready` fails when live
status shows pending migrations and auto-migrate is off. FTP-only deploys still
require manual SQL; the migration gate is skipped when status cannot be collected.

---

## 4. Signal only — weekly / manual E2E

Workflow: **E2E (Playwright)** — `.github/workflows/e2e.yml`

| Job | Blocks merge? |
|-----|---------------|
| `Playwright E2E (localhost)` | No |
| `Weekly E2E failed` (`notify-on-failure`) | No — warning on scheduled failure only |

### Weekly security and performance (advisory)

Stack boot for ZAP/k6 matches PR CI: `scripts/ci/weekly-localhost-stack.sh` runs
`e2e/scripts/bootstrap-db.sh` on `ubuntu-24.04` (PostgreSQL via `pg_ctlcluster`) before
starting the Node server. **Setup steps fail the job**; scan steps use step-level
`continue-on-error` so a red finding or threshold breach does not mask a broken stack.

| Workflow | Schedule | Blocks merge? | Artifacts (14-day retention) |
|----------|----------|---------------|------------------------------|
| `quality-kpis.yml` — PR CI / Pre-UAT KPIs + remedial commit share | Mon 07:00 UTC | No | `ci-health-kpis` (`ci-health-kpis.md`) — **Platform / release** reviews weekly |
| `security-dast.yml` — ZAP baseline vs localhost stack | Mon 07:00 UTC | No | `zap-baseline-report` (`report_html.html`) — **Security** reviews findings |
| `perf-weekly.yml` — k6 `e2e/perf/api-smoke.k6.js` vs localhost | Mon 08:00 UTC | No | `k6-smoke-summary` (`k6-summary.json`) — **Platform / release** reviews p95 & error rate |
| `audit-advisory.yml` — npm audit on `main` | Mon 06:00 UTC | No | — (opens debt issue on high+) |

Web release builds also run `scripts/ci/check-web-bundle-budget.mjs` (ratchet via
`scripts/ci/web-bundle-budget.json`) inside `_reusable-build-web.yml`.
The ratchet guards against unplanned growth, not planned features: a PR that grows the bundle on purpose
raises the cap in the same diff and states before/after bytes in its body (execute-plan PRs may edit the file only when an in-scope phase
is scoped under `flutter_app/`).

---

## 5. PROD deploy prerequisites

Workflow: **Deploy Production (agathatrack.com)** — `.github/workflows/deploy-prod.yml`

### Auto-promotion (default)

After **Deploy UAT** completes with green **`Prod ready`**, `deploy-prod.yml` runs via
`workflow_run` (no manual dispatch). If UAT failed or `Prod ready` was not green, the
**Block promotion when UAT failed** job fails the production workflow (no FTP/SSH, no stub
tag) so a green prod run always means promotion was allowed. Behaviour depends on repo variable
`PROD_DEPLOY_ENABLED`:

| `PROD_DEPLOY_ENABLED` | FTP/SSH deploy | Release tag |
|-----------------------|----------------|-------------|
| unset / not `true` | **Skipped** (intentional success) | `vX.Y.Z-rc.N` stub tag |
| `true` | Full deploy + smoke | Stable `vX.Y.Z` |

Stub mode writes an explicit step summary: no FTP/SSH steps ran. Semver is automatic
— see [promotion-contract.md](./promotion-contract.md).

### Manual `workflow_dispatch` / release publish

1. **Same commit SHA** validated on UAT (via `uat-*` tag deploy).
2. GitHub Environment **`PROD`** must require status check (live deploy only):
   - **`Deploy UAT / Prod ready`** (exact name — verify in Settings → Environments → PROD).
3. **Promoted web artifact** `web-build-<sha>` from a UAT run with green `Prod ready`.
4. Optional: environment reviewers / wait timer.

### PROD frontend promotion

| Path | When | Behavior |
|------|------|----------|
| **Promoted (default)** | UAT artifact exists | `download-uat-artifact.sh` → manifest provenance check → FTP deploy |
| **Fail closed** | Release publish, or dispatch without fallback | Job fails if artifact missing/expired |
| **Rebuild fallback** | `workflow_dispatch` + `rebuild_if_missing: true` | Rebuilds via `build-flutter-web.sh`; summary records `non-promoted-rebuild` |

`workflow_dispatch` inputs:

| Input | Purpose |
|-------|---------|
| `ref` | Commit SHA, tag, or branch (must match UAT-validated SHA) |
| `uat_run_id` | Pin specific UAT workflow run (recommended when multiple runs exist) |
| `rebuild_if_missing` | Audited override when artifact expired (default `false`) |

Build contract: [ci-build-artifact-contract.md](./ci-build-artifact-contract.md).

**Backend FTP staging:** `scripts/ci/stage-backend-deploy.sh --target prod` stages to
`.prod-backend-deploy/` (same exclusions as UAT). SSH runs `migrate.js up` + Passenger
restart over SSH after whitelisting the runner IP via `PROD_CPANEL_API_TOKEN` and
`scripts/o2switch-ssh-whitelist.sh` (no `npm ci` on CloudLinux — use cPanel Run NPM
Install when `package.json` changes).

Post-deploy blocking job:

| Job | Purpose |
|-----|---------|
| `Production post-deploy smoke` | `curl` health + landing |

---

## 6. Failure taxonomy

| Category | Examples |
|----------|----------|
| **Infra / transient** | Runner timeout, network flake |
| **Test regression** | Jest/Playwright/analyze failure |
| **Environment / hosting** | Passenger down, `node_modules` symlink, WAF, TLS |
| **Gate misconfiguration** | Wrong required check on environment, masked job failures |

---

## 7. Operator verification (`gh` CLI)

```bash
# Recent UAT deploy outcomes
gh run list --workflow=deploy-uat.yml --limit 10

# Gate jobs for a specific run
gh run view <RUN_ID> --json jobs --jq '.jobs[] | {name, conclusion}'

# PR required checks
gh pr checks <PR_NUMBER>

# Branch protection (admin)
gh api repos/AgathaTrack/AgathaTrack/branches/main/protection

# PROD environment protection rules
gh api repos/AgathaTrack/AgathaTrack/environments/PROD
```

Confirm **`Deploy UAT / Prod ready`** appears in the PROD environment required checks.

---

## 8. BDD coverage gate

Live counts: `node e2e/scripts/check_bdd_coverage.js --report-only`

Gate: **68% of active scenarios mapped** (computed by `e2e/scripts/check_bdd_coverage.js`; run `--report-only` for live counts). Do not hard-code scenario totals in docs or workflow comments.

---

## 9. Workflow run summaries

Major jobs append a standardized table to the Actions **Summary** tab via
`scripts/ci/append-summary.sh`. Fields include:

| Field | Meaning |
|-------|---------|
| `workflow` | Logical workflow id (e.g. `deploy-uat`) |
| `job` | Job name |
| `duration_sec` | Wall-clock job duration |
| `artifact` | Uploaded artifact name when applicable |
| `run_id` | GitHub Actions run id |

UAT `prod-ready` also writes a gate table via `scripts/ci/assert-uat-gates.sh`.

---

## 10. Workflow hardening (#2478)

GitHub blocks `pull_request_target` in public repositories from **2026-12-02** unless an Actions event policy allow-lists it. Migration is staged on a light-plan integration branch; this section records gates that land in **Phase 1** before event trigger changes.

| Control | Mechanism |
|---------|-----------|
| Guard-rail visibility (R2) | No owner review (`CODEOWNERS` removed, CI-GATE-D-023). `guard-rail-change-alert.yml` opens or updates an issue after `.github/**` changes land on `main`. |
| Least-privilege workflows (R5) | Every workflow YAML declares top-level `permissions:` before `jobs:`. |
| Permissions lint | `actionlint.yml` runs `node scripts/ci/check_workflow_top_level_permissions.js` after stock actionlint. |
| `pull_request_target` ban | `actionlint.yml` runs `node scripts/ci/check_workflow_no_pull_request_target.js` (Phase 3 — no workflow file may declare the event). |
| Action SHA pins (R6) | Deploy and secret-consumer workflows (manifest in `scripts/ci/workflow_deploy_secret_consumers.js`) must reference third-party actions with a full commit SHA. Enforced by `node scripts/ci/check_workflow_action_sha_pins.js` in `actionlint.yml`. Remaining workflows may keep version tags until a later hardening pass. |

**Decision:** CI-GATE-D-014 — Phase 1 enforces missing top-level `permissions:` only; banning `pull_request_target` in actionlint waits until Phase 3 so open migration PRs do not fail lint while five workflows still use the event ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478)).

**Decision:** CI-GATE-D-015 — Phase 1b pins third-party actions to commit SHAs on deploy and secret-consumer workflows only; `appleboy/ssh-action` pins (including `script_path` guards) remain on the UAT deploy shellcheck script as an additional deploy safety check ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478)).

**Decision:** CI-GATE-D-016 — Phase 2 consolidates PR-event relays into `pull-request-relay.yml` on `pull_request` (driver, `pr-review-request`, `auto-babysit`, merge handler). Relay jobs hold `actions: write` only; secret-bearing handlers stay on `workflow_dispatch` + `automation` on `main`. `execute-plan-scope` remained on `pull_request_target` until Phase 3 ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478)).

**Decision:** CI-GATE-D-018 — `execute-plan-driver.yml` accepts optional `head_ref` / `base_ref` on `workflow_dispatch`; `plansForEvent` resolves relay dispatches to the matching plan when either ref is non-empty (issue [#2823](https://github.com/AgathaTrack/AgathaTrack/issues/2823)). `pull-request-relay.yml` driver job passes `github.event.pull_request.head.ref` / `base.ref` via env into `gh workflow run -f` so same-repo PR events no longer fan out to every active plan.

**Decision:** CI-GATE-D-020 — **GH-02** trigger filtering: canonical `scripts/lib/execute_plan_driver_dispatch.js` + `execute_plan_driver_trigger.js` (`planIdFromRefs`, kill switch, `disabled_manually`, strict 422). Relay: `dispatch-execute-plan-driver-relay.js` with trusted-main bootstrap fallback. `execute-plan-driver.yml`: `preflight` job (issues label `if` + `execute-plan-driver-preflight.js`) gates the `automation` `drive` job. Measure workflow records vs runner allocation separately (scheduled triggers still create workflow runs when `off`). Supersedes parallel #2915 relay-only scope.

**Decision:** CI-GATE-D-022 — **GH-05a** fail-closed scope resolution: an unreadable, incomplete or empty diff, or an unclassified path, forces the full stack instead of `DOCS_ONLY`/`SCRIPTS_INFRA` (replayed against the live resolver: invalid base, empty diff and failed `git diff` each returned `DOCS_ONLY` with every product job skipped before this change). Server lockfiles now force full as documented (the `server/*` rule had shadowed them). Automation-profile allowlisting (GH-05c) is not part of this decision.

**Decision:** CI-GATE-D-024 — **Working full-suite escapes.** The scope step gets `GH_TOKEN` and the PR head SHA. Without them the `ci-full` label lookup failed silently and the `[ci-full]` token was read from GitHub's merge commit, so neither worked on PRs. Unreadable labels now fail closed to the full stack. Dispatched runs check out history in `startup-smoke` and `backend-integration`, because the schema gates need a merge base when there is no PR base commit (seen on [#3212](https://github.com/AgathaTrack/AgathaTrack/pull/3212)).

**Decision:** CI-GATE-D-017 — Phase 3 moves `execute-plan-scope.yml` to `pull_request` (same PR lifecycle types as before) while keeping `pull_request_review` (`submitted`, `dismissed`) so owner approval still re-evaluates forbidden-path hits without a new push. `actionlint.yml` enforces `check_workflow_no_pull_request_target.js`. Same-repo trust relies on trusted `main` checkout plus Guard-rail owner review on `.github/` ([#2478](https://github.com/AgathaTrack/AgathaTrack/issues/2478)).

**Decision:** CI-GATE-D-023 — **No owner review on any PR** (owner request, 2026-12-26). `execute-plan-scope` reports sensitive paths (`agent-safety-lib.js`: migrations, auth, billing, secrets, infra, `server/config/security.js`) instead of blocking them, and `.github/CODEOWNERS` is removed. Plan PRs still fail on files outside their own plan scope; an agent fixes those (`fix-scope`) instead of waiting for an owner. Accepted risk: changes to those paths and to `.github/**` can merge on Copilot, Codex and CI alone. Rollback: set `FORBIDDEN_GATE_MODE: enforce` in `execute-plan-scope.yml` and restore `CODEOWNERS`; any unrecognised non-empty value also enforces. Supersedes the owner-review parts of CI-GATE-D-017 and [#1980](https://github.com/AgathaTrack/AgathaTrack/issues/1980).

**Decision:** CI-GATE-D-019 — `pre-uat-e2e.yml` job `csp-prod-smoke` runs `e2e/playwright/tests/security.csp-prod.spec.ts` (`--grep @csp-prod`) against `bin/start.js` with the production CSP (`E2E` unset). It needs `resolve-commit` and `build-web`, and `gate-summary` requires its `success` result, so a failure blocks UAT promotion. It runs post-merge like the rest of Pre-UAT and does not gate merge to `main`. Landed in #2856 (Refs #2832).

**Decision:** CI-GATE-D-021 — **Closed or merged PR lifecycle hardening (GH-03).** `pull_request` CI uses a **checkout-free** live eligibility step (`gh api` in `ci.yml` `pr-eligibility`; `scripts/ci/classify-pr-via-gh.sh` for reuse/tests), then a **single immutable** full checkout at `github.sha` (`ci-scope`, `_reusable-build-web.yml` default `ref`). Post-checkout re-verify propagates closure to `ci-scope` lifecycle outputs and to `ci-gate` via `resolveEffectiveLifecycleOutcome` (`scripts/lib/ci_pr_eligibility.js`, `scripts/ci/assert-ci-gate.sh`). Allowed lifecycle skips are allowlisted; `api_error` and unknown outcomes **fail** the gate. Lifecycle skip exits **0** only when validation jobs did not succeed (no false certification). E2E legs require `flutter-build-web` success and non-empty `deploy_sha`. Trusted `pull-request-relay.yml` babysit/review jobs checkout `main` and dispatch through `.github/scripts/dispatch-pr-handler-relay.js` (inline `gh api` bootstrap when absent). `execute-plan-driver` (rebased on GH-02) ignores failed **CI** `workflow_run` when every linked PR is obsolete; empty `pull_requests` resolves via `listPullsForCommit`; API errors stay conservative (`active()` not silent `[]`). Complements GH-02 ([#2917](https://github.com/AgathaTrack/AgathaTrack/pull/2917)); does not replace it.

| Outcome | Observable behaviour |
|---------|---------------------|
| `proceed` | Normal PR CI (`github.sha` checkout) |
| `skip_closed` / `skip_merged` | Jobs skipped; gate summary says **CI skipped** (not merge-ready) |
| `skip_superseded` | Event head SHA ≠ current head; skip (no stale validation) |
| `api_error` | Eligibility or gate fails closed; actionable error |

---

## Document maintenance

Update this file when:

- Adding/removing required jobs
- Changing PROD promotion rules
- Renaming workflows or jobs (GitHub check names follow `Workflow name / Job name`)

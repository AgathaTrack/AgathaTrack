---
name: babysit-uat
description: Babysit+ through merge, then in-session pre-UAT watch — only on autonomous-pr-policy Driver routing rows 2, 4, 8b and 12. On failure delegates to /e2e-debug. Does not poll promote-uat or deploy-uat.
disable-model-invocation: true
---

# Babysit-UAT

v2 plans: merge, Pre-UAT watching and promotion are done by `tick` and the driver; use this skill's
e2e-debug path only when `tick` returns a `remedial` action.

**Babysit+ through merge**, then **pre-UAT E2E green** for that merge commit on `main`. Does **not** poll `promote-uat` or `deploy-uat` (current policy).

**Builds on:** `/babysit-plus` (**§Pre-PR critical review** including documentation sync, then §0–7, §7b roadmap child handoff) · **Remedial:** `/e2e-debug` (§Phase 3) · **Canonical policy:** `docs/agent-efficiency/autonomous-pr-policy.md`  
**Shard risk:** `scripts/babysit_uat_shard_risk.mjs` · **Scope resolve:** `scripts/e2e_debug_resolve.mjs`  
**Manual ops sibling:** `scripts/agent-uat-babysit.sh` (full replay; ops only)

Agent merge on the PR under babysit-uat is permitted when [`AGENTS.md`](../../../AGENTS.md) §Autonomy and merging allows.

## Spin-off PRs (same session)

Same rule as babysit-plus: do not end the run while any PR you opened is still open (autonomous-pr-policy §Driver routing row **14b**). On each spin-off, use **`/babysit-plus`** through merge when targeting `main` unless the spin-off matches policy rows 2, 4, 8b, or 12. Parent issue linkage: autonomous-pr-policy §Spin-off session scope.

---

## Router (babysit-uat)

**Profile:** `diff-scoped` — do not run full domain taxonomy before merge.

1. PR changed files → existing `babysit_uat_shard_risk.mjs` (Phase 2 below).
2. Load protocols only when journey-level PR (e.g. `bdd-journey` exit profile, material E2E spec changes) → `.cursor/agent-kernel/protocols/release-verification.md`.
3. Core contract unchanged: babysit+ → merge → pre-UAT watch → e2e-debug remedial loop.

---

## When to use

Canonical routing: autonomous-pr-policy §Driver routing. **`/babysit-uat` is the driver only for rows 2, 4, 8b and 12.**

| Caller | Skill |
|--------|-------|
| `/execute-plan` **v2** plan PR (any) | **None — `tick` owns it** (policy row 1) |
| **Remedial PR from `/e2e-debug`** (standalone, outside v2 plan) | **`/babysit-uat` — mandatory same-session follow-up; merge + watch** (row 2) |
| `/dependabot-batch` landing on `main` | `/babysit-uat` (row 4) |
| Sprint integration PR → `main` with shard flagged by `babysit_uat_shard_risk.mjs` | `/babysit-uat` (row 8b) |
| User invokes `/babysit-uat` on a PR | `/babysit-uat` (row 12) |
| `/execute-plan` **v1** intermediate phase PR | `/babysit-plus` only |
| `/execute-plan` **v1** final PR → `main` | `/babysit-uat` |
| Programme, pipeline, light-plan release, or other `main` PRs | `/babysit-plus` — pre-UAT async (policy rows 6, 8, 11; see policy §Post-merge pre-UAT) |

---

## Phase 0 — Entry mode

| You have | Start at |
|----------|----------|
| Feature/fix PR to merge (normal) | **Phase 1** → merge → Phase 2 watch |
| **Open remedial PR from `/e2e-debug`** (main already red) | **Phase 4** — merge remedial PR, then watch pre-UAT |
| Pre-UAT failed after your merge | Phase 3 (`/e2e-debug`) → **Phase 4** |

**Gap to avoid:** `/e2e-debug` alone does not merge. If a remedial PR exists unmerged (e.g. draft #741), run `/babysit-uat` on that PR now — do not re-run `/e2e-debug` unless the remedial branch is stale or wrong.

---

## Inputs

| Input | Required | Notes |
|-------|----------|-------|
| PR URL or branch | yes | The PR you will merge (one patch — no shard-split PRs) |
| `plan_id` | when in execute-plan | Debt-issue dedupe |
| `round` | no | `1` (default) proactive risk run; `2+` wait for CI failure before local runs |
| `merge_sha` | after merge | From `gh pr view --json mergeCommit` — ties watch to **this** PR only |

---

## Model

**`composer-2.5` only** for babysit phases (sync, triage, CI, merge, UAT orchestration). **`/e2e-debug` subagents also use `composer-2.5` only.**

---

## Phase 1 — Babysit+ (mandatory)

Run **all** of `/babysit-plus` **§Pre-PR critical review** (including `/canonical-docs sync`), then §0–7. Remedial PRs from `/e2e-debug` use the same docs gate — usually `Docs: N/A — test/infra fix` unless the remedy changes behaviour.

Required checks still pending or running, including Playwright legs and `ci-gate`: `gh pr checks <url> --watch` (babysit-plus §5) until they finish. That wait is part of Phase 1.

**Second review:** the same procedure as [`/babysit` §Second review](../babysit/SKILL.md#second-review), run before the merge claim (babysit-plus §7).

**Resolve all review conversations** on every merge this skill performs (feature PR, remedial PR, round 2+): triage every thread, reply, resolve, re-check after each push, then `gate --pr` exit `0` before `gh pr merge` (autonomous-pr-policy §Babysit skill family).

1. Sync, wait for automatic reviews (§0b), triage, debt, CI loop with review re-check after every push (§5) until CI is green on the PR head, `ci-gate / CI passed` included (plus `ci-full` for release or merge-gate tooling PRs; local pre-push is advisory — autonomous-pr-policy §Merge gates)
2. Pass `--driver babysit-uat` to the merge preflight (babysit-plus §7). **Always squash-merge** when gates pass, including the review gate (`node scripts/babysit_pr_reviews.js gate --pr <url>` exits `0`, babysit+ §7) — CI green alone is not enough (no `manual` / `labeled` modes)
3. Record `merge_sha` from merged PR

**Babysit-plus scope ends here** (not the session or turn) — continue into Phase 2 of this skill only.

---

## Phase 2 — Shard risk sense-check

From the **merged PR file list** (pre-merge proactive signal):

```bash
node scripts/babysit_uat_shard_risk.mjs --pr <n>
```

| `merge_action` | Round 1 behaviour | Round 2+ behaviour |
|----------------|-------------------|---------------------|
| `wait` (low/medium only) | Poll `pre-uat-e2e` for `merge_sha`; **no** local runs until failure | **Wait** for workflow failure first |
| `act_now` (any **high** shard) | Poll CI **in parallel** with **proactive `/e2e-debug --proactive`** on remedial branch | Wait for CI failure first |

**Zero-risk shards:** never run locally unless CI reports them failed.

---

## Phase 3 — Remedial (delegate to /e2e-debug)

When CI fails **or** `merge_action == act_now` (round 1 proactive):

Run **/e2e-debug** with:

| Parameter | Value |
|-----------|-------|
| `merge_sha` | failing merge (omit for proactive-only before first failure) |
| `failed_shards` | from `./scripts/babysit_uat_watch_preuat.sh <merge_sha> --json` when available |
| `round` | current remedial round |
| `plan_id` | when in execute-plan |

**Do not** duplicate remedial steps here — `/e2e-debug` owns triage, remedial branch, parallel shard workers, local validation, remedial PR.

`/e2e-debug` runs **Phase 0 preflight** (`e2e_debug_status.mjs`) before bootstrap — if another session is busy, wait or join the open remedial PR instead of spawning duplicate work.

**Exit Phase 3** when remedial PR is open/updated and ready → **Phase 4**.

---

## Phase 4 — Remedial PR merge + pre-UAT watch

**Applies to every remedial PR from `/e2e-debug`** (first remedial round **and** round 2+). This is the step that was skipped when `/e2e-debug` ended without `/babysit-uat`.

On the **remedial PR** from `/e2e-debug`:

1. Full **Phase 1** (babysit+ merge remedial to `main`) — mark draft **ready**, wait for and triage reviews, squash-merge when CI is green and the review gate passes
2. Record `merge_sha` from the remedial merge
3. `./scripts/babysit_uat_watch_preuat.sh <merge_sha> --json --timeout-min 90`
4. On failure → **Phase 3** again (`/e2e-debug` with `round >= 2`, failed shards only) → return to step 1
5. Repeat until watch exits 0

**Round 2+ note:** do not expand shard scope proactively — only CI-reported `failed_shards`.

---

## Watch pre-UAT (merge SHA scoped)

```bash
./scripts/babysit_uat_watch_preuat.sh <merge_sha> --json --timeout-min 90
```

Matches the workflow run triggered by **your** merge commit on `main`, not unrelated later pushes.

---

## CI retry budget

PR-head red pushes: `autonomous-pr-policy.md` §**CI retry budget**. **Additional** pre-UAT remedial rounds on `main`: max **3** full babysit-uat loops per original feature PR; then halt with control-issue / PR comment.

---

## Escalation (halt)

Same as babysit+ §9. Plus: infra-only UAT blockers (`UAT_AUTO_MIGRATE`, WAF) — human ops per `docs/e2e/uat-promote-manual.md`.

---

## Related

| Skill | When |
|-------|------|
| `/e2e-debug` | Pre-UAT remedial fix loop (Phase 3) |
| `/babysit-plus` | Intermediate execute-plan merges; PRs that skip pre-UAT |
| `/execute-plan` | Final main merge delegates here |
| `/pre-push-verify` | Before every push; `--e2e-shards` during remedial |
| `/canonical-docs` | Inherited via babysit+ pre-PR and docs gate |

**Session lifetime:** see the [session lifetime table](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#session-lifetime-2905) for when this session ends and which checkpoint allows rotating it.

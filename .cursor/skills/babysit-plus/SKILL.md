---
name: babysit-plus
description: Autonomous PR operator — mandatory pre-PR critical self-review, triage, debt issues, CI loop, squash merge when gates pass. Default driver for programme, pipeline, and light-plan release PRs (pre-UAT async on main). Policy driver routing in docs/agent-efficiency/autonomous-pr-policy.md.
disable-model-invocation: true
---

# Babysit+

Autonomous PR operator. Extends lightweight `/babysit` with mandatory triage, debt-issue tracking, CI budgets, and merge gates.

**Resolve all review conversations** before merge (reply + resolve every thread; `gate --pr` exit `0` last) — autonomous-pr-policy §Babysit skill family.

**Canonical policy (do not restate here):** `docs/agent-efficiency/autonomous-pr-policy.md`  
**Phase exit profiles:** `docs/agent-efficiency/phase-exit-checklists.md`  
**Labels / dedupe:** `docs/agent-efficiency/github-labels.md`  
**Lightweight sibling:** `/babysit` (`.cursor/skills/babysit/SKILL.md`) or built-in `/autopilot` for cloud handoff — use when debt tracking and merge automation are not required.  
**Pre-UAT sibling:** `.cursor/skills/babysit-uat/SKILL.md` — in-session pre-UAT watch on §Driver routing rows 2, 4, 8b and 12 only.

During `/execute-plan` (v1), use **/babysit-plus** for intermediate phase PRs and **/babysit-uat** for the **final** PR to `main` — never plain babysit alone. During v2, see autonomous-pr-policy §Driver routing row 1 (no babysit skill).

`/babysit-plus` is the default driver for `main`-bound programme and pipeline PRs (policy §Driver routing rows 6, 11). Pre-UAT then runs async in Actions.

**Execute-plan v2:** After phase PR merge, return to the tick loop — not a routine babysit+ stop. See autonomous-pr-policy §Execute-plan (v2).

## Session completion (authorized PR, or babysit+ invoked on it)

When the PR belongs to the current authorized task (the user asked for the change, or a handoff mechanism assigns it to you; `AGENTS.md` §Autonomy and merging), or the task names **/babysit-plus** on a PR (not lightweight `/babysit` — that skill stops at merge-ready unless the user separately asks to merge). Agent authorship alone is not authority:

| Done | Not done |
|------|----------|
| Squash merge after `babysit_pr_reviews.js gate` exit `0` or allowed `3` (§7) | First green CI |
| §9 halt with evidence on PR | Single review fix then stop |
| | "Merge when ready" / "say the word" handoff |

Minimum before final message: `wait` → triage comment if threads → resolve all → `babysit_merge_preflight.sh --claim` → `gate` → merge (or §9). GitHub CI/review subscription events continue §0–§7 while the PR is open.

## Spin-off PRs (same session)

Do not end the run while any PR you opened in this session is still open. Snags and micro-PRs are **row 14b** in autonomous-pr-policy §Driver routing — babysit each through squash merge (§0–§7 above) before your final message. Parent issue linkage: autonomous-pr-policy §Spin-off session scope (not every snag needs `Refs`).

---

## Issue claim (when this session owns an issue)

When babysit-plus implements or reopens work tied to a tracking issue, **step 1** is:

```bash
node scripts/github_issue_workflow.js start-work --issue <n> --body "…"
```

Before opening a new delivery or spin-off PR for that issue:

```bash
node scripts/check_duplicate_open_pr.js --issue <n> --head <branch> --base <base> --title "<title>" [--integration-branch <branch>]
```

Use `--force --reason "<text>"` on either command only when intentionally overriding an active holder or duplicate guard. Exit `2` means stop and triage — do not open a second PR quietly.

## Router (babysit+)

**Profile:** `full` when **implementing** a fix/feature. **`diff-scoped`** when PR already exists (triage/CI/merge only).

1. Read `.cursor/agent-kernel/ROUTER.md` with the matching profile.
2. Resolve risk + protocols; read only listed files under `.cursor/agent-kernel/protocols/`.
3. Map `verification[]` to `./scripts/pre-push-changed.sh`, Jest, flutter test, etc.
4. Escalate R2/R3 during work without asking user to restart — split via issues/phases if multiple outcomes.

**Bug workflow:** reproduce → root cause → regression test → fix → verify adjacent behaviour. No broad try/catch without proof.

---

## Inputs

| Input | Required | Notes |
|-------|----------|-------|
| PR URL or branch | yes | `gh pr view` / `ManagePullRequest` |
| `plan_id` | when in execute-plan | For debt-issue dedupe keys |
| Phase snapshot | when in execute-plan | `exit_checklist`, `allowed_paths` |
| `approved_until` | when in execute-plan | Halt if past expiry |

---

## Pre-PR critical review (mandatory)

Required for **all** agent PR work (not only babysit+). Canonical checklist: `docs/agent-efficiency/pr-review-cost-efficiency.md` · always-on rule: `.cursor/rules/pr-hygiene.mdc`.

**Before** creating or opening the PR (first push + `ManagePullRequest create_pr`), perform a **critical self-review** of the full diff against the requirement. Do not treat this as a quick skim — actively look for problems.

1. **Correctness & impact** — Re-read the requirement; trace happy paths, edge cases, error handling, and regressions. Confirm behavior matches intent; flag anything that could surprise callers or break downstream flows.
2. **Risks** — Security (auth, input validation, data exposure), data integrity, migrations, API contract drift, concurrency, and operational impact (logs, metrics, rollback).
3. **Changed-contract evidence** — For behaviour-changing diffs, complete checklist step 3 in `docs/agent-efficiency/pr-review-cost-efficiency.md` and add the PR verification bullet before `create_pr`. On fixes to an open PR, confirm or refresh that bullet before push.
4. **Design quality** — Against existing codebase patterns, assess **robustness**, **maintainability**, and **testability**. Prefer the smallest change that meets the requirement; avoid drive-by refactors.
5. **Better solution check** — If a clearer pattern, safer abstraction, or simpler approach would satisfy the requirement with equal or less scope, **adopt it now** — adjust code and tests before opening the PR. Do not defer with "we'll fix in review."
6. **Documentation sync** — Run `/canonical-docs sync` (`.cursor/skills/canonical-docs/SKILL.md` Mode A). A behaviour-changing PR without a canonical doc update is not ready to open.
7. **Verification** — Run `./scripts/pre-push-changed.sh` after any adjustments from this review.
8. **UI-touching PRs** — If the diff includes `flutter_app/lib/**/presentation/**`, theme, or router files, complete **`.cursor/agent-kernel/protocols/accessibility.md` §Quick pass** before create/update PR. Escalate to `/ui-design-deep` when theme, landing/auth, or multi-screen work applies.

Only after this review passes: commit, push, and create/update the PR. Then continue with §Workflow from step 0 (Preflight).

## Model (babysit phase)

Use **`composer-2.5` only** for steps §0–7 (sync, poll, triage, fixes, CI, merge). If the session is on a thinking/high model, **switch to `composer-2.5`** or spawn a fresh cloud agent before babysit work. Implementation may use other models; babysitting may not. During an active execute-plan (any schema), never switch model or spawn a fresh agent for this step; v2 workers never merge — the driver arms auto-merge.

---

## Workflow

### 0. Preflight

1. **Base sync (check-first)** — detect staleness without rebasing on every poll:
   ```bash
   ./scripts/babysit_sync_base.sh --pr <url> --check
   ```
   When exit `1` (behind), **`--check` only** in §0–§5 — do **not** `--push` until §7 unless autonomous-pr-policy §Proactive base sync lists a **§0–§5 `--push` exception** (sync conflict, or required CI red attributable to being behind). Re-run `--check` before every push, before the CI wait loop, and after long automatic-review polls.
   When the head ref matches `cursor/*-integration-*`, do not `--push`. A `MERGEABLE` release stays behind `main` and squash-merges. Preflight exit `4` means the release conflicts: one merge of the base into that head, then continue ([merge-policy](../../rules/merge-policy.mdc)).
2. If execute-plan v2: confirm control issue approval via `tick` / driver status (not revoked; window valid).
3. `gh pr view <url> --json state,isDraft,labels,headRefOid,baseRefName`
4. **§Halt if:** `do-not-merge`, draft (when merge intended), revoked, or expired.

### 0b. Ready for review + wait for automatic reviews (mandatory)

Applies to `/babysit`, `/babysit-plus` and `/babysit-uat`. **Copilot** is the primary automatic reviewer when enabled; it posts 2–7 min after the PR opens and **must be triaged**. Policy: autonomous-pr-policy §Automatic reviews.

1. Confirm session model is **`composer-2.5`** before this step (see §Model). During an active execute-plan (any schema), never switch model or spawn a fresh agent for this step; v2 workers never merge — the driver arms auto-merge.
2. If `isDraft`: `gh pr ready <url>` (or equivalent).
   For an engine-owned single-PR Cursor delivery in the [Actions wait pilot](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#actions-wait-pilot), try the handoff below on the initial head before the first wait. On a workflow follow-up, triage the reported event or run the final gates before arming another wait.
3. **Wait for reviews, then collect** (mandatory — do not hand-roll `gh api` calls):
   ```bash
   node scripts/babysit_pr_reviews.js wait --pr <url>
   ```
   Returns once no Copilot review or request is in progress (a PR younger than 3 min counts as awaiting Copilot; agent-authored PRs: pr-review-cost-efficiency §Agent-authored PRs). The JSON `threads` array lists **every unresolved thread** whoever wrote it. Never declare “no automated review” while `reviewers.copilot.state` or `reviewers.cursor.state` is `pending` or `threads` is non-empty. A script error is never “no threads” — fix it and re-run.
4. **Copilot unavailable:** `wait` exits `3` (Copilot still pending after 15 min) → comment `Copilot review did not finish within 15 min; proceeding on triage + CI + pre-push.` once and continue — do **not** halt. Copilot absent (never requested) → proceed.
5. **Autofix:** Off — babysit+ owns fixes; do not re-run adversarial review in agent turns (slim babysit).
6. **Second review:** once the primary review is triaged and CI is green (§5), run the procedure in [`/babysit` §Second review](../babysit/SKILL.md#second-review). It runs before the §7 claim.

### 1. Sync and conflicts

Same as `/babysit`: resolve merge conflicts preserving intent; escalate if intents conflict.

### 2. Triage (mandatory before fixes)

Triage **every** entry in `threads` from the latest `wait` output (Copilot, Cursor, human; resolved threads are already filtered out).

Post a **triage comment** on the PR summarizing every active unresolved thread:

| Bucket | Action |
|--------|--------|
| **Must-fix** | Fix in this PR |
| **Nits** | Fix if local + low-risk; else debt issue |
| **Ignore** | No code; debt issue if valid concern deferred |

Rules: see autonomous-pr-policy §Review triage. **Never ignore** blocker / critical / high / must signals. On a **behaviour-changing** PR, a missing or stale canonical doc update or missing `## Docs` in the PR body is **must-fix** (never a nit or debt issue). Low confidence → debt issue + continue during active execute-plan (`gate` exit `0`); otherwise halt with `**Needs you:**` on control issue + short chat alert.

Template:

```markdown
## Babysit+ triage

| Thread | Bucket | Action |
|--------|--------|--------|
| … | must-fix / nit / ignore | fix in PR / debt issue #… / no change |

Deferred items will be tracked per autonomous-pr-policy §Debt issues.
```

### 3. Apply fixes

- Must-fix items first.
- Nits in touched files when safe per policy heuristics.
- Run `./scripts/pre-push-changed.sh` after each logical batch.
- Never weaken CI gates to pass.
- **Close every thread** once its fix is pushed or its debt issue exists: reply (`Fixed in <sha>` / `False positive: …` / `Deferred to #<n>`) and resolve it (GraphQL `resolveReviewThread`; where a session refuses GraphQL, `POST repos/{owner}/{repo}/pulls/<n>/ccr/comments/<comment_id>/resolve`; or the GitHub UI). Rulesets block merge while any thread is unresolved.

### 4. Debt issues

For every **ignore** and every **skipped nit**:

1. Compute dedupe key per policy (`plan_id + pr_number + file_path + normalized_concern`).
2. Search existing issues (`label:review-follow-up label:tech-debt`).
3. Comment on match or create with labels `tech-debt`, `review-follow-up`, `plan:<id>` when applicable.
4. Batch ≥3 trivial nits same file/reviewer/PR into one issue.
5. On failure → `status: blocked`, `status_reason: issue_create_failed` (execute-plan).

**When you start work on a debt issue** (same session or later), comment and add `busy`:

```bash
node scripts/github_issue_workflow.js start-work --issue <n> --body "Addressing deferred review item from PR #…"
```

Deferred debt issues that are not being worked yet need no label.

### 5. CI loop

Follow `autonomous-pr-policy.md` §**CI retry budget** (red-push streak, same signature, Playwright local repro on streak 2, halt at 3/5). Respect `ci-loop` via `./scripts/pre-push-changed.sh` (exit `4` when labelled). When required CI turns green, run the [second review procedure](../babysit/SKILL.md#second-review) before the §7 claim.

**Push batching (Actions cost):** Accumulate fixes locally until `./scripts/pre-push-changed.sh` is green, then **one push** per logical batch — do not push after every single-file triage fix. Re-run pre-push after the batch, not after each file.

1. **Before watching CI:** `./scripts/babysit_sync_base.sh --pr <url> --check` — `--push` only per policy §0–§5 exceptions (not merely because exit `1`). Do not `--push` when the head is `cursor/*-integration-*`.
2. Push the accumulated fix batch, then watch until required checks finish: `gh pr checks <url> --watch`. Pending or in progress means this step is not done. A one-shot `gh pr checks` or a fixed `sleep` does not finish it. In the Actions wait pilot, use the handoff below for the newly pushed head.
3. **After every push**, `node scripts/babysit_pr_reviews.js wait --pr <url>` — new threads (human, re-requested Copilot) go back through §2–§4 in the same batch as CI fixes. CI green alone never ends the loop.
4. Before counting unrelated failures, `--check` only; `--push` when behind **only** if the red CI is attributable to being behind the base (policy §0–§5 exceptions), except an integration head.
5. Exhaust policy streak budget → halt; comment on PR + control issue (`**Needs you:**` or `/e2e-debug` handoff).

#### Actions wait handoff (pilot)

On the selected engine-owned single PR, run `node scripts/pipeline_babysit_wait.js arm --pr <number> --issue <number> --head <full-sha>` from the delivery worker. On a confirmed `armed: true` response, cancel this worker's overlapping Cursor CI, review and timer watches for this PR and end the current turn. Keep the delivery claim and reply with the Actions run link. A red check, a triage-ready finding, or a head ready for the normal merge gates resumes the same Cursor worker. On a rejected or unconfirmed dispatch, continue the normal wait in this session. A workflow follow-up applies the normal review, pre-push, SHA-pinned merge and closeout steps.

### 6. Exit checklist

When execute-plan phase declares `exit_checklist`, run every applicable item in `docs/agent-efficiency/phase-exit-checklists.md` before merge step.

**Docs gate:** `## Docs` section present; canonical doc(s) updated or `N/A — reason`; any change doc this PR fully delivers deleted (deletion guard); `related_prs` includes this PR when docs changed; `bash scripts/validate_docs.sh` passes.

Before merge attempt (autonomous-pr-policy §Merge gates): **applicable CI green on the PR head SHA** with `ci-gate / CI passed` present; integration or release PRs and merge-gate tooling changes also need **CI `ci-full`** on that SHA. Local `./scripts/pre-push-changed.sh` / `./scripts/pre-push.sh` are **advisory** (recommended before push; not blocking merge when CI is green unless `PREPUSH_MERGE_REQUIRED=1`). A pass stamp in `scripts/lib/prepush-pass-stamp.sh` only skips duplicate local runs during remediation (`universal_babysit.sh`); it does not substitute for CI.

### 7. Merge (always)

When all merge gates pass (autonomous-pr-policy §Merge gates), **always squash-merge** — babysit+ never stops at “merge-ready” without merging.

Before the claim, run the [second review procedure](../babysit/SKILL.md#second-review) so its wait does not hold the merge-lease: exit `2` goes back to triage, exit `4` waits and runs `gate` again, exit `5` escalates. The final `gate` after the claim still runs.

**Merge coordination** (mandatory — see autonomous-pr-policy §Merge coordination):

```bash
./scripts/babysit_merge_preflight.sh --pr <url> --claim --driver babysit-plus
```

`--driver` says this skill runs the merge, so the pipeline delivery guard is skipped (GITHUB-ISSUE-WORKFLOW-D-013). `/babysit-uat` passes `--driver babysit-uat`. Pass it on every preflight call that evaluates a merge (`--claim`, `--recheck`) and on `universal_babysit.sh --merge`. Engine-launched runs still go through the guard. `/ship-issue` and `/delivery-issue` orchestrators, and plain `/babysit`, never pass it.

| Exit | Action |
|------|--------|
| `0` | Proceed. An integration head (`cursor/*-integration-*`) may be `BEHIND` and still `MERGEABLE`; do not rebase it. |
| `1` | **`--claim` holds the lease** when behind — action `rebase`: `./scripts/babysit_sync_base.sh --pr <url> --push` once, re-run CI, then review gate + merge **without** `--release` until squash. If **required CI is red** after that rebase, `--release` and return to §5; `--claim` again when green (policy §Merge coordination). Action `recheck_mergeable`: fetch `mergeable` again; do not rebase an integration head. |
| `2` | Another PR holds `merge-lease` or FIFO yield, or this claim lost the lowest-number tie-break (its own label was removed) — subscribe and wait; not a halt — **do not rebase**, even when behind on the base |
| `3` | Halt. `claim_unconfirmed` (the label was written but ownership was not confirmed, or a read failed; this run's own label was removed): re-run `--claim` once; if still `3`, comment and halt. **Never merge on an unconfirmed claim.** Also `do-not-merge` or an error. |
| `4` | Integration head conflicts. One PR that merges the base into that head and resolves the conflict. Do not rebase. |

Then sync, run the review gate, and merge:

```bash
./scripts/babysit_sync_base.sh --pr <url> --push    # when behind and the head is not an integration branch; skip if up to date (a push → wait for CI green)
# Required CI red while holding merge-lease → --release, §5 fixes, --claim when green
node scripts/babysit_pr_reviews.js gate --pr <url>  # last check before merge — after any push; exit 2 → --release, back to §2
gh pr merge <url> --squash --match-head-commit <validated head sha>   # sha from `gh pr view <url> --json headRefOid`, after CI and the gate validated it; GitHub refuses if the head moved
./scripts/babysit_merge_preflight.sh --pr <url> --release
gh pr view <url> --json state,mergedAt,mergeCommit
```

**Review gate** exits (mandatory — the last step before `gh pr merge`):

| Exit | Action |
|------|--------|
| `0` | No Copilot review in progress; every thread resolved — merge |
| `2` | Unresolved threads → `--release`, back to §2 (triage, fix, reply + resolve, push, CI) |
| `3` | Copilot still pending after the timeout, nothing unresolved → §0b step 4 comment, then merge |
| `4` | Secondary review does not cover head yet → [Second review](../babysit/SKILL.md#second-review) step 4: check CI and the state comment, `gate` again, never merge |
| `5` | Secondary blocked → [Second review](../babysit/SKILL.md#second-review) step 5: escalate; never merge |
| `6` | Copilot quiescence — merge blocked until publication window elapses; triage threads; poll or retry `gate` (not exit `3`) |
| `1` | Script error → fix and re-run; never merge on an error |

Verify merge commit is ancestor of `origin/<base_branch>` before execute-plan advances to the next phase.

### 7b. Roadmap child handoff (`plan_kind: roadmap`)

When babysit+ or babysit-uat merges a **child** plan PR (not the roadmap parent):

1. On the **child** plan: `node scripts/execute_plan_runtime.js complete-plan <child_plan_id> --write`
2. On the **roadmap parent**:
   ```bash
   node scripts/execute_plan_runtime.js roadmap-set-child <roadmap_id> \
     --child <child_plan_id> --status merged \
     --pr-url <url> --merge-commit <sha> --write
   ```
3. `roadmap-next-child <roadmap_id>` — bootstrap and gate the next pending child without permission prompts when the standing grant covers remaining scope
4. When `roadmap-status` reports `complete: true`, `complete-plan <roadmap_id> --write` on the parent

**During `/execute-plan` (v2):** Phase PR squash-merge is not session completion — continue the tick loop. See `docs/agent-efficiency/plans/execute-plan-v2.md`.

**Babysit+ scope ends here** (not the session) — no in-session pre-UAT watch. Default `main` programme and pipeline PRs end at squash merge; pre-UAT runs async in Actions. Use **`/babysit-uat`** only on policy §Driver routing rows 2, 4, 8b and 12.

### 8. Post-merge (out of scope for babysit+)

When the PR merges to **`main`**, **GitHub Actions** runs `pre-uat-e2e.yml` async. Babysit+ does **not** watch it.

| Layer | Owns |
|-------|------|
| **GitHub Actions** | Pre-UAT E2E, promote tag, deploy, prod-ready (async after most plus-driven merges) |
| **`/babysit-uat`** | Rows 2, 4, 8b, 12 — merge + in-session pre-UAT gate + remedial loop |
| **Human** | [uat-promote-manual.md](../../../docs/e2e/uat-promote-manual.md); ops localhost replay via `scripts/agent-uat-babysit.sh` |

**UAT prod-ready is not a phase gate** for execute-plan. E2E/deploy failure does **not** halt the orchestrator.

**Infra-only blockers** (e.g. `UAT_AUTO_MIGRATE` off with pending migrations) → §9 Escalation (true halt; human required). Do not weaken gates.

### 9. Escalation (always halt)

See autonomous-pr-policy §Escalation. Includes security/crypto, breaking API, prod migrations, CI gate changes, product/legal, drift, CI budget exhausted, issue tracking failed, **UAT prod-ready blocked by infra config** (e.g. pending live migrations with `UAT_AUTO_MIGRATE` off).

---

## Related skills

| Skill | When |
|-------|------|
| `/pre-push-verify` | Before every push; before merge per autonomous-pr-policy §Merge gates |
| `/spawn-sprint-agents` | Parallel agents inside a phase (when snapshot allows) |
| `/babysit-uat` | Rows 2, 4, 8b, 12 — babysit+ plus in-session pre-UAT watch |
| `/execute-plan` | Multi-phase orchestrator — v1 only; v2 uses `tick` (policy §Driver routing) |
| `/canonical-docs` | Mode A before PR open; Mode B consolidate on demand |

**Session lifetime:** see the [session lifetime table](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#session-lifetime-2905) for when this session ends and which checkpoint allows rotating it.

---
name: babysit
description: Lightweight AgathaTrack PR loop — sync base, conflicts, review threads, CI, push until merge-ready. For Cursor cloud PR handoff use built-in /autopilot first; use this skill for in-repo scripts and policy.
disable-model-invocation: true
---

# Babysit PR (lightweight)

Your job is to get this PR to a **merge-ready** state (do not merge unless the user explicitly asks).

## Cursor cloud handoff

When the user wants a **background cloud agent** on the PR (monitor feedback, CI, conflicts remotely), run built-in **`/autopilot`** on that PR, then continue with AgathaTrack checks below in this repo when you remain in session. **`/autopilot` does not waive resolve-all review conversations** — still run `wait`, reply+resolve every thread, and `gate` before merge-ready (autonomous-pr-policy §Babysit skill family).

For **in-session** babysitting (scripts, Router, pre-push), follow the steps below.

**Model:** **`composer-2.5` only** — switch before starting if needed. See `docs/agent-efficiency/pr-review-cost-efficiency.md`.

**Pre-PR review:** If the PR is not open yet, complete mandatory pre-PR critical self-review first (`.cursor/rules/pr-hygiene.mdc` → `docs/agent-efficiency/pr-review-cost-efficiency.md`, including **changed-contract evidence** and the PR verification bullet for behaviour-changing diffs). Run the **Engineering Router** (`.cursor/agent-kernel/ROUTER.md`, profile per skill). Run **`/canonical-docs sync`** when the diff changes behaviour (`.cursor/skills/canonical-docs/SKILL.md`). If the diff touches Flutter presentation UI, apply **`.cursor/agent-kernel/protocols/accessibility.md` §Quick pass** before opening the PR. If the PR is **already open**, read the verification bullet on entry; refresh it before any behaviour-changing push.

Check PR status, comments, and latest CI and resolve any issues until the PR is ready to merge.

1. **Sync (check-first):** Detect when the branch is behind the base **without rebasing on every poll**:
   ```bash
   ./scripts/babysit_sync_base.sh --pr <url> --check
   ```
   Exit `1` (behind) alone is not a `--push` trigger — see autonomous-pr-policy §Proactive base sync (`--check` only; narrow §0–§5 exceptions). Do not `--push` on `cursor/*-integration-*`. For babysit+ merge and `merge-lease`, see §Merge coordination.
2. **Merge conflicts:** Intelligently resolve, preserving intent of both sides. If intents conflict, stop and ask.
3. **Ready for review:** If the PR is still a draft, mark it ready (`gh pr ready <url>`).
4. **Wait for reviews:** `node scripts/babysit_pr_reviews.js wait --pr <url>` — returns once no Copilot review or request is in progress (Copilot posts 2–7 min after open; no other reviewer stands in when it does not start); triage **every** unresolved thread in the JSON output (Copilot, Cursor, humans). A script error is never “no threads”. Exit `3` (a review still pending at the timeout) → autonomous-pr-policy §Automatic reviews step 6.
5. **Comments:** Use `node scripts/pipeline_pr_context.js pr --pr <n>` to locate unresolved threads and failed job links without loading the issue discussion. Apply triage buckets (autonomous-pr-policy §Review triage) to every thread. Validate findings — fix valid issues; explain false positives. Then reply on and **resolve** each thread — rulesets block merge while any is unresolved. Do not re-run full adversarial review in agent turns (slim babysit).
6. **CI:** Fix failures caused by this PR's scope. Never weaken CI gates to pass. If failure seems unrelated, `--check` first; `--push` when behind only if the red CI is attributable to being behind (policy §0–§5 exceptions) — except an integration head.
7. **Verify locally:** `./scripts/pre-push-changed.sh` for scoped fix; `./scripts/pre-push.sh` is optional, for a release or tooling PR before push. Both are advisory; the merge gate is CI (autonomous-pr-policy §Merge gates).
8. **Push** scoped fixes, then repeat step 4 (new threads) and re-watch CI. Use `--since <previous-head-sha>` on the compact PR command to inspect the file delta. Run `./scripts/babysit_sync_base.sh --pr <url> --check` before each push; `--push` only per policy §0–§5 exceptions (not merely behind); never on an integration branch.
9. **Merge-ready** only when CI is green **and** `node scripts/babysit_pr_reviews.js gate --pr <url>` exits `0` after the last push. Exit `2` → back to step 5; `3` → step 4's Copilot-unavailable rule; `4` or `5` → the Second review section below; `6` (Copilot quiescence) → triage any threads, then run `gate` again after the window.

## Second review

The secondary reviewer (currently Codex) runs after the primary review. Policy: `docs/agent-efficiency/autonomous-pr-policy.md` §Automatic reviews and `docs/agent-efficiency/features/secondary-code-review.md` (R-011). `/babysit-plus` §7 and `/babysit-uat` use this same section.

1. **Primary review first.** Triage Copilot, make fixes, update docs, sync the base if needed, and get CI green on the head. Codex is never requested earlier: each later commit spends one of the three rounds per PR.
2. **Run `gate`.** `node scripts/babysit_pr_reviews.js gate --pr <url>` requests the second review when it is due, then waits while it is in progress (up to 15 min; if this run requested it, the request must start within 3 min). It can take longer than a foreground command allows: run it in the background and wait for it to finish. Never `sleep` to wait for it.
3. **Exit `2`:** triage every thread, make all fixes in one push, then reply on and resolve each thread. Wait for CI green on the new head and run `gate` again (step 2). Each new commit spends one round.
4. **Exit `4`:** not covered yet. The review has not finished, the request has not started, or the wait timed out. Check CI and the secondary-review state comment on the PR, then run `gate` again. Never merge, and never call the PR merge-ready.
5. **Exit `5`:** blocked (round budget spent, provider blocked, invalid waiver). Escalate to the owner. Never merge.

**After merge to `main`:** CI runs Pre-UAT E2E and promotion automatically — babysit+ does not spawn agents or poll deploy (babysit-plus §8).

**Heavier workflows:** `/babysit-plus` (default driver for programme/pipeline `main` PRs) · `/babysit-uat` (rows 2, 4, 8b, 12 only — in-session pre-UAT) — see `docs/agent-efficiency/autonomous-pr-policy.md` §Driver routing.

Escalate to human when: security/crypto changes, breaking API contracts, migration risk, or product/legal decisions.

Full policy: `docs/agent-efficiency/pr-review-cost-efficiency.md` · `docs/agent-efficiency/autonomous-pr-policy.md`

**Session lifetime:** see the [session lifetime table](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#session-lifetime-2905) for when this session ends and which checkpoint allows rotating it.

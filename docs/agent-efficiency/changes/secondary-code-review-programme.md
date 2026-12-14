---
title: Secondary code review (Babysit+ programme)
status: in-delivery
last_updated: 2026-12-14
tags: [babysit, reviews, codex, claude]
---

# Secondary code review programme

Independent secondary review for Babysit+ family merge paths: **Codex preferred, Claude fallback**, shipped **disabled by default** (`mode: off` until owner activation).

**Phases:** one PR each (atomic-pr-policy). **Enforcement:** tooling-level (`babysit_pr_reviews.js gate`, `universal_babysit.sh`) — not a GitHub required check; UI native auto-merge bypasses the gate (documented boundary).

## Integrated corrections (review + owner notes)

| Topic | Decision |
|-------|----------|
| Claude trigger | `workflow_dispatch` on `main` only — never `@claude review` or comment handlers |
| Claude credential | `CLAUDE_CODE_OAUTH_TOKEN` only in `automation`; never `ANTHROPIC_API_KEY`. Subscription allowance — do not assume omitting API key guarantees zero extra charges (confirm owner account settings) |
| Claude findings | Structured output via pinned action mechanisms — no filesystem write grant for JSON |
| Codex request | Owner PAT first (owner `@codex review` confirmed on PR #2994); bot triggers unverified |
| Auto-review | PRs #2992–#2996 showed no Codex activity; #2994 manual only — observe next fresh agent PR |
| Usage limit text | `provider-reported-limit`: "You have reached your Codex usage limits for code reviews." ([openai/codex#26867](https://github.com/openai/codex/issues/26867)) — not proof of exhaustion |
| Zero-findings Codex | Safe completion without immutable receipt when provider omits one — bind to full current SHA via status comment cross-check |
| Gate exits | `3` unchanged (Copilot unavailable pass); `4` secondary pending/uncovered; `5` secondary blocked |
| Waiver | **Not** owner-PAT comments (same credential as actuator). Use protected `workflow_dispatch` + GitHub Environment approvers, or repo admin–only variable set in UI |
| Concurrency | Reconcile replaced pending runs, stale labels, interrupted actuator (idempotent dedupe key) |
| Patch-id coverage | **Deferred** — exact SHA only in initial rollout |
| Execute-plan v2 | Secondary `not-required: execute-plan-v2` — v2 gate never calls `babysit_pr_reviews.js gate` |
| Phase 0 quota | Do not exhaust provider quota; missing live evidence blocks activation only |

## Phase 0 evidence (fixtures)

Captured from live PR #2994 (`gh api`):

| Artifact | Location |
|----------|----------|
| Codex PR review + receipt | `scripts/fixtures/secondary_review/pr-2994/codex_reviews.json` |
| Codex status comment | `scripts/fixtures/secondary_review/pr-2994/codex_issue_comments.json` |
| Stale-head pair | Review `commit_id` `4f22333ccc794529e5b564a484686c86f86c0f70` vs head `2331e95d859f21131c3e92b51f16ac75952427ba` |
| Meta | `scripts/fixtures/secondary_review/pr-2994/meta.json` |

**Trust:** `chatgpt-codex-connector[bot]` with `user.type === Bot`. Authoritative reviewed SHA = review `commit_id` + `submitted_at`. Mutable status comment = running/completed cross-check only; disagreement ⇒ blocked.

**Owner live validation (not run by cloud agent):** identity matrix for `@codex review`, bot auto-review on fresh agent PR, Claude action `--max-turns`, label→relay from bot PAT, zero-findings receipt shape. Checklist issue opened at Phase 5.

## Delivery phases

| Phase | Outcome |
|-------|---------|
| 0 | Fixtures + evidence doc (no behaviour change) |
| 1 | Config, evaluator, gate exits 4/5, docs/skills, `mode: off` |
| 2 | Codex adapter, actuator, label relay |
| 3 | Claude workflow + post-step validators |
| 4 | Availability, cooldown, budget, waiver workflow |
| 5 | Activation runbook + validation issue |

Refs tracking issue when assigned.
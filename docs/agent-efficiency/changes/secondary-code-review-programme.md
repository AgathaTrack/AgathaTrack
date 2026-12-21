---
title: Secondary code review (Babysit+ programme)
owner: Agent efficiency
audience: agent
status: in-delivery
status_since: 2026-12-14
folds_into: docs/agent-efficiency/features/secondary-code-review.md
plan: secondary-code-review-phase0
last_updated: 2026-12-21
tags: [babysit, reviews, codex, claude]
related_prs: [2999, 3000]
---

# Secondary code review programme

Independent secondary review for Babysit+ family merge paths: **Codex preferred, Claude fallback**. Pre-activation rollout kept `COMMITTED_MODE=off` (#3121); activation to `main-only` is #3142.

**Phases:** one PR each (atomic-pr-policy). **Enforcement:** tooling-level (`babysit_pr_reviews.js gate`, `universal_babysit.sh`) — not a GitHub required check; UI native auto-merge bypasses the gate (documented boundary).

## Rebase / exact-commit coverage (Phase 4B)

Final rebases invalidate exact SHA coverage. Babysit requests secondary review through the merge gate, and authorized agents can request it through the relay label. The actuator waits for green CI on the current head before spending a review round. Opening or pushing a PR does not dispatch the relay. The proposed rollout retains `maxReviewRounds` (two requests per PR) and requires the owner to confirm that policy before activation. Reaching the cap prevents new automated requests. Valid review coverage and protected waivers still satisfy the gate.

## Integrated corrections (review + owner notes)

| Topic | Decision |
|-------|----------|
| Claude trigger | `workflow_dispatch` on `main` only — never `@claude review` or comment handlers |
| Claude credential | `CLAUDE_CODE_OAUTH_TOKEN` only in `automation`; never `ANTHROPIC_API_KEY`. Subscription allowance — do not assume omitting API key guarantees zero extra charges (confirm owner account settings) |
| Claude findings | Structured output via pinned action mechanisms — no filesystem write grant for JSON |
| Codex request | Owner PAT first (owner `@codex review` confirmed on PR #2994); bot triggers unverified |
| Auto-review | PRs #2992–#2996 showed no Codex activity; #2994 manual only — observe next fresh agent PR |
| Account connect errors | Classify connector “create a Codex account and connect to github” as `provider-authentication-or-account-association-unavailable` (fixtures #2999/#3000) |
| Usage limit text | `provider-reported-limit`: "You have reached your Codex usage limits for code reviews." ([openai/codex#26867 comment by d3ming](https://github.com/openai/codex/issues/26867#issuecomment-4710903783)) — not proof of exhaustion |
| Zero-findings Codex | Status-only clean coverage **disabled** until live zero-findings contract verified; receipt + strict completion metadata when enabled |
| Gate exits | `3` primary unavailable pass only when **all** applicable requirements satisfied (including secondary); `4` secondary pending/uncovered; `5` secondary blocked |
| Waiver | **Not** owner-PAT comments. Protected `workflow_dispatch` + Environment approvers (Phase 4); no production bypass until then |
| Concurrency | Reconcile replaced pending runs, stale labels, interrupted actuator (idempotent dedupe key) |
| Patch-id coverage | **Deferred** — exact SHA only in initial rollout |
| Execute-plan v2 | Secondary `not-required` only when v2 snapshot metadata matches programme branches (not branch-name alone) |
| Light-plan release | Requires secondary under `main-only` and `all` when mode active |
| Phase 0 quota | Do not exhaust provider quota; missing live evidence blocks activation only |

## Phase 0 evidence (fixtures)

Captured from live PR #2994 (`gh api`):

| Artifact | Location |
|----------|----------|
| Codex PR review + receipt | `scripts/fixtures/secondary_review/pr-2994/codex_reviews.json` |
| Codex status comment | `scripts/fixtures/secondary_review/pr-2994/codex_issue_comments.json` |
| Stale-head pair | Review `commit_id` `4f22333ccc794529e5b564a484686c86f86c0f70` vs head `2331e95d859f21131c3e92b51f16ac75952427ba` |
| Meta | `scripts/fixtures/secondary_review/pr-2994/meta.json` |
| Usage-limit wording (public) | `scripts/fixtures/secondary_review/pr-2994/codex_usage_limit_example.json` |
| Bot PR account-connect (#2999) | `scripts/fixtures/secondary_review/pr-2999/codex_account_connect_issue_comment.json` |
| Bot PR account-connect (#3000) | `scripts/fixtures/secondary_review/pr-3000/codex_account_connect_issue_comment.json` |

**Trust:** `chatgpt-codex-connector[bot]` with `user.type === Bot`. Authoritative reviewed SHA = review `commit_id` + `submitted_at`. Mutable status comment = running/completed cross-check only; disagreement or incomplete flags ⇒ not covered.

### Verified (AgathaTrack captures)

- Connector posted automatically on bot-authored PR #2999 and #3000 within seconds of open; no successful Codex review on those PRs.
- Owner manual `@codex review` on PR #2994 produced receipt + status with explicit finding booleans.

### Hypotheses (require controlled live tests)

- Whether bot authorship alone causes account-connect responses.
- Whether owner PAT (non-actuator) reliably triggers reviews on agent PRs.
- Whether other authorized automation identities can trigger reviews.
- Exact zero-findings completion contract when no receipt is emitted.

## Phase 0 validation runbook (owner / Phase 5)

Quota-safe steps; missing results block **activation**, not fixture-based development with `mode: off`.

| Step | Action | Pass criterion |
|------|--------|----------------|
| V1 | Owner PAT: comment `@codex review` on a fresh agent PR | Codex review reaches `completed` with full 40-char `commit_id` matching head |
| V2 | Bot identity: open PR via Cursor app; observe auto-review | Record whether connector runs; do not exhaust quota on repeated retries |
| V3 | Codex GitHub app installation + account association | Connector does not return account-connect error |
| V4 | Zero-findings review on a trivial doc-only PR | Explicit completion metadata; record receipt presence or verified status-only shape |
| V5 | Usage-limit / auth errors | Capture `gh api` payloads; classify per fixture taxonomy |
| V6 | Claude dispatch (`workflow_dispatch`, subscription token only) | Trusted workflow identity; `claude-sonnet-5-5` medium, max 12 turns |
| V7 | Label → relay from authorized bot PAT | Secondary-review label relay only from allowlisted senders |
| V8 | Claude interim-only readiness (optional) | Owner approves activation path when Codex live remains blocked |

Record authenticated payloads under `scripts/fixtures/secondary_review/` with classification; append decision-log rows in the canonical feature doc when shapes are confirmed.

## Phase 5 rollout and rollback

Before merging activation, attach the V1–V7 results and owner approval to the activation PR. Capture the PR head, request identity, provider result and workflow run URL where applicable. AAT evidence for the disabled release and the Claude attestation fix supports the code change. Live validation must also confirm the automated Codex request, its clean-review contract, and the attested Claude fallback.

Merge the rollout safeguards with committed mode `off`. Once the validation evidence and approval are recorded, a separate activation PR sets the committed mode to `main-only` and updates the config guard. After activation, leaving `SECONDARY_REVIEW_MODE` unset uses the committed default. The trusted helper resolves the committed mode before forwarding authorized review labels.

For rollback, set the Actions repository variable `SECONDARY_REVIEW_MODE=off`. The relay, provider workflows and newly started Claude pipeline jobs (including auto-babysit) use it. Restart any running Claude babysit job still using the previous value. Independently launched Babysit runners need the same environment override. Reverting the activation commit restores the committed default for every runner after it updates its checkout.

## Delivery phases

| Phase | Outcome | PR |
|-------|---------|-----|
| 0 | Fixtures + programme doc (no behaviour change) | #2999 |
| 1 | Config, evaluator, gate exits 4/5, docs/skills, `mode: off` | #3000 |
| 2 | Codex actuator: automated requests, dedupe per head, reconciliation, label relay | light-plan P1 |
| 3 | Claude fallback: `workflow_dispatch` on `main`, subscription token only, validators | light-plan P2 |
| 4A | Provider controls: availability, cooldown, budgets, protected waiver workflow | light-plan P3 |
| 4B | Babysit, engine, execute-plan v2 integration; exit 7/4/5/6 continuations | light-plan P4 |
| Release | Integration → `main`, `COMMITTED_MODE` stays `off` | release PR |
| 5 | Formal AAT, live provider validation and controlled `main-only` activation | #3058 (attestation); activation PR Refs #3142 |

Refs the light-plan tracking issue for secondary review phases 2–4B.

## Phase 5 canary log

`SECONDARY_REVIEW_MODE` may only narrow the committed mode, never widen it (`resolveEffectiveMode`). While `main` is committed `off`, a repo variable of `main-only` throws, so a live canary on `main` is not possible before activation. Provider workflows are pinned to `main` and checked out from `main`, so validation needs the activation configuration (committed `main-only`) as the default branch of a private test repo, as in #3142. Canary evidence is attached to #3142 and linked from #3143.

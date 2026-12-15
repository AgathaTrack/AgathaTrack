---
title: GitHub issue workflow (pipeline v2)
domain: cross-domain
feature_id: github-issue-workflow
status: active
last_updated: 2026-12-15
related_prs: [2665, 2717, 2942, 3004]
tags: [agent, pipeline, github]
---

# GitHub issue workflow (pipeline v2)

Product behaviour and wire decisions for the v2 issue pipeline live in the agent-efficiency split:

| Doc | Holds |
|-----|--------|
| [github-issue-workflow-behaviour.md](../../../agent-efficiency/github-issue-workflow-behaviour.md) | Stages, labels (v2), engine-visible acceptance |
| [github-issue-workflow-wire.md](../../../agent-efficiency/github-issue-workflow-wire.md) | Decision log, field wiring |

**Canonical home (consolidated):** `docs/agent-efficiency/github-issue-workflow-behaviour.md`, `github-issue-workflow-wire.md`, and the index `github-issue-workflow.md`. Proposals and historical records: `docs/agent-efficiency/changes/` (point `folds_into` at the behaviour or wire doc). This file remains the domain anchor for requirement **GITHUB-ISSUE-WORKFLOW-R-001** and validation gate R-B2.

## Requirements

| ID | Rule | Status |
|----|------|--------|
| GITHUB-ISSUE-WORKFLOW-R-001 | Pipeline v2 stage machine, acceptance, and promotion behaviour is specified in the agent-efficiency behaviour and wire docs linked above | Live |
| GITHUB-ISSUE-WORKFLOW-R-002 | `start-work` runs a claim preflight over existing issue records before any write. It refuses with exit `2` when a foreign live `v2:launch` or another session's fresh `v2:ship` lease exists. The caller's own launch may proceed; stale or completed launches do not hold the claim; `busy` alone does not block. A matching `--lease-id` identifies the caller's own ship lease but leaves the foreign-launch check in effect. `--force --reason "<text>"` bypasses the check and posts the reason on the issue before proceeding. CLI usage and claim order: [Labels (v2)](../../../agent-efficiency/github-issue-workflow-behaviour.md#labels-v2) | Live |
| GITHUB-ISSUE-WORKFLOW-R-003 | Immediately before opening a delivery or light-plan PR, the duplicate open-PR guard (`scripts/check_duplicate_open_pr.js`) compares open PRs. On the same base it blocks with exit `2` when an existing PR's head branch has an `issue-<n>` or `issue_<n>` task ID, its title starts with `#<n>`, or normalized-title Jaccard similarity is at least `0.6`. Issue-reference overlap alone (for example `Refs #<n>`) warns with exit `0`. Across different bases, a matching task ID or issue reference warns with exit `0`. PRs whose head matches the proposed head or the supplied integration branch are skipped. `--force --reason "<text>"` bypasses blocking matches and prints the reason to stderr. Usage: [Labels (v2)](../../../agent-efficiency/github-issue-workflow-behaviour.md#labels-v2) | Live |
| GITHUB-ISSUE-WORKFLOW-R-004 | Delivery close-out uses `finish-work --pr` (validated delivery), `finish-work --no-work` (validated closure), or `release-work` (session release). The CLI refuses before any mutation and never writes `Stage`. Hand-driven merged-but-unfinished issues raise `progress.merged-unfinished` without launching agents | Live |
| GITHUB-ISSUE-WORKFLOW-R-005 | Cooperative delivery eligibility (`pipeline_delivery_guard.js`) enforces Stage and coarse actor rules at supported mutation points for v2-owned issues. Repo-read `ISSUE_PIPELINE_V2` mode and soak scope are authoritative: local env cannot downgrade live `on` to `off`/`dry-run`, upgrade mode, or diverge scope; a failed repo variable read is `unknown`, not legacy fallback. Ship/delivery orchestrators must not implement or open delivery PRs; workers require engine launch evidence; premature merges cannot receive `v2:delivered` without a pre-merge delivery launch. Does not replace authenticated per-run authority (PR B) | Live |
| GITHUB-ISSUE-WORKFLOW-R-006 | **Planned.** Delivery Definition of Done rows are ticked by the engine at close-out, never by the owner. The close-out run attests each unticked delivery row with evidence (row text, merge SHA, and a reference such as PR, CI run or file path). The engine verifies each attest against the merge SHA and ticks the row with `— evidence: …`. A row without a valid attest stays unticked. An incomplete close-out sets `Blocked=stalled` only after the existing quiet window: `limits.closeoutHours` since last activity when `busy` is clear, or `limits.stalledInactivityHours` while `busy` is set (behaviour doc, In progress and Delivery stage rows). The stall names the row and reason. Owner-approval rows are not delivery rows: they become a decision hold before Ready. A DoD section with no checkbox is incomplete, not complete. Attest needs the close-out grant to allow it, which the run-authority design (PR B-2) must amend | Planned |
| GITHUB-ISSUE-WORKFLOW-R-007 | The merged-PR handler (`issue-agent-handlers-merge.js`) and the UAT result handler (`issue-agent-handlers-uat.js`) bind each merged PR to one primary delivery issue through `issue-agent-handlers-binding.js`. The primary is the single issue number written `(#n)` in the subject of the squash commit on `main` (the merge-time title; the PR's own number is excluded), and the PR must still reference that issue. The merge commit is fixed at merge, so a later title or body edit cannot move the primary; it can only make the binding fail closed. Every other reference is contextual: no Stage, reopen, busy or 'Merged to main' write. A PR that references issues but whose merge-time title binds none of them, an unreadable merge commit, or a subject that names an issue the PR does not reference writes nothing (fail closed; the UAT enqueue still runs). This holds for one reference as well as several: the owner chose fail closed on 2026-12-15, so the mutable body never sets a lifecycle target. The UAT result binds to the PR's own `merge_commit_sha`, never the workflow head SHA, and writes only when the UAT tag commit (`commits/<deploy ref>`) contains that merge commit (`deployContainsMergeCommit`). Historical titles such as `(02B, #2978)` establish no binding. Tests: `issue-agent-handlers-binding.test.js`. | Live |

## Decision log

Assignee display semantics (current holder, assign-after-success): **PIPE-V2-D-2696-001** in [github-issue-workflow-wire.md](../../../agent-efficiency/github-issue-workflow-wire.md).

| ID | Decision | Rationale | Status | Date | PR |
|----|----------|-----------|--------|------|-----|
| GITHUB-ISSUE-WORKFLOW-D-001 | Canonical product spec for this capability remains in `docs/agent-efficiency/github-issue-workflow-behaviour.md` and `github-issue-workflow-wire.md` until `/canonical-docs consolidate` | Split wire vs behaviour predates domain feature docs | Live | 2026-11-26 | 2665 |
| GITHUB-ISSUE-WORKFLOW-D-002 | Consolidate pointer: behaviour + wire + operations index are canonical; CD runbooks under `docs/pipelines/`; change docs use `folds_into` on behaviour or wire | Umbrella #2717 S14 R3 | Live | 2026-11-29 | 2717 |
| GITHUB-ISSUE-WORKFLOW-D-003 | `release-work`, validated `finish-work --pr`, and `finish-work --no-work` are separate CLI contracts; analyse skills use `release-work`; delivery uses `--pr`; hand-driven merge without DoD raises `progress.merged-unfinished` (no agent launch) | Prevent #2975-style silent handoff | Live | 2026-12-14 | — |
| GITHUB-ISSUE-WORKFLOW-D-004 | The owner does not tick delivery DoD rows. The engine ticks them at close-out on the close-out run's evidence attest (R-006). Owner approvals move out of DoD into a decision hold before Ready | Removes the owner from the tick path; #3022 showed owner-dependent rows stalling delivery. Owner-dependent DoD rows stalled delivery (see the PR #3086 description) | Live | 2026-12-15 | — |
| GITHUB-ISSUE-WORKFLOW-D-005 | One primary delivery binding per PR, taken from the merge-time title on `main`. Contextual references never drive Stage, acceptance or release writes. Ambiguous linkage fails closed. The UAT handler binds to the PR's merge commit and checks deploy provenance. The legacy merge and UAT handlers are contained first; engine linkage (`list_linked_prs`) follows as a separate change. | Owner agreed in the continuity review, 2026-12-15 | Live | 2026-12-15 | — |
| GITHUB-ISSUE-WORKFLOW-D-006 | Authoritative pipeline v2 configuration for delivery guards (D-V2-1, #3096): repo Actions variables define live mode and soak scope when readable; local overrides cannot change ownership or scope. | Prevents #2997-style legacy bypass when Cloud Agent env sets `dry-run` against live `on` | Live | 2026-12-15 | — |

## Acceptance criteria

Given the behaviour doc is the operational spec, when a change proposal under `docs/agent-efficiency/changes/` lists this file as `folds_into`, then validation gate R-B2 accepts the target (GITHUB-ISSUE-WORKFLOW-R-001).

See [Labels (v2)](../../../agent-efficiency/github-issue-workflow-behaviour.md#labels-v2) for CLI usage and claim order.

| Given / When / Then | Requirement | Coverage |
|-----------|-------------|----------|
| Given a foreign live `v2:launch`, when `start-work` evaluates the claim, then it is refused before any write. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim blocks foreign live launch |
| Given another session's fresh `v2:ship` lease, when `start-work` runs without a matching `--lease-id`, then it is refused. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim blocks foreign fresh ship lease |
| Given a `--lease-id` matching the latest ship lease, when `start-work` runs, then it is allowed. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim allows ship child with matching lease-id |
| Given the caller's own doorbell launch (matched by `commit=`), when `start-work` runs, then it is allowed. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim allows caller doorbell launch matched by commit |
| Given the caller's own engine delivery launch (matched by `agent=`, no `commit=`), when `start-work` runs, then it is allowed. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim allows caller engine delivery launch without commit |
| Given a stale launch, when `start-work` runs, then it is allowed. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim allows stale launch |
| Given `busy` after a done handoff, when `start-work` runs, then it is allowed. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/lib/github_issue_workflow_claim.test.js#evaluateStartWorkClaim allows busy after delivery launch with done handoff |
| Given a foreign holder, when `start-work` runs, then it exits `2` with no writes. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/github_issue_workflow.test.js#start-work refuses foreign holder without writes |
| Given a foreign holder and `--force --reason`, when `start-work` runs, then the reason is posted before the work comment. | GITHUB-ISSUE-WORKFLOW-R-002 | test: scripts/github_issue_workflow.test.js#start-work --force posts override reason then work comment |
| Given an open PR on the same base with the task ID in its title, when the guard runs, then it blocks. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#blocks same task id on same base (leading #n in title) |
| Given an open PR on the same base with the task ID in its head branch, when the guard runs, then it blocks. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#blocks same task id on same base (issue in branch name) |
| Given a similar normalized title on the same base, when the guard runs, then it blocks. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#blocks similar title on same base |
| Given only `Refs` overlap on the same base, when the guard runs, then it warns and exits `0`. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#warns same-base Refs overlap without task id in branch or title |
| Given a matching task ID on a different base, when the guard runs, then it warns and exits `0`. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#warns same task id on different base (light-plan release allowed) |
| Given a light-plan phase PR on an integration branch, when the release PR into `main` is checked, then it is not blocked. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#phase PR on integration does not block release PR on main for same issue |
| Given an open PR whose head is the integration branch, when the guard runs, then it is skipped. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#exempts caller integration branch head from comparison |
| Given a blocking match and `--force`, when the guard runs, then it exits `0`. | GITHUB-ISSUE-WORKFLOW-R-003 | test: scripts/lib/check_duplicate_open_pr_lib.test.js#--force skips block on shared task id |
| Given delivery DoD complete and a merged linked PR into `main`, when `finish-work --pr` runs, then it posts `v2:delivered` and clears `busy` without writing `Stage`. | GITHUB-ISSUE-WORKFLOW-R-004 | test: scripts/github_issue_workflow.test.js#finish-work --issue 5 --pr 9 posts v2:delivered and removes busy |
| Given hand-driven merge into `main` with incomplete DoD and quiet elapsed, when the engine ticks, then it sets `Blocked=stalled` at most once per merge PR and does not wake a delivery agent. | GITHUB-ISSUE-WORKFLOW-R-004 | test: scripts/issue_pipeline_v2_merged_unfinished.test.js |
| Given authoritative repo mode is `on` and local env sets `ISSUE_PIPELINE_V2=dry-run`, when delivery eligibility runs, then ownership stays live v2 and mutations do not take the legacy path. | GITHUB-ISSUE-WORKFLOW-R-005 | test: scripts/lib/pipeline_authoritative_v2_config.test.js#incident 2997 regression: live-on plus local dry-run does not allow ship implement via legacy path |
| Given a successful repo read of `ISSUE_PIPELINE_V2`, when local env disagrees on mode or scope, then the repo values govern guard ownership. | GITHUB-ISSUE-WORKFLOW-R-005 | test: scripts/lib/pipeline_authoritative_v2_config.test.js#readAuthoritativePipelineConfig: repo scope wins over local env when fetchVariable is used |
| Given a failed repo read of pipeline v2 configuration, when the guard evaluates, then ownership is unknown, not legacy fallback. | GITHUB-ISSUE-WORKFLOW-R-005 | test: scripts/lib/pipeline_authoritative_v2_config.test.js#unreadable authoritative config is unknown, not legacy |
| Given close-out ends with delivery DoD rows unticked and no valid attest, when the quiet window has not elapsed, then the issue is not stalled. | GITHUB-ISSUE-WORKFLOW-R-006 | none — #3086 |
| Given a close-out run attests a delivery row against the merge SHA, when the engine verifies the attest, then it ticks the row with an evidence line. | GITHUB-ISSUE-WORKFLOW-R-006 | none — #3086 |
| Given a delivery row that is an owner approval, when the DoR lint runs at Ready, then the row is rejected and becomes a decision hold. | GITHUB-ISSUE-WORKFLOW-R-006 | none — #3086 |

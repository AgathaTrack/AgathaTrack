---
title: Issue review with organization fields
owner: Documentation Team
audience: both
status: proposed
status_since: 2026-12-21
folds_into: docs/domains/cross-domain/features/github-issue-workflow.md
last_updated: 2026-12-21
tags: [automation, github-issues, issue-pipeline]
---

# Issue review with organization fields

The issue body holds the current specification. Organization issue fields record workflow state. Comments tell people when their attention is needed or when a meaningful delivery outcome is available.

On [#3109](https://github.com/AgathaTrack/AgathaTrack/issues/3109#issuecomment-7897340425), one successful review round created seven comments. Six recorded the request, launch, round, and approval. The seventh contained review findings. The [live wire contract](../github-issue-workflow-wire.md) consumes those records today. The pilot replaces them for newly enrolled spec reviews.

**Body version** means the wire-contract **body hash**: the first 16 hex characters of SHA-256 over the normalized issue body. Normalization trims trailing spaces on each line, normalizes newlines to `\n`, and trims trailing whitespace at the end of the body—the same rule the engine uses for `v2:review-request hash=…` and verdict freshness ([wire contract](../github-issue-workflow-wire.md); `bodySha` in `scripts/issue_pipeline_v2_hash.js`). Assignments, `Review State`, and Ready gates refer to this hash, not edit timestamps or comment order.

## Pilot scope

Run the new path for an allowlist of AgathaTrack issues entering `To do`. It covers drafting, adversarial spec review, and the transition to `Ready`. Keep the current round budgets, runner selection, Definition of Ready, and requirements for independent review of the current issue body. When `/ship-issue` continues into delivery, the existing delivery guards still apply. Delivery and acceptance comment reduction follow after the review pilot.

| Surface | Responsibility |
| --- | --- |
| Issue body | Current scope, decisions, delivery method, and Definition of Done. Fold accepted changes into the relevant section and use issue edit history to inspect older wording. |
| `Stage`, `Blocked`, `Attempts` | Existing routing, holds, and retry counter. |
| `Review State` | One new organization text field containing the latest verified review state and enough compact history for review budgets, attribution, and retries. The engine is the sole workflow writer. |
| `Acceptance`, `Acceptance fail reason` | Existing post-merge acceptance fields. |
| Runner payload and Actions logs | Direct task handoff and operational diagnostics. |
| Issue comments | One actionable notification per distinct human hold. At delivery closeout, one summary if there is an outcome people need to see. |

GitHub lets organization owners provision [text issue fields](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/managing-issue-fields). Before enrolling an issue, confirm visibility, test a round trip with the engine credential, and measure the largest record against the actual API limit. Use a versioned schema. Record the current body version, round, attempt, agent and run, status, deadline, and verified outcome. Retain the bounded history required by the existing round rules. Keep prompts, findings, and credentials out of the field.

## How a review runs

1. **Draft.** The engine records the assignment in `Review State` and sends the issue number, expected body version, and assignment to the runner. The spec agent updates the issue body. The engine verifies the result, checks the Definition of Ready, and moves the issue to `In analysis`.
2. **Review.** The reviewer checks that body version. For a fixable blocker, they update the affected section and report the resulting version. The edit is attributed to that run and a separate run reviews the new version. Nits only go into the issue body when they affect implementation. A reviewer who finds no blocker returns an approval for the version reviewed.
3. **Converge or hold.** The engine verifies the result against the active assignment and current body. It records the outcome and moves the issue to `Ready` only when the existing convergence rules are satisfied. If a human must decide, set `Blocked=decision` and post one comment with the choice and its consequence. Fold the answer into the body and resume review once the hold clears. Human replies are conversation. Automation reads the body and fields to resume.
4. **Recover.** A runner failure, deferral, or timeout updates the field and the Actions log. The next tick resumes from the record. Retry and escalation follow the existing limits. Routine requests, launches, round transitions, approvals, and `Ready` produce no issue comments.

## Implementation and rollout

1. Extend [the field adapter](../../../scripts/issue_pipeline_v2_fields.js) and add a versioned review-state codec. Every issue-field writer touching an enrolled issue must preserve the review field and other current field values because GitHub replaces the value set on write. Serialize updates per issue, re-read before mutating, and validate both the active assignment and body version before applying a result. Show that a manually edited field cannot approve an issue. Continue to verify review results against trusted launch and runner evidence.
2. Connect [the engine](../../../scripts/issue_pipeline_v2.js), [the verdict command](../../../scripts/pipeline_verdict.js), and both runner adapters to the field path. Use a dedicated authenticated Actions intake for results, scoped to the current assignment and authorized actor. Confirm that both runner identities can submit a result with their existing credentials before rollout. Validate results on trusted workflow code, reject stale or duplicate submissions, and wake the issue by dispatch. Keep the scheduled recovery pass. Verify the Claude completion check on the new path.
3. Record launch intent before dispatch and reconcile it with runner evidence after dispatch. Exercise a crash in between those steps. An ambiguous launch blocks a second assignment until the first is reconciled or its recovery window expires. Serialize field writes with result intake and recovery. Guard the Ready-to-delivery handoff against a body edit after approval. Keep the legacy comment protocol for reviews already in flight and select exactly one path per issue. If the field is missing, invalid, or unwritable for an enrolled issue, stop and surface the failure in Actions.
4. Establish a baseline with recent review rounds and enable the pilot for a small allowlist after dry-run contract checks. Record issue comment count by type, comments fetched by review agents and engine, workflow runs, and time to `Ready`. For rollback, stop new enrollment. Drain enrolled reviews or reset them through an explicit operator action that retires the prior assignment and requires a fresh review.

## Acceptance checks

| Scenario | Expected result |
| --- | --- |
| Clean approval, blocking edit followed by approval, transient launch failure | Each reaches the expected stage with zero automation comments during drafting and review. The issue body reflects the accepted decisions. |
| Decision needed, followed by repeated wakes | One actionable comment for the hold. After the decision is captured in the issue body and the hold clears, review resumes. |
| Duplicate, late, mismatched, or manually entered approval | It never advances the current body to `Ready`. |
| Body edit after assignment or after approval, before delivery | Delivery requires a valid approval for the new version. |
| Engine restart or two simultaneous wakes | The engine recovers the active round from fields, without reading prior round comments or issuing duplicate launches. |
| Related stage or acceptance field write | The update preserves all unrelated issue fields. |
| Existing in-flight issue outside the pilot | The existing review path completes with its original state and gates. |

After the pilot, apply the same rule to internal delivery handoffs, lease updates, and retries. Move ownership and outcome into fields where they are needed for routing, pass task context directly to the worker, and reserve comments for human action and closeout. Validate `/ship-issue` end to end before retiring the legacy marker readers.

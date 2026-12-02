---
title: Pipeline PR left unattended after handoff: recurrence analysis (PR #2787)
owner: Agent efficiency
audience: owner
status: proposed
status_since: 2026-11-29
folds_into: docs/domains/cross-domain/features/github-issue-workflow.md
last_updated: 2026-11-29
tags: [agent, pipeline, babysit, github-issues]
---

# Pipeline PR left unattended after handoff: recurrence analysis (PR #2787)

**Status:** Proposal. Nothing in this document is implemented.

**Trigger:** Issue [#2768](https://github.com/AgathaTrack/AgathaTrack/issues/2768) named `/babysit-plus` as its driver. PR [#2787](https://github.com/AgathaTrack/AgathaTrack/pull/2787) stayed open and blocked with unresolved review threads, and nothing acted on it. The owner then handed the PR to another agent by hand. This is the same failure as [issue-pipeline-babysit-gap.md](../plans/issue-pipeline-babysit-gap.md) §Problem, on a later PR. That plan's phases are partly shipped, so this document asks what they still miss. When implemented, proposals fold into the workflow canonical doc; phase history stays in the plan doc until folded there separately.

## Timeline (UTC, 2026-11-29)

| Time | Event |
|------|-------|
| 18:28 | Delivery run `claude:ed2fd38…` starts on #2768 and marks it `busy`. |
| 18:31:46 | PR #2787 opened, `Refs #2768`. |
| 18:31:51 | Agent comment on #2768: "Driver: `/babysit-plus` … wait for reviews and CI, triage, squash merge when `gate` passes." This is the only record of a driver. |
| 18:32:12 | Copilot review requested. |
| 18:32:36 | `auto-babysit` posts a dry-run comment: "Live `pipeline-claude-run` dispatch: off (`AUTO_BABYSIT_LIVE`)". Iterations 4 to 10 all fail at "Sync failed". The last error is `could not apply f0c81a87… Initial commit`, followed by "working tree not clean" on every later attempt. |
| 18:34:47 | Copilot review: "Changes recommended", with two unresolved Medium threads. |
| after 18:34 | No push, comment, review or driver run on the PR when checked. PR shows `mergeable_state: blocked`. |

The PR body said the branch was synced at `b9c8c18`. At check time the base was `b64aaa4`, so the branch was already behind.

## Gap analysis against the existing plan

| # | Gap on #2787 | What the existing plan says | Status |
|---|--------------|-----------------------------|--------|
| G1 | The driver was named in a comment only, and no driver run started after it. | R1 and Phase 1c (`METHOD_PROMPTS.PR` tells the run to follow `babysit-plus`). | Shipped, but nothing enforces that a driver actually starts. The run ended after the PR opened. The end-state rule (R3, Phase 1b) is prose only. |
| G2 | The event trigger did nothing. The dry-run comment shows live dispatch off. | Phase 2 live dispatch; the status note says `AUTO_BABYSIT_LIVE=on` enables it. | Code shipped, flag not on. The status note hides this, so it reads as delivered. |
| G3 | The fallback is slow. Idle and review-debt both wait `babysitFallbackHours`, which is 4 (`.github/pipeline-agents.json:71`). The two Copilot threads would not trigger a driver until about 22:34 UTC. | Phase 3. | Shipped. The 4-hour threshold is not argued anywhere. |
| G4 | A sync failure retries at once with no backoff and no abort until the iteration cap. | Not covered. | **New.** `scripts/universal_babysit.sh:576-578` `continue`s on a sync failure. The outer loop stops at `MAX_ITERATIONS` (10, line 30), but each retry hits the same dirty-tree error because nothing aborts the rebase. |
| G5 | A conflicting rebase is left in progress. Every later attempt then fails with "working tree not clean". | Not covered. | **New.** `scripts/babysit_sync_base.sh:166-167` runs `git rebase` and exits with "resolve manually", and nothing aborts it. |
| G6 | Base drift is not detected or reported by the engine. | Not covered. The PR template asks the author to sync, and nothing checks it. | **New.** |
| G7 | A manual handoff to another agent leaves no record. The fallback cannot tell a driver is already working the PR, so it could start a second one. | R6 covers PRs nobody is watching. Nothing covers PRs a person has claimed. | **New, and a risk for Phase 3.** |
| G8 | "Changes recommended" waits for the review-debt threshold. | Review-debt (#2672), same 4-hour threshold as G3. | Covered, but slow (see G3). |

## Proposed changes

Each item is one outcome and should be its own PR, per `atomic-pr-policy.md`.

### P1. Stop a failing sync, and leave the working tree clean (fixes G4, G5)

- In `scripts/universal_babysit.sh`, if `sync_base` fails, run `git rebase --abort` when a rebase is in progress, and put the checkout back on the branch it started from.
- Count consecutive sync failures. After two, stop the loop. Post one PR comment with the error text and the exact fix (for example "rebase conflict on `<sha>`, resolve and push"). Set `Blocked` on the issue with reason `sync-conflict`.
- `Blocked` is used here because a person has to resolve the conflict, which the agent cannot do. This follows open question 4 in the parent plan: `Blocked` is for failures an agent cannot recover from. A timeout or an unfinished babysit still hands off to the Phase 3 fallback without `Blocked`. R3 in the parent plan says a handoff records a `Blocked` reason, which conflicts with open question 4. Open question 5 below asks which one applies.
- `scripts/babysit_sync_base.test.js`: conflicting rebase is aborted and the working tree is clean.
- New `scripts/universal_babysit.test.js` (or equivalent harness): two consecutive `sync_base` failures stop the loop (retry cap), independent of the sync script unit tests.
- No CI gate change. Owner review is still needed.

### P2. Report base drift before the driver starts (fixes G6)

- Before the engine launches a driver, it compares the PR head with `origin/<base>` and records `behind=N` in engine facts and on the issue comment that carries the launch marker.
- Extend `parseLaunchComment` (today: `run`, `agent`, `purpose`, `stage`, `nonce`, `commit` only) so an optional `behind=<n>` attribute is accepted without breaking existing markers. Ship parser, `github-issue-workflow-behaviour.md`, and Jest coverage in the same PR as the launch path change.
- When behind, the driver's first step is the sync in P1. Put the check in the engine launch path, not in the agent prompt.

### P3. Record a handoff, so the fallback does not double-drive (fixes G7)

- A trusted author posts one marker on the issue: `<!-- v2:babysit-claim agent=<id> until=<iso> -->`. **Trusted author** matches the `v2:ship` lease pattern: pipeline service logins, the issue author, and repo collaborators with write access — not arbitrary commenters on a public repo.
- Add `issue_pipeline_v2_babysit_claim.js` (parser + freshness) and wire `issue_pipeline_v2_decide.js` so `purpose=babysit` does not launch while an unexpired claim is present (same suppression role as a fresh `v2:ship` lease). Default expiry 2 hours; extend by posting a new marker.
- Designed as a comment marker, not a label, with Jest fixtures alongside `issue_pipeline_v2_ship_lease.test.js`.

### P4. Lower the review-debt threshold (reduces G3 and G8)

- Use a separate `limits.reviewDebtHours` of 1 for unresolved threads and pending Copilot reviews. Leave `babysitFallbackHours` at 4 for idle PRs.
- The 1-hour figure is a starting point, chosen to match the watchdog cadence. It needs owner sign-off because it changes how much engine capacity pipeline PRs use.

### P5. Make the live flag visible (addresses G2)

- The status note in `issue-pipeline-babysit-gap.md` should say whether `AUTO_BABYSIT_LIVE` is on. It currently does not.
- Add an engine check: a pipeline PR that has had only dry-run comments for more than one hour raises `progress.babysit-dryrun-only` on its issue.
- Turning the variable on is an owner decision. This proposal does not change it.

### P6. Out of scope, noted for later

Pre-PR self-review missed two of the PR's own negative cases, which Copilot then found: a stale request and a wrong launch purpose. That is a review-quality problem, not a babysit problem, so it belongs in a separate change to `pr-hygiene.mdc`.

## Acceptance criteria

1. A rebase conflict on a pipeline PR stops the driver after two attempts, leaves the working tree clean, and posts one actionable comment (P1).
2. A pipeline PR that is behind base records `behind=N` in facts and on the launch comment; `parseLaunchComment` accepts the attribute (P2).
3. A PR with an unexpired `v2:babysit-claim` from a trusted author suppresses engine `purpose=babysit` launch (P3).
4. A PR with an unresolved review thread gets a driver within 1 hour, not 4 (P4).
5. The status note in `issue-pipeline-babysit-gap.md` shows the real state of `AUTO_BABYSIT_LIVE` (P5).

## Non-goals

- No change to merge gates or `babysit_pr_reviews.js gate`.
- No change to babysit skill frontmatter. Open question 2 in the plan is still open.
- No change to the CI workflow timeout. The plan's "Driver lifetime" note still applies.

## Open questions for review

1. **P4 threshold.** Is 1 hour right for review threads, given engine capacity?
2. **P3 marker.** Is a comment marker acceptable, or should claims be a label so they show in the board?
3. **P5 flag.** Should `AUTO_BABYSIT_LIVE` be turned on once P1 and P2 land, or after a dry-run review of a week?
4. **Handoffs by people.** Should a person's handoff require the marker, or should the engine detect a human comment on the PR and treat it as a claim?
5. **R3 vs open question 4 in the parent plan.** R3 says a handoff records a `Blocked` reason. Open question 4 says a timeout hands off without `Blocked`, and `Blocked` is for unrecoverable failure only. Settle which applies before P1 ships. This document assumes open question 4.

## Immediate action for #2787 (not part of this PR)

The agent that took over the PR needs two things: the two unresolved Copilot threads (`scripts/issue_pipeline_v2_release.js` request binding, and `scripts/issue_pipeline_v2_verdict.js` purpose check), and the base drift from `b9c8c18` to the current `main`.

## GH-04a inspection (2026-12-02)

GH-04a implemented the parts of this proposal that stop wasted work. It did not implement the claim protocol.

| Item | Result |
|------|--------|
| **P1** stop failing syncs (G4, G5) | **Partly shipped.** `failure_class=` classification; permanent failures stop at once with one comment; only transient failures retry, twice. The proposed `git rebase --abort` is **not** shipped. A person resolves the conflict, and the message in `babysit_sync_base.sh` says so. Aborting would discard the state they need. |
| **P2** `behind=N` on the launch comment | Not shipped. Launch-path change, separate PR. |
| **P3** `v2:babysit-claim` marker | **Not shipped.** The inspection below found no need for it on the automatic path. |
| **P4**, **P5** | Not in GH-04a scope. |

**Do existing markers and leases already give the guarantee? For the automatic path, yes.** Auto Babysit now checks the existing owners before it launches (policy §Auto Babysit): `busy` on the linked issue, an execute-plan programme PR, a fresh `v2:ship` lease, and a trusted run marker updated within the last hour. The engine fallback (`progress.babysit-*`) already checks the fresh lease. Each of these expires, so a handoff stays possible.

**What remains, documented as follow-up.** A human handoff that sets neither `busy` nor a marker is invisible to the automatic path, so a second driver can still launch on that PR. Closing that gap needs the claim protocol and an answer to open question 4 (must a handoff post a marker?). That is a larger ownership design, so it belongs in a follow-up issue, not in GH-04a.

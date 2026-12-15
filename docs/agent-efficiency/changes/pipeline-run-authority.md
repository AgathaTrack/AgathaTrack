---
title: Pipeline run authority — per-run delivery authority (PR B design)
owner: Documentation Team
audience: both
status: proposed
status_since: 2026-12-15
folds_into: docs/agent-efficiency/github-issue-workflow-behaviour.md
last_updated: 2026-12-15
tags: [agent-efficiency, pipeline-v2, security, delivery, merge-gates]
---

# Pipeline run authority — per-run delivery authority (PR B design)

> **Proposal (2026-12-15), draft 1 for owner review.** This document changes no behaviour and no canonical
> text. It is Phase 1 of PR B in the pipeline-integrity programme. Implementation (Phase 2) waits for PR A to
> merge and for the owner to decide the questions in §8.
>
> **Incident provenance:** issue #2997 and PR #3017 (an owner-started `/ship-issue` orchestrator implemented
> and merged delivery work while the issue was In analysis). Related: doorbell launch-race fix #3042 (merged,
> `0698be7b`); PR A, #3047 (shared delivery-eligibility evaluator, open; this draft reads it at `2d144eb4`).
>
> **Given by the owner:** every run of one agent type uses the same GitHub account (`pawpet-bot` for Cursor,
> `pawpet-claude` for Claude). This is by design and stays. Per-run GitHub accounts or tokens are **not** an
> option in this design.

## 1. Problem

PR A checks whether an issue's Stage allows an operation. Its actor check is coarse: a caller counts as an
authorised worker when an engine record names the route and the caller's `PIPELINE_AGENT_ID`. Every Cursor run
shares one login, and every run of one agent type shares one agent ID. So any session of that type passes:
another run, or an owner-started orchestrator acting as `pawpet-bot`. In #2997 the orchestrator acted as the
same login as `cursor-a` delivery workers.

In #3047 the seam is `findWorkerAuthority` (`scripts/lib/pipeline_delivery_worker_evidence.js`), which
`evaluateDeliveryEligibility` (`scripts/lib/pipeline_delivery_eligibility.js`) calls for `implement`,
`maintain-pr` and `merge` (and `closeout` for unidentified callers). Callers pass `--role` (orchestrator roles
`ship-orchestrator`, `delivery-orchestrator`; worker roles `delivery-worker`, `babysit-worker`, `plan-driver`,
`recovery-worker`) and `PIPELINE_AGENT_ID`. PR B replaces what `findWorkerAuthority` accepts as evidence; it does
not change the Stage, ownership, hold or linkage checks.

PR B makes "which run is this?" answerable. The answer must not depend on the GitHub login, and every
enforcement point must be able to check it, including those that never see the run's environment.

## 2. Facts on `main` (`0698be7b`)

| Fact | Where |
|---|---|
| Every launch receives a fresh random secret as `PIPELINE_RUN_NONCE` (the `launchFn` wrapper: "Every launch gets a nonce") | `scripts/issue_pipeline_v2.js` |
| Cursor runs: nonce passed in Cursor `envVars`, plus the shared bot token | `scripts/pipeline_runners/cursor.js` (`pipelineRunEnvVars`) |
| Claude runs: nonce read from the dispatch payload and masked; shared `PAWPET_CLAUDE_TOKEN` | `scripts/pipeline_claude_prepare.js`, `.github/workflows/pipeline-claude-run.yml` |
| Doorbell launches publish `commit=sha256(nonce)` through the v=2 append-only lifecycle (pending → confirmed / failed / deferred; edited records rejected) | `scripts/issue_pipeline_v2_doorbell_launch.js`, `scripts/issue_pipeline_v2_apply_doorbell.js` |
| Delivery, babysit and closeout launch records are written **without** `commit=`: the run holds a secret, but nothing on the issue binds it | `scripts/issue_pipeline_v2_apply.js` (`launch` case → `buildLaunchRecord` without `nonce`) |
| Resumes are recorded as `v2:resume agent=… ok=1 run=… cursor_agent=…`, also without a commitment | `scripts/issue_pipeline_v2_apply_relaunch.js` |
| Claim ownership matches on agent type: `record.agent === caller.pipelineAgentId && !record.commit` | `scripts/lib/github_issue_workflow_claim.js` (`findOwnEngineLaunch`) |
| The secret is revealed once, in the run's last verdict (REV3-011). Fine for a one-shot vote, wrong for authority used many times | wire PIPE-V2-D-REV3-010/011, DONE-001 |
| Merges happen in three places: an agent session (`universal_babysit.sh --merge`), Actions (`auto-babysit.yml` runs the same script), and **GitHub native auto-merge** armed by the execute-plan driver | `scripts/universal_babysit.sh`, `.github/workflows/auto-babysit.yml`, `scripts/lib/execute_plan_driver_actions.js` (`arm-auto-merge`) |

The last row matters most. An auto-merged PR has no session at merge time, and an Actions merge never sees the
run's secret. A check that runs only inside cooperating agent tools therefore cannot cover every merge path.

## 3. Authority routes (inventory)

| Route | Launched by | Login | Has run secret | Commitment published today | Merges? |
|---|---|---|---|---|---|
| Engine delivery launch (`purpose=delivery`) | engine | `pawpet-bot` / `pawpet-claude` | yes | no | yes (in-session babysit) |
| Delivery resume (`v2:resume ok=1`) | engine | same | yes (new run) | no | yes |
| Engine fallback babysit (`progress.babysit-fallback`, `purpose=babysit`) | engine | same | yes | no | yes |
| Review-debt babysit (`progress.babysit-review-debt`) | engine | same | yes | no | yes |
| Closeout (`purpose=closeout`, no auto PR) | engine | same | yes | no | no (finish-work) |
| AAT remediation relaunch (PIPE-AAT-D-021) | engine | same | yes | to verify | yes |
| Event-driven auto-babysit | Actions (`auto-babysit.yml`) | Actions token | no | n/a | yes |
| Execute-plan workers and driver | Actions (`execute-plan-launch.js`, driver workflow) | `pawpet-bot` | to verify | to verify | driver arms native auto-merge |
| Light-plan | owner-started session | `pawpet-bot` or owner | no | no | yes (babysit+) |
| `/ship-issue`, `/delivery-issue` orchestrators | owner-started session | `pawpet-bot` | no | no | must not (PIPE-V2-D-CLOSE-003) |
| Owner session under `/runasme` | owner | owner | no | no | owner's own act |

"To verify" rows are Phase 2 discovery items. They do not change the design choice below.

## 4. Threat model

PR B must stop:

- **T1, same-login impostor:** a session without the launched run's secret acting with its authority. This
  covers the #2997 orchestrator, and two concurrent runs of one agent type.
- **T2, replay:** reusing authority from a stale, failed, superseded or completed run.
- **T3, scope leak:** authority for one issue, PR or operation used for another.
- **T4, forged records:** anyone with write access (including the shared bot login) posting or editing records
  that look like engine or run evidence.

Out of scope, recorded as residual risk:

- **R1, direct bypass:** a run or session calling the GitHub API or `git` directly, skipping the cooperative
  CLIs. The server-side check in §6.3 still stops the *merge*. It cannot stop pushes, comments or body edits.
- **R2, owner credentials:** a session using the owner's token can do anything the owner can. Policy (AGENTS.md)
  and PR C cover this.
- **R3, deletion:** anyone with write access can delete comments. Deleting authority evidence can only *remove*
  authority (fail closed, denial of service), never grant it.

## 5. Options

### Option 1 — Publish a commitment; check it locally

Delivery-type launches publish `commit=sha256(nonce)`, as doorbells do. The run's CLIs (`pipeline_delivery_guard`
and friends) hash their own nonce and compare.

- **Proves:** the local caller holds the secret. Stops T1 for cooperating tools.
- **Fails:** nothing outside the run can check it. The Actions merge, auto-merge and the engine can't. A
  same-login session that skips the CLI is not stopped anywhere.
- **Verdict:** necessary as a base, not sufficient.

### Option 2 — One-time reveal at the final merge

The run reveals its nonce once, in a merge claim, just before merging (as REV3-011 does for votes).

- **Proves:** the merge request came from the secret holder, checkable anywhere.
- **Fails:** it only works once, and every earlier operation stays unprovable. After the reveal the secret is
  public. Auto-merge and Actions merges happen later, with no run present to reveal anything.
- **Verdict:** rejected as the main mechanism.

### Option 3 — A one-time-token chain per run (recommended core)

Use a hash chain (the S/KEY / Lamport one-time password construction), built from the existing nonce:

- **At launch:** the engine computes `anchor = H^K(seed)` and publishes `anchor=` and `k=K` in the run's
  versioned launch record. Here `H(x) = sha256("agatha-run-chain|" + x)` (domain-separated from doorbell
  commits) and `seed = PIPELINE_RUN_NONCE`. The seed stays secret in the run's environment, as today.
- **To claim an operation:** the run posts a claim that reveals the next unused chain value
  `t_j = H^j(seed)`, with `j` counting down from `K−1`, together with the operation's parameters (issue, PR,
  operation, head SHA).
- **Anyone can verify, with no secret:** hash `t_j` forward until it reaches the last accepted token, or the
  anchor, within `K` steps. Each token counts once: the first claim to reveal it wins. Later tokens must lie
  strictly further down the chain.
- **Copying is useless:** a revealed token is spent, and only the seed holder can produce the next one. A
  same-login session without the seed cannot produce a token, which stops T1 and T4. Claims bind issue, PR,
  operation and head (T3). The engine-authored lifecycle ends a run's chain when it is superseded, completed or
  failed (T2).
- **Cost:** a handful of SHA-256 operations per check. It works in an agent session, in Actions and in the
  engine alike, with no secret storage and no new provider dependency.

### Option 4 — Provider attestation

Ask the provider whether the run produced the PR head:

- **Cursor:** the engine records `cursor_agent=<id>`; the Cursor API can be asked about that agent's branch or
  PR (the response fields are to be verified).
- **Claude:** tie pushes to the `pipeline-claude-run` workflow run.

- **Proves:** provenance of the code itself, without anything the run must remember to post.
- **Fails:** adds an external dependency to every merge decision (outages, rate limits, API changes). Claude
  and Actions routes need a different mechanism. Coverage is uneven.
- **Verdict:** optional cross-check later; not a merge dependency (owner decision D4).

### Option 5 — Server-side enforcement through a required status check

An Actions workflow computes a `pipeline-authority` commit status on the PR head SHA: success only when PR A's
eligibility passes **and** the head is covered by a valid Option-3 claim from a current authorised run (§6.3).
The status is a required check in the branch ruleset, so GitHub itself refuses to merge on any path (session,
Actions or native auto-merge) unless it is green on the current head.

- **Proves:** gated merges for every merge path, including R1-style direct merge calls.
- **Costs:**
  - A ruleset change, which is a CI-gate change and needs owner approval.
  - A Stage change does not re-trigger a commit status, so a green status could go stale. The engine must
    re-evaluate the status of linked PRs whenever it applies a Stage write. External Stage edits are detected
    in PR C. Until then, the merge-time recheck in the session and in Actions still applies.
- **Verdict:** recommended as the merge-time enforcement (owner decision D3).

## 6. Recommended design (Options 1 + 3 + 5)

### 6.1 Records (versioned, append-only, engine-authored; edited records rejected, as in #3042)

```
<!-- v2:launch-pending v=3 agent=<id> purpose=<delivery|resume|babysit|closeout|aat-remediation> issue=<n> anchor=<hex64> k=<K> -->
<!-- v2:launch v=3 run=<run-id> agent=<id> purpose=<…> issue=<n> anchor=<hex64> cursor_agent=<id?> -->
<!-- v2:launch-failed v=3 agent=<id> purpose=<…> anchor=<hex64> reason=<class> -->
<!-- v2:run-end v=3 anchor=<hex64> reason=<completed|superseded|released> -->
```

- `anchor` is the run's public identity. It is never derived from anything secret except the seed.
- `run-end` is written by the engine. A superseding launch for the same issue and purpose implies `superseded`
  even when `run-end` is missing.
- Doorbell `v=2` records are unchanged. `v=3` is new and applies to delivery-type purposes only. No legacy
  fallback: a `v=3` confirmation without its pending record is invalid.

Claim, posted by the run through a cooperative CLI as an issue comment, or as a PR comment for PR operations:

```
<!-- v2:run-claim v=3 agent=<id> issue=<n> op=<implement|open-pr|attest-head|merge-request|closeout> pr=<N?> head=<sha?> anchor=<hex64> token=<hex64> -->
```

- Valid only when all of these hold:
  - its author is the agent's login, and the comment is unedited;
  - `token` chains to the anchor within `K` steps, below the last accepted token;
  - the anchor belongs to a confirmed, unended `v=3` launch for that issue;
  - the comment was created after that launch's confirmation;
  - the operation is allowed for that launch's purpose.
- Tokens are single use. Duplicate or out-of-order tokens are rejected.

### 6.2 Lifecycle

- **Pending → confirmed:** a pending launch grants nothing. The run waits, polling within the bound PR A
  defines.
- **Confirmed run:** may claim within its purpose. Purpose scopes, for review:

| Purpose | implement | open-pr | attest-head | merge-request | closeout |
|---|---|---|---|---|---|
| delivery, resume, aat-remediation | yes | yes | yes | yes | no |
| babysit (fallback, review-debt) | no | no | yes, for its existing PR | yes | no |
| closeout | no | no | no | no | yes |

- **Ending authority:**
  - `run-end`, a superseding launch, a done verdict (DONE-001), or `finish-work` for the issue ends a run's
    authority.
  - A resume is a new launch with a new anchor. The previous anchor is superseded.

### 6.3 PR provenance (what every merge path checks)

A PR head SHA is **covered** when all of these hold:

- The PR is bound to the issue by an `open-pr` claim, or, for babysit routes, by the canonical delivery linkage
  plus a babysit launch naming that PR.
- The current head has an `attest-head` claim from a confirmed, unended run for that issue.
- PR A's evaluator allows `merge` at the current Stage.

Pushes by Actions workflows trusted by login (for example `auto-babysit.yml` rebases) are covered by a
workflow-authored attestation (engine login, Actions token), not a chain token. This needs owner decision D5.

Where it is checked:

1. **Cooperative CLIs** (agent session): PR A's guard plus the local seed check (Option 1). This gives fast
   feedback.
2. **The `--recheck --expect-sha` merge path** (session or Actions): verifies coverage from the public records.
   No secret is needed.
3. **The required `pipeline-authority` status** (Option 5): the backstop for native auto-merge and direct merge
   calls.

### 6.4 Routes after PR B

| Route | Authority |
|---|---|
| Engine delivery, resume, AAT remediation | own chain |
| Engine babysit (fallback, review-debt) | own chain, limited to attest and merge its existing PR |
| Closeout | own chain, `closeout` only |
| `auto-babysit.yml` | merges only covered heads; its own pushes carry workflow attestation (D5) |
| Execute-plan workers | each worker launch gets a chain if it is launched per issue (Phase 2 discovery); the driver's auto-merge is gated by the required status |
| Light-plan, owner-started orchestrators | no chain, so no delivery authority on v2-owned issues (D2) |
| Owner under `/runasme` | not pipeline authority. Owner acts stay governed by AGENTS.md; the required status still applies to merges |

### 6.5 Secret handling

- The seed stays in the run environment only (Cursor `envVars`; the Claude dispatch input, masked).
- Revealed chain tokens are designed to be public, and each one is single use.
- The seed, and unrevealed chain values, never appear in comments, logs, PR bodies, run names or test snapshots.
- The engine computes the anchor at launch and keeps nothing afterwards.

### 6.6 Compatibility and rollout

1. **Records first.** Ship the `v=3` records and verifiers in shadow mode: claims are evaluated and logged, but
   not enforced.
2. **Enforce in the CLIs and the merge recheck.** After an owner-set shadow period (D6), unversioned delivery
   records stop conferring authority.
3. **Required status.** Turn on `pipeline-authority` as a required check (D3) once shadow logs show no false
   refusals.

### 6.7 Residual risks

- R1–R3 from §4.
- A run that holds its seed but misbehaves inside its own scope is still trusted. That is the delivery agent's
  normal power.
- A stale green status after an external Stage edit: PR C.

## 7. Phase 2 test plan

- **#2997 replay:** an owner-started orchestrator (`pawpet-bot`, no seed) cannot claim `implement`, `open-pr`,
  `attest-head` or `merge-request`. With a real `cursor-a` delivery launch confirmed on the same issue, it still
  cannot. Its PR head is never covered, and the required status stays red.
- **Two concurrent same-type runs on different issues:** neither can claim on the other's issue or PR.
- **Copied token replay:** a second claim reusing a revealed token is rejected, whoever posts it.
- **Superseded run** (resume after failure): the old anchor is rejected and the new one works. A **completed**
  run (done verdict or `finish-work`) is rejected afterwards.
- **Pending launch:** waits; proceeds after confirmation; exits on failure or after the time bound.
- **Forgery:** a `run-claim` or `launch` record posted by a non-engine login, or edited later, is rejected. A
  token that does not chain to the anchor is rejected.
- **Scope:** a babysit run claiming `implement` is rejected, and so is a closeout run claiming `merge-request`.
- **Merge paths:**
  - the session recheck, Actions `auto-babysit`, and native auto-merge with the required status all refuse an
    uncovered head and accept a covered one;
  - an unattested push after an attestation makes the head uncovered again.
- **Engine Stage write:** linked PR statuses are re-evaluated.
- **Every route in §6.4:** positive and negative cases. Shadow mode logs but does not refuse.
- **Secrets:** no seed or unrevealed chain value appears in posted bodies or logs (scan the test outputs).
- **Compatibility:** #3042's and PR A's suites pass unchanged.

## 8. Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | Adopt the hash-chain run authority (Option 3) as the core mechanism | Yes |
| D2 | Owner-started sessions (light-plan, `/ship-issue`, `/delivery-issue`) get **no** delivery authority on v2-owned issues; v2 delivery goes through engine-launched runs. Alternative: a separate owner-issued grant mechanism (needs its own design) | Yes, no authority; revisit only if light-plan on v2 issues is a real need |
| D3 | Add a required `pipeline-authority` status check to the `main` ruleset (a CI-gate change) | Yes, after shadow mode |
| D4 | Provider attestation (Cursor API) as a merge dependency | No; optional cross-check later |
| D5 | Treat pushes by repo Actions workflows (engine login, Actions token) as covered by workflow attestation | Yes, limited to named workflows |
| D6 | Shadow-mode length before enforcement, and the end of legacy unversioned delivery records | One week of live traffic with zero false refusals |
| D7 | Chain length `K` per launch | 64 (renewed by relaunch when exhausted) |

## 9. Delivery plan

- **PR B-1 (this document):** proposal only. It merges after the owner has recorded D1–D7.
- **PR B-2:** `v=3` launch records, claims, the chain verifier and shadow logging. It plugs into PR A's evaluator
  actor check.
- **PR B-3:** enforcement in the CLIs and the merge recheck; legacy cut-off.
- **PR B-4:** the required `pipeline-authority` status and engine re-evaluation on Stage writes (needs D3 and
  owner approval as a gate change).

Each implementation PR folds its part of this document into `github-issue-workflow-behaviour.md` and the wire
doc (new `PIPE-V2-D-AUTH-*` rows), and the last one deletes this file.

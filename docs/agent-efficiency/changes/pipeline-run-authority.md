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

> **Proposal, draft 2 (2026-12-15), for owner review.** This document changes no behaviour and no canonical
> text. It is Phase 1 of PR B in the pipeline-integrity programme. Implementation (Phase 2) waits for PR A to
> merge and for the owner to decide the questions in §9.
>
> **Incident provenance:** issue #2997 and PR #3017 (an owner-started `/ship-issue` orchestrator implemented
> and merged delivery work while the issue was In analysis). Related: doorbell launch-race fix #3042 (merged,
> `0698be7b`); PR A, #3047 (shared delivery-eligibility evaluator, open; read at `2d144eb4`).
>
> **Given by the owner:** every run of one agent type uses the same GitHub account (`pawpet-bot` for Cursor,
> `pawpet-claude` for Claude). This is by design and stays. Per-run GitHub accounts or tokens are **not** an
> option in this design.

## 0. Changes since draft 1

Draft 1 proposed a hash chain built from the run nonce. Review on the PR showed it did not deliver the
guarantees it claimed. Draft 2 changes:

| Review finding | Draft 2 answer | Where |
|---|---|---|
| Chain tokens are not bound to issue, PR, operation or head; a same-login session can delete a claim and re-spend its token with other parameters | Per-run **Ed25519 signatures** over a canonical claim. The hash chain is dropped | §5.1, §6.1, §6.4 |
| The chain seed is the nonce, which `pipeline_verdict.js` reveals in the `done` verdict | A separate signing key that is never revealed. The nonce keeps its current vote role | §6.1, §6.9 |
| Deleting comments (`run-end`, a superseding launch) can bring revoked authority back | Current authority lives in an **engine-only Project field**, not in comments. Comments become audit evidence; deleting them can only remove authority | §5.2, §6.2 |
| A new launch only superseded a launch of the same purpose, so authority could overlap across purposes | **One exclusive grant per issue.** Any new grant revokes the previous one, whatever its purpose. Explicit supersession matrix | §6.3 |
| A babysit launch could legitimise a PR opened by an unauthorised session | A PR carries over to a new grant only if an earlier grant bound it, or the owner adopts it. Attested heads must descend from authorised heads | §6.5 |
| A required status caches a decision that can go stale before auto-merge fires | An explicit choice of merge model. Recommended: a **merge controller** that checks live and sets the required status just in time, with the remaining window stated | §5.3, §6.7 |
| A required status needs a trusted publisher | The context is pinned to GitHub Actions, as `execute-plan-scope` is today | §6.7 |
| Applicability per PR kind, removal of an issue reference, head SHA shared across PRs | Applicability classifier, sticky PR bindings, one-open-PR-per-SHA rule | §6.6 |
| `merge-request` was not required; `maintain-pr` was missing | Mapping of every PR A operation; `merge-request` required for a merge | §6.4 |
| Launch failure, expiry and terminal states | Grant states with an expiry; failed and abandoned launches never grant | §6.3 |
| Optional `pr` / `head` fields | Required fields per claim type | §6.4 |
| Shadow mode measured false refusals only | Positive and negative acceptance criteria, per route, plus an adversarial suite | §6.8 |
| Copilot: engine and workers share a login | Incorrect premise (§2). Kept as a rule: verifiers accept authority records only from `engine.logins` | §6.2 |
| Copilot: `folds_into` fails the R-B2 gate | False positive: the gate only scans `docs/domains/*/changes/` | — |

## 1. Problem

PR A checks whether an issue's Stage allows an operation. Its actor check is coarse: a caller counts as an
authorised worker when an engine record names the route and the caller's `PIPELINE_AGENT_ID`. Every run of one
agent type shares one login and one agent ID, so any session of that type passes, including another run or an
owner-started orchestrator acting as `pawpet-bot`. In #2997 the orchestrator used the same login as `cursor-a`
delivery workers.

In #3047 the seam is `findWorkerAuthority` (`scripts/lib/pipeline_delivery_worker_evidence.js`), which
`evaluateDeliveryEligibility` (`scripts/lib/pipeline_delivery_eligibility.js`) calls for `implement`,
`maintain-pr` and `merge` (and `closeout` for unidentified callers). PR B replaces what that seam accepts as
evidence. It does not change PR A's Stage, ownership, hold or linkage checks.

PR B answers one question: **is this specific run authorised to perform this operation, on this issue and this
PR revision, right now?** The answer must not depend on the GitHub login, and every enforcement point must be
able to check it, including those that never see the run's environment.

## 2. Facts on `main` (`1badbb4`)

| Fact | Where |
|---|---|
| Three distinct identities: engine `pawpet-engine`, Cursor `pawpet-bot`, Claude `pawpet-claude`. The config validator rejects an engine login that is an agent id or an agent `actsAs` login | `.github/pipeline-agents.json`; `scripts/issue_pipeline_v2_config.js` (`engine.logins` checks) |
| The engine credential (`ENGINE_PAT`, which also writes Project fields) is only in the engine workflow. Cursor runs get the bot token; Claude runs get `PAWPET_CLAUDE_TOKEN` | `.github/workflows/issue-pipeline-v2.yml`; `scripts/pipeline_runners/cursor.js`; `.github/workflows/pipeline-claude-run.yml` |
| Agent tokens cannot write Project fields | `AGENTS.md` §GitHub issues |
| Every launch gets a fresh `PIPELINE_RUN_NONCE`. Launch records filter on `engine.logins` | `scripts/issue_pipeline_v2.js`; `scripts/issue_pipeline_v2_doorbell_launch.js` |
| Delivery, babysit, closeout and resume records publish no commitment to the nonce | `scripts/issue_pipeline_v2_apply.js`, `scripts/issue_pipeline_v2_apply_relaunch.js` |
| The nonce is revealed by the run's vote **and** by its `done` verdict | `scripts/pipeline_verdict.js` (`buildVerdictComment`, `buildDoneComment`) |
| Signing was tried and retired: HMAC with a shared `PIPELINE_VOTE_KEY`, replaced by promise-then-reveal because every verifier needed the secret key | wire PIPE-V2-D-2428-008, REV3-009/010/011 |
| PR A operations: `analyse`, `request-delivery`, `implement`, `maintain-pr`, `merge`, `closeout`, `handoff`. PR linkage is read from the PR title and body | `scripts/lib/pipeline_delivery_eligibility.js` (#3047) |
| Pipeline and standalone agent PRs are both authored by `pawpet-bot` / `pawpet-claude`; #3017 was authored and merged by `pawpet-bot` | PR list |
| `main` ruleset: required statuses `Analyze JavaScript`, `ci-gate / CI passed`, `execute-plan-scope`, all pinned to GitHub Actions (integration 15368); no bypass actors; no merge queue | ruleset "Main protection" |
| `execute-plan-scope` is a commit status that only counts when set by `github-actions[bot]` | `scripts/lib/execute_plan_scope_status.js` |
| Merges happen in an agent session (`universal_babysit.sh --merge`), in Actions (`auto-babysit.yml`), and by GitHub native auto-merge armed by the execute-plan driver (`arm-auto-merge`) | `scripts/universal_babysit.sh`, `.github/workflows/auto-babysit.yml`, `scripts/lib/execute_plan_driver_actions.js` |

## 3. Authority routes (inventory)

| Route | Launched by | Login | Merges? | Status in draft 2 |
|---|---|---|---|---|
| Engine delivery (`purpose=delivery`) | engine | agent login | yes | grant |
| Delivery resume | engine | agent login | yes | grant (supersedes) |
| Engine fallback babysit, review-debt babysit | engine | agent login | yes | grant, restricted |
| Closeout | engine | agent login | no | grant, `closeout` only |
| AAT remediation relaunch (PIPE-AAT-D-021) | engine | agent login | yes | grant; Phase 2 discovery |
| Event-driven auto-babysit | Actions | Actions token | yes | named workflow (§6.5) |
| Execute-plan workers and driver | Actions | `pawpet-bot` | driver arms auto-merge | Phase 2 discovery (§10) |
| Light-plan, `/ship-issue`, `/delivery-issue` | owner-started session | `pawpet-bot` or owner | light-plan yes | no grant on v2-owned issues (D2) |
| Owner under `/runasme` | owner | owner | owner's act | owner route (§6.6) |

## 4. Threat model

PR B must stop:

- **T1, same-login impostor:** a session without the run's key acting with the run's authority. This covers
  the #2997 orchestrator and two concurrent runs of one agent type.
- **T2, replay and staleness:** using authority from a failed, superseded, expired or completed run.
- **T3, scope leak:** authority for one issue, PR, revision or operation used for another.
- **T4, forged records:** anyone with write access posting or editing records that look like engine or run
  evidence.
- **T5, rollback:** deleting records to restore authority that was revoked.
- **T6, laundering:** a legitimate later run (babysit, resume) or workflow making an unauthorised PR or head
  count as authorised.
- **T7, reclassification:** making a restricted PR look unrestricted, for example by removing its issue
  reference.

Residual risks are in §6.10.

## 5. Options

### 5.1 How a run proves who it is

| Option | Verdict |
|---|---|
| Commitment `sha256(nonce)`, checked locally | Proves possession only to the local CLI. Kept as nothing more than today's vote mechanism |
| One-time reveal at merge (as REV3-011) | Works once; the secret is public afterwards. Rejected |
| Hash chain from the nonce (draft 1) | Tokens are not bound to parameters; a deleted claim frees its token for re-use with other parameters; the `done` verdict reveals the seed; needs ordering and exhaustion rules. **Rejected** |
| HMAC with a shared key (retired in REV3-010) | Every verifier needs the secret. Rejected again for the same reason |
| **Ed25519 per-run key pair** | The engine publishes the public key; the run signs claims; anyone verifies with public data only. Signatures bind every field. Built into `node:crypto`; no new dependency. **Chosen** |

### 5.2 Where the current authority lives

| Option | Verdict |
|---|---|
| Append-only comments (draft 1) | Anyone with write access can delete a comment, so revocation can be undone (T5). Rejected as the source of truth |
| Engine-signed, hash-linked ledger comments | Detects tampering inside the ledger, but deleting the newest entries is a clean rollback unless something else holds the latest sequence. Kept as the audit trail only |
| **Engine-only Project field `Run authority`** | Agent tokens cannot write Project fields (§2); the engine already writes `Stage` there. One current value per issue, so no history needs to be reconstructed. **Chosen** (D7) |
| Ruleset-protected git ref written by the engine | Possible fallback if the Project field proves unsuitable; whether a ruleset can exempt only `pawpet-engine` is to be verified |

### 5.3 How merges are enforced

| Option | What it guarantees | Verdict |
|---|---|---|
| **M1: merge controller + just-in-time required status** | Pipeline PRs merge only through one Actions workflow that checks authority live, sets `pipeline-authority` green on the exact head, and merges at once with `sha=` | **Recommended** (D3). Remaining window: the seconds between the controller's last read and the merge call |
| M2: required status kept up to date by events + native auto-merge | A green status can outlive a revocation until the re-evaluation lands; auto-merge can fire in between | Acceptable only with the race documented as a residual risk. Not recommended |
| M3: GitHub merge queue with the check run on `merge_group` | Live check at queue time for every PR | Changes the merge flow and ruleset for all PRs on `main`; not used today. Not recommended now |

## 6. Recommended design

### 6.1 Keys

- At launch the engine generates an Ed25519 key pair (`crypto.generateKeyPairSync('ed25519')`).
- It publishes the raw public key (base64url) in the launch record. The **key id** is `sha256(public key)` in hex.
- It passes the private key to the run in a new variable, `PIPELINE_RUN_SIGNING_KEY` (PKCS#8, base64). The
  Claude prepare step masks it like the nonce. The engine keeps nothing.
- The key is never revealed: not in verdicts, comments, logs, PR bodies, run names or test snapshots. The
  nonce keeps its current vote and `done` role, unchanged.

### 6.2 Authority state

**Source of truth.** The issue's Project field `Run authority` (text), written only with the engine credential:

```
v=1 g=<generation> state=<pending|active|ended|revoked|failed> key=<keyid|-> purpose=<p> pr=<N|-> exp=<ISO-8601 UTC>
```

- `g` increases by one on every grant change for the issue and never goes back.
- A verifier treats a claim as authorised only when its `g` and `key` equal the field, `state=active`, and
  `exp` has not passed. An unreadable, missing or malformed field means **no authority** (fail closed).
- The owner can revoke by setting `state=revoked` in the Project UI. Agents cannot write the field.

**Audit trail.** The engine also posts versioned records (author must be in `engine.logins`; edited records
are rejected, as in #3042):

```
<!-- v2:grant v=3 issue=<n> g=<g> state=<…> purpose=<p> agent=<id> run=<run-id?> pub=<base64url> key=<keyid> pr=<N|-> exp=<iso> -->
```

The trail holds each generation's public key, so claims stay verifiable after the generation ends. Deleting a
trail record can only make claims unverifiable (fail closed). It cannot restore authority, because the field
does not change.

### 6.3 Grant lifecycle

**One exclusive grant per issue.** There is no concurrent or delegated authority in this version (D8). Every
engine write below is a single field update that also increments `g`.

| Event | New field state | Previous grant |
|---|---|---|
| Engine records a launch as pending | `pending`, new key and purpose | revoked (`g` moves on) |
| Launch confirmed | `active` | — |
| Launch failed, deferred, or not confirmed within the PR A bound | `failed` | — |
| `exp` passes | verifiers treat it as expired; the engine writes `ended` on its next tick | — |
| `done` verdict, `finish-work`, completed closeout, or a `release` claim | `ended` | — |
| Owner sets `revoked` | `revoked` | — |

A pending, failed, ended, revoked or expired grant authorises nothing. `exp` is set per purpose from config
(Phase 2 values; a delivery grant might last a working day, a babysit grant a few hours).

**Supersession matrix.** The next grant always revokes the current one. What carries over is the **PR
binding**:

| Previous grant | Next grant | PR binding carried over |
|---|---|---|
| any | `delivery` | none; the run opens or adopts its PR through §6.5 |
| `delivery`, `resume`, `aat-remediation` | `resume`, `aat-remediation` | yes, if the PR is authorised (§6.5) |
| `delivery`, `resume`, `aat-remediation` | `babysit` (fallback, review-debt) | yes, if authorised; otherwise no babysit launch |
| `babysit` | `babysit`, `resume` | yes, if authorised |
| any | `closeout` | yes, read-only (no attest, no merge) |

### 6.4 Claims and operations

A run posts claims through the cooperative CLIs: on the issue for issue operations, on the PR for PR
operations. The wire form:

```
<!-- v2:run-claim v=3 op=<op> issue=<n> g=<g> key=<keyid> pr=<N|-> base=<ref|-> head=<sha40|-> seq=<n> id=<uuid> at=<iso> sig=<base64url> -->
```

The signature covers these canonical bytes, one `name=value` per line in this order:

```
agatha-run-claim/v1
repo=<owner>/<name>
repo_id=<numeric id>
op=…
issue=…
g=…
key=…
purpose=…
pr=…
base=…
head=…
seq=…
id=…
at=…
```

`purpose` is signed but not repeated on the wire; the verifier takes it from the grant. `seq` increases per
run, and `id` is a UUID generated in code.

A claim is **valid** when all of these hold:

- its signature verifies against the public key of generation `g` in the audit trail;
- `g` and `key` match the current field, the grant is `active`, and `at` lies inside the grant's lifetime;
- `repo`, `issue` and, for PR operations, `pr` and `base` match the object being checked, and `head` is a
  full 40-character SHA equal to the PR's current head;
- the operation is allowed for the grant's purpose (table below).

Claims are statements of fact about fixed parameters, so posting the same claim again is harmless. A copied
claim cannot be reused for another operation or revision. Consumption order no longer matters, and the
"first token wins" rule from draft 1 is gone. Verifiers ignore a duplicate `id`.

**Mapping of PR A operations:**

| PR A operation | Claim(s) required | Required fields | Purposes |
|---|---|---|---|
| `analyse`, `request-delivery`, `handoff` | none (not run authority; PR A rules apply) | — | — |
| `implement` (start work, push to the run's branch) | `implement` | issue | delivery, resume, aat-remediation |
| opening the delivery PR (part of `implement` in PR A) | `open-pr` | pr, base, head | delivery, resume, aat-remediation |
| `maintain-pr` (push to the bound PR) | `attest-head` after each push | pr, base, head | delivery, resume, aat-remediation, babysit |
| `merge` | `attest-head` **and** `merge-request` for the same head | pr, base, head | delivery, resume, aat-remediation, babysit |
| `closeout` | `closeout` | issue (pr optional) | closeout |
| ending the run early | `release` | issue | all |

Attestation means "this head is my work". A merge request means "merge this head now". A merge needs both.

### 6.5 PR binding, adoption and head provenance

**Authorised PR.** A PR is authorised for an issue when a valid `open-pr` claim under some grant for that
issue bound it, or when the owner adopted it. Only an authorised PR can be carried into a new grant.

**Owner adoption.** The owner comments `/pipeline adopt-pr <N>` on the issue, from the `ownerAssignee` login.
The engine records a `v2:pr-adopt` trail record and may then bind the PR into a grant. No agent and no babysit
launch can adopt on its own.

**Legacy PRs.** At the shadow-to-enforce cut-over, the engine lists open PRs linked to v2-owned issues that
have no `open-pr` claim. Each one needs owner adoption, or it is closed and re-opened by a fresh run.

**Head provenance.** A babysit or resume run can attest only heads that build on authorised work:

- An `attest-head` for head H on PR P counts only when H descends from the last head attested on P (checked
  with the compare API). For the first attestation after `open-pr` or an adoption, H must descend from the
  head named in that claim or adoption.
- A history rewrite (force push) needs a fresh `open-pr` claim from a `delivery`, `resume` or
  `aat-remediation` grant.

**Workflow-made heads** (D5). A head made by a named workflow (the `auto-babysit.yml` update-branch merge, for
example) is covered without a run claim only when all of these hold:

- H has two parents: an attested head of P and a commit on the base branch;
- the trusted workflow recomputes that merge with git and gets the same tree SHA.

Rebases are not covered this way and need a new attestation from the run.

### 6.6 Applicability

A classifier workflow (Actions, on every `pull_request` event to `main`) sets `pipeline-authority` on each new
head:

| PR kind | How it is recognised | Status |
|---|---|---|
| Pipeline delivery | bound (below) to a v2-owned issue | `pending: awaiting merge controller` (§6.7) |
| Ambiguous linkage | PR A reports `ambiguous`, or the PR references a v2-owned issue among others | `pending`; treated as pipeline (fail closed) |
| Standalone agent PR | author `pawpet-bot` / `pawpet-claude`, never bound | `success: standalone-agent`; existing policy applies |
| Owner PR | author is the owner, never bound | `success: owner` |
| Dependabot | author `dependabot[bot]`, branch `dependabot/*` | `success: dependabot` |
| Integration and release PRs | head is an execute-plan integration or light-plan release branch | Phase 2 discovery; `pending` until a programme route exists |

**Sticky binding.** A PR counts as bound when any of these holds: it currently links a v2-owned issue; an
engine trail record ever bound it; or a run claim ever named it. Editing the issue reference out of the body
does not unbind it. Only the owner can unbind, through a trail record the engine writes on the owner's
command.

**Shared head SHA.** A commit status belongs to the SHA, not to the PR. The controller refuses to merge when
`GET /repos/{owner}/{repo}/commits/{sha}/pulls` lists more than one open PR, and the status description names
the PR it was set for.

### 6.7 Merge enforcement (M1)

- `pipeline-authority` becomes a required status on `main`, pinned to GitHub Actions like `execute-plan-scope`.
  Statuses from any other creator are ignored when observed.
- A pipeline PR's head stays `pending` until the merge controller sets it.
- **Merge controller** (`pipeline-merge.yml`, Phase 2 name). It is triggered by a `merge-request` claim
  (`issue_comment`) or by the engine. It:
  1. reads the `Run authority` field and the PR's current head;
  2. verifies the `attest-head` and `merge-request` claims for that exact head (§6.4) and head provenance
     (§6.5);
  3. runs PR A's evaluator for `merge`, and checks that exactly one open PR has this SHA;
  4. sets `pipeline-authority: success` on the head and immediately merges with `sha=<head>`;
  5. in an `always()` step, sets the status back to `failure` if the merge did not happen.
- `universal_babysit.sh --merge`, `auto-babysit.yml` and the execute-plan driver's `arm-auto-merge` hand
  pipeline PRs to the controller instead of merging them. If native auto-merge is armed anyway, it cannot fire
  before step 4.
- When the engine revokes or ends a grant, it sets `failure` on the bound PR's head.
- **Stated limit:** a revocation that lands between step 1 and step 4 is not honoured. This window lasts
  seconds, inside one job. It is recorded as R4, and nothing here claims more than that.

### 6.8 Rollout and acceptance

1. **Shadow.** Keys, field, trail records, claims and verifiers ship. Every decision is computed and logged,
   and nothing is refused. The classifier posts `pipeline-authority` as an informational status (not
   required).
2. **Enforce in the CLIs and the controller.** Pipeline PRs merge through the controller; unversioned delivery
   records stop conferring authority; legacy PRs are adopted or re-opened.
3. **Required status** (D3). Add `pipeline-authority` to the `main` ruleset.

Moving from 1 to 2, and from 2 to 3, needs all of these (D6):

- at least one week of live traffic, **and** at least N runs of each route in §3 that exists in that period
  (the owner sets N);
- zero false refusals (a valid run refused) and zero false grants (an invalid claim accepted), per route;
- the adversarial suite in §7 passing against the live verifiers in dry-run mode, including the #2997 replay;
- every "Phase 2 discovery" item in §10 resolved.

### 6.9 Secret handling

- `PIPELINE_RUN_SIGNING_KEY` travels only in the run's environment: Cursor `envVars`, or the Claude dispatch
  input, masked. Whether Cursor exposes `envVars` to anyone beyond the run is a Phase 2 discovery item.
- `ENGINE_PAT` never reaches a worker. A test asserts the launch payloads of both runners contain no engine
  credential.
- Test fixtures use generated keys. A scan of posted bodies and logs in tests rejects any PKCS#8 material.

### 6.10 Residual risks

- **R1, direct bypass:** a session can push, comment or edit bodies with the raw API. The required status still
  stops the merge.
- **R2, owner credentials:** a session acting as the owner (for example under `/runasme`, or a tool that uses
  the owner's identity) can adopt PRs, revoke grants and merge owner PRs. Policy and PR C cover this.
- **R3, deletion:** deleting trail records or claims only removes authority (fail closed). This is now true,
  because the current state is not held in comments.
- **R4, controller window:** the seconds between the controller's live check and its merge call (§6.7).
- **R5, disguised standalone PR:** an agent PR that never references a v2-owned issue but contains its work is
  classified as standalone. Sticky binding stops reclassification afterwards, but not a PR that was disguised
  from the start (D9).
- **R6, in-scope misbehaviour:** a run that holds a valid key can do anything its purpose allows. That is the
  agent's normal power.
- **R7, field writers:** anyone with Project write access can change `Run authority`. Today that is the owner
  and the engine. Phase 2 verifies that no agent token has Project write access.

## 7. Phase 2 test plan

- **#2997 replay:** an owner-started orchestrator (`pawpet-bot`, no key) cannot produce a valid `implement`,
  `open-pr`, `attest-head` or `merge-request`, including while a real `cursor-a` delivery grant is active on the
  same issue. Its PR is never authorised, and its head stays `pending`.
- **Binding of every field:** a valid claim copied with any one field changed (issue, PR, base, head, op, `g`,
  repo) is rejected.
- **Delete and re-post:** deleting a valid claim and re-posting it with changed parameters is rejected;
  re-posting it unchanged is harmless.
- **Rollback:** deleting the newest grant trail record, a `release` claim or a superseding launch record does
  not restore an older grant.
- **Supersession:** every row of §6.3, including cross-purpose (`delivery` → `babysit`, `delivery` →
  `resume`, `resume` → `aat-remediation`): the previous key is refused at once.
- **Lifecycle:** pending, failed, expired, ended and owner-revoked grants authorise nothing. A field that is
  missing, malformed or unreadable refuses.
- **Laundering:** a babysit or resume grant cannot carry over, attest or merge an unauthorised PR. An adopted
  PR works. An attested head with an unattested, non-descendant force push is refused.
- **Workflow heads:** a correct update-branch merge is covered; a merge commit whose tree differs from the
  recomputed merge is not.
- **Applicability:** each row of §6.6. Removing the issue reference from a bound PR keeps it `pending`. Two open
  PRs sharing a head SHA block the controller.
- **Merge paths:** session babysit, `auto-babysit.yml` and native auto-merge cannot merge a pipeline PR
  without the controller. The controller merges a covered head and resets the status on a failed merge.
  Engine revocation sets `failure` on the bound head.
- **Forgery:** grant records not authored by `engine.logins`, or edited, are ignored. A status set by another
  creator is ignored.
- **Secrets:** no signing key in any posted body, log or snapshot. No engine credential in any launch payload.
- **Compatibility:** #3042's and PR A's suites pass unchanged. Vote and `done` verdicts behave as today.

## 8. What stays from draft 1

The separation between Stage eligibility (PR A) and run authority (PR B); shared GitHub accounts per agent
type; reuse of the launch lifecycle; publicly verifiable evidence; purpose-restricted operations; exact-head
attestation; shadow-mode rollout; owner approval before any merge-gate change; a documentation-only PR.

## 9. Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | Per-run Ed25519 signatures as the authority mechanism, replacing the hash chain | Yes |
| D2 | Owner-started sessions get **no** delivery authority on v2-owned issues. Owner authority stays explicit: adoption (§6.5), revocation and owner PRs | Yes |
| D3 | Merge enforcement model: M1 controller + just-in-time required status, M2 event-updated status with native auto-merge, or M3 merge queue | M1, added to the `main` ruleset only after shadow mode (a CI-gate change) |
| D4 | Provider attestation (Cursor API) as a merge dependency | No; optional supporting evidence only |
| D5 | Heads made by named Actions workflows count as covered under the §6.5 merge rule | Yes, limited to named workflows and verified merges |
| D6 | Acceptance criteria to move from shadow to enforcement | As in §6.8; the owner sets N |
| D7 | Current authority in an engine-only Project field `Run authority` | Yes; a protected ref as fallback |
| D8 | One exclusive grant per issue, with no concurrent or delegated authority | Yes; revisit only if a real need appears |
| D9 | Disguised standalone agent PRs (R5): accept with sticky binding, or require an owner marker on every agent PR to `main` | Accept, and record it as a residual risk for PR C |

## 10. Phase 2 discovery (before B-3)

- Execute-plan workers and driver: whether workers are launched per issue, and how the driver hands pipeline
  PRs to the controller.
- AAT remediation relaunch: record shape and PR binding.
- Integration and release PRs: a programme route for §6.6.
- Whether Cursor `envVars` are visible to anyone beyond the run.
- That agent tokens have no Project write access, and which token the controller and classifier use to read
  the field.
- `exp` values per purpose.

## 11. Delivery plan

- **PR B-1 (this document):** proposal only. It merges after the owner has recorded D1–D9.
- **PR B-2:** keys, the `Run authority` field, grant trail records, claims, verifiers, classifier and shadow
  logging. Plugs into PR A's `findWorkerAuthority`.
- **PR B-3:** enforcement in the CLIs, the merge controller, hand-off from the babysit paths and the
  execute-plan driver, and the legacy cut-over.
- **PR B-4:** `pipeline-authority` as a required status on `main` (D3; owner approval as a gate change).

Each implementation PR folds its part of this document into `github-issue-workflow-behaviour.md` and the wire
doc (new `PIPE-V2-D-AUTH-*` rows). The last one deletes this file.

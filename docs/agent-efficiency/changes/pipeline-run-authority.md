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

> **Proposal, draft 3 with final amendment (2026-12-15). Owner decisions D1–D9 recorded 2026-12-15 (§9).** This
> document changes no behaviour and no canonical text. It is Phase 1 of PR B in the pipeline-integrity programme.
> Implementation (Phase 2) starts only after PR A has merged and this design is reconciled with it.
>
> **Incident provenance:** issue #2997 and PR #3017 (an owner-started `/ship-issue` orchestrator implemented
> and merged delivery work while the issue was In analysis). Related: doorbell launch-race fix #3042 (merged,
> `0698be7b`); PR A, #3047 (shared delivery-eligibility evaluator, open; read at `db825fe`; the final design is reconciled with PR A as merged before Phase 2).
>
> **Given by the owner:** every run of one agent type uses the same GitHub account (`pawpet-bot` for Cursor,
> `pawpet-claude` for Claude). This is by design and stays. Per-run GitHub accounts or tokens are **not** an
> option in this design.

## 0. Changes since earlier drafts

**Draft 3** keeps draft 2's architecture and fixes consistency between authority, provenance, lifecycle and
merge enforcement, after the review of draft 2:

| Review finding on draft 2 | Draft 3 answer | Where |
|---|---|---|
| Sticky PR binding still lived in deletable comments | Engine-only `Pipeline binding` Project field per PR, separate from the grant | §6.2, §6.6 |
| The controller did not inherit the existing merge contract | Its merge step is the existing `universal_babysit.sh --merge` path; authority is an extra gate | §6.7 |
| Valid claims had to match the current grant, yet provenance relied on earlier grants | Three predicates: `verifyHistoricalClaim`, `verifyCurrentGrant`, `evaluateOperationEligibility` | §6.2, §6.4, §6.5 |
| An `always()` cleanup is not guaranteed | Reconciler for orphaned green statuses; native auto-merge disarmed on bound PRs; trusted merge principal as the alternative; R4 restated | §6.7, §6.10 |
| Completion relied on an unauthenticated `done` verdict | The grant ends only on a signed `done` or `release` claim | §6.3, §6.4 |
| `g` changed on every write | `g` is stable for a grant; `rev` counts writes | §6.2, §6.3 |
| Descendant commits do not prove authorship | Attestation is defined as acceptance of the tree | §6.4 |
| `open-pr` needed a PR number before the PR existed | `implement` allows opening; `bind-pr` binds the result | §6.4 |
| Workflow-made heads had no merge request | A merge request carries over through a verified workflow merge only | §6.5 |
| Key transport was only a discovery item | Verifying both transports gates live keys | §6.9, §6.8 |
| D9 accepted R5 indefinitely | Temporary exception, which PR C must resolve; PR B is not a universal boundary while it stands | §6.10, §9 |

**Final amendment to draft 3**, after the review of `48ed718`:

| Review finding on draft 3 | Answer | Where |
|---|---|---|
| Circular dependency: the merge path waits for every rollup item to be green (`isPrCiGreen`), including a `pending` `pipeline-authority` | The controller's CI evaluation excludes exactly its own context before authorisation; ordinary callers keep the full rollup; shadow mode posts no status | §6.7, §6.8 |
| The signed `at` is the signer's clock | Historical validity uses GitHub's comment creation time and engine acceptance records; the last accepted head lives in the binding field | §6.4, §6.2 |
| Only the controller checked shared SHAs | Every publisher of a `success` checks every PR associated with the SHA, including on reopen and retarget | §6.6 |
| The controller is privileged | Trusted code from `main`, credentials kept from PR code, narrow permissions, fail-closed reads, confirmed lease release | §6.7 |

**Draft 2** replaced draft 1. Draft 1 proposed a hash chain built from the run nonce. Review on the PR showed it did not deliver the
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
| The engine credential (`ENGINE_PAT`, which also writes Project fields) is used by engine-owned Actions workflows, including the `auto-babysit.yml` merge, and never by a worker. Cursor runs get the bot token; Claude runs get `PAWPET_CLAUDE_TOKEN` | `.github/workflows/issue-pipeline-v2.yml`, `auto-babysit.yml`; `scripts/pipeline_runners/cursor.js`; `.github/workflows/pipeline-claude-run.yml` |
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

Draft 3 keeps three questions apart, each with its own predicate. No predicate stands in for another.

| Predicate | Question | Reads |
|---|---|---|
| `verifyHistoricalClaim(claim)` | Was this claim signed by the key of grant `g`, inside that grant's lifetime, for an operation its purpose allowed? | audit trail (public keys, purposes, lifetimes), the claim |
| `verifyCurrentGrant(claim)` | Is the signer authorised **now**? | `Run authority` field |
| `evaluateOperationEligibility(op, …)` | May this operation proceed now? (PR A's evaluator, plus binding and provenance) | Stage, holds, linkage, §6.5, §6.6 |

An operation needs `verifyCurrentGrant` **and** `evaluateOperationEligibility`. Provenance (§6.5) needs only
`verifyHistoricalClaim`. An old claim can therefore prove where a PR came from without giving its former holder
any current authority.

**Current grant.** The issue's Project field `Run authority` (text), written only with the engine credential:

```
v=1 g=<generation> rev=<revision> state=<pending|active|ended|revoked|failed> key=<keyid|-> purpose=<p> pr=<N|-> exp=<ISO-8601 UTC>
```

- `g` identifies a grant. It increases by one when a **new grant** starts, never on other writes, and never goes
  back. A grant keeps its `g` from `pending` to its terminal state.
- `rev` increases on every write to the field, so a reader can tell that the field changed under it.
- `verifyCurrentGrant` holds when the claim's `g` and `key` equal the field, `state=active`, and `exp` has not
  passed. An unreadable, missing or malformed field means **no authority** (fail closed).
- The owner can revoke by setting `state=revoked` in the Project UI. Agents cannot write the field.

**PR bindings.** A separate engine-only record, kept apart from the grant so that it survives supersession,
completion, body edits and comment deletion. Each bound PR is added to the Project as an item, with the field
`Pipeline binding` (text):

```
v=1 issue=<n> since=<ISO-8601 UTC> by=<bind-pr g=<g> | adopt | link> state=<bound|unbound-by-owner> head=<last accepted sha|-> head_g=<g|->
```

- `head` is the last head the engine **accepted** for this PR (an attestation it verified while the attesting
  grant was active, or a verified workflow merge). Deleting comments cannot move it back.

- Only the engine writes it, and only the owner's command can set `unbound-by-owner`.
- The engine writes it the first time it sees the PR linked to a v2-owned issue (current linkage, a
  cross-reference on the issue's timeline, or a `bind-pr` claim). From then on it does not depend on any
  comment, body text or grant.

**Audit trail.** The engine also posts versioned records (author must be in `engine.logins`; edited records
are rejected, as in #3042):

```
<!-- v2:grant v=3 issue=<n> g=<g> rev=<rev> state=<…> purpose=<p> agent=<id> run=<run-id?> pub=<base64url> key=<keyid> pr=<N|-> exp=<iso> -->
```

The trail holds each generation's public key and lifetime, which `verifyHistoricalClaim` needs. Deleting a
trail record can only make claims unverifiable (fail closed). It cannot restore authority or remove a binding,
because neither Project field depends on comments.

### 6.3 Grant lifecycle

**One exclusive grant per issue.** There is no concurrent or delegated authority in this version (D8).

| Event | Field after the write | `g` |
|---|---|---|
| Engine records a launch as pending | `pending`, new key and purpose; the previous grant is revoked by the same write | +1 |
| Launch confirmed | `active` | same |
| Launch failed, deferred, or not confirmed within the PR A bound | `failed` | same |
| `exp` passes | verifiers treat it as expired; the engine writes `ended` on its next tick | same |
| A signed `done` or `release` claim from the current grant (§6.4), `finish-work`, or a completed closeout | `ended` | same |
| Owner sets `revoked` | `revoked` | same |

A pending, failed, ended, revoked or expired grant authorises nothing. `exp` is set per purpose from config
(Phase 2 values).

**Completion is authenticated.** Today `hasAuthoredDoneVerdictAfterLaunch` (`scripts/lib/github_issue_workflow_claim.js`)
accepts a `done` verdict from the agent's login with the agent id, posted after the launch. Any session on that
login could post it. For the grant lifecycle, the engine ends a grant only on a `done` or `release` claim that
passes `verifyHistoricalClaim` and `verifyCurrentGrant` for that grant. The existing `done` verdict keeps its
role in the engine's vote protocol. A forged one can no longer end a grant, and the engine does not move the
issue on until the signed claim exists.

**Supersession matrix.** The next grant always revokes the current one. What carries over is the PR binding
the grant works on:

| Previous grant | Next grant | Bound PR carried into the grant (`pr=`) |
|---|---|---|
| any | `delivery` | none; the run opens and binds its PR (§6.4) or the owner adopts one |
| `delivery`, `resume`, `aat-remediation` | `resume`, `aat-remediation` | yes, if the PR is authorised (§6.5) |
| `delivery`, `resume`, `aat-remediation` | `babysit` (fallback, review-debt) | yes, if authorised; otherwise no babysit launch |
| `babysit` | `babysit`, `resume` | yes, if authorised |
| any | `closeout` | yes, for closeout and `attest-dod`. The bound PR cannot be edited or merged by this grant. |

### 6.4 Claims and operations

A run posts claims through the cooperative CLIs: on the issue for issue operations, on the PR for PR
operations. The wire form:

```
<!-- v2:run-claim v=3 op=<op> issue=<n> g=<g> key=<keyid> pr=<N|-> base=<ref|-> head=<sha40|-> value=<v|-> seq=<n> id=<uuid> at=<iso> sig=<base64url> -->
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
value=…
seq=…
id=…
at=…
```

`purpose` is signed but not repeated on the wire; the verifier takes it from the grant. `seq` increases per
run, and `id` is a UUID generated in code.

`verifyHistoricalClaim` holds when:

- the signature verifies against the public key of generation `g` in the audit trail;
- the claim was **observed while the grant was active**: the comment's GitHub `created_at` (server time, not
  the signed `at`) lies between the grant's confirmation and its terminal write or `exp`, and the comment is
  unedited. For heads and bindings, the engine also records acceptance (below);
- `repo`, `issue` and, for PR operations, `pr` and `base` match the object being checked, and `head` is a full
  40-character SHA;
- the operation was allowed for that grant's purpose (table below).

For a current operation, `head` must also equal the PR's current head, and `verifyCurrentGrant` must hold.

**Engine acceptance.** The signed `at` is the signer's own clock, so it is informational only. When the engine
or controller verifies a `bind-pr` or `attest-head` claim while its grant is active, it records that acceptance
durably: in the PR's `Pipeline binding` field (`by=bind-pr g=…`, `head=`, `head_g=`) and in a
`v2:claim-accepted` trail record that names the claim `id`. Provenance (§6.5) reads accepted heads from the
field. A superseded run that kept its key cannot create new history: anything it posts now has a `created_at`
after its grant ended, and nothing is accepted for it.

Claims are statements of fact about fixed parameters, so posting the same claim again is harmless. A copied
claim cannot be reused for another operation or revision. Verifiers ignore a duplicate `id`.

**Mapping of PR A operations:**

| PR A operation | Claim(s) required | Required fields | Purposes |
|---|---|---|---|
| `analyse`, `request-delivery`, `handoff` | none (not run authority; PR A rules apply) | — | — |
| `implement` (start work, push to the run's branch, open a PR) | `implement` | issue | delivery, resume, aat-remediation |
| binding the PR the run just opened (part of `implement` in PR A) | `bind-pr`, posted after the PR exists | pr, base, head | delivery, resume, aat-remediation |
| `maintain-pr` (push to the bound PR) | `attest-head` after each push | pr, base, head | delivery, resume, aat-remediation, babysit |
| `merge` | `attest-head` **and** `merge-request` for the same head (or a carried-over request, §6.5) | pr, base, head | delivery, resume, aat-remediation, babysit |
| `closeout` | `closeout` | issue (pr optional) | closeout |
| Submit delivery DoD evidence | `attest-dod` | issue, linked delivery PR, exact squash merge SHA, ordered delivery checklist hash, ordered row outcomes and evidence references | delivery, resume, babysit, closeout |
| finishing the run | `done` with `value=complete` or `value=handoff` | issue | all |
| ending the run early | `release` | issue | all |

`implement` is permission to open a PR. `bind-pr` binds the PR that results, once its number and head exist.

**What an attestation means.** `attest-head` says that the run accepts the tree at that head as its delivery
for the issue. It does not prove who wrote each commit underneath. A merge request says "merge this head now".
A merge needs both.

`attest-dod` is a close-out operation. Its claim uses the linked PR in `pr`, `main` in `base`, and the
squash SHA in `head`. The signed `value` is base64url JSON containing the ordered checklist hash, row texts,
outcomes, evidence, and references. The claim also binds the repository, issue and grant generation. The engine checks the
current grant when it accepts the claim, verifies the merged delivery binding, recomputes the checklist hash and verifies
each evidence reference. A changed checklist, new merge or superseded grant cannot authorize a checklist edit. The
attestation carries no permission to implement or merge. Preserve the accepted claim across the matching signed
`done` and process it once per grant. Existing worker verdict receipts carry the evidence until B-2 provides signed
claims and the durable grant record.

### 6.5 Authorised PRs, adoption and head provenance

**Authorised PR.** A PR is authorised for an issue when its `Pipeline binding` (§6.2) names the issue with
`by=bind-pr` (backed by a `bind-pr` claim that passes `verifyHistoricalClaim`) or `by=adopt`. A binding with
`by=link` marks the PR as bound for classification (§6.6) but does **not** authorise it. Only an authorised PR
can be carried into a new grant.

**Owner adoption.** The owner comments `/pipeline adopt-pr <N>` on the issue, from the `ownerAssignee` login.
The engine writes `by=adopt` into the PR's binding and a `v2:pr-adopt` trail record. No agent and no babysit
launch can adopt on its own.

**Legacy PRs.** At the shadow-to-enforce cut-over, the engine lists open PRs linked to v2-owned issues that are
not authorised. Each one needs owner adoption, or it is closed and re-opened by a fresh run.

**Head provenance.** A babysit or resume run can attest only heads that build on accepted work:

- An `attest-head` for head H on PR P counts only when H descends (compare API) from the last head the engine
  accepted for P (`head=` in its binding). For the first attestation after `bind-pr` or an
  adoption, H must descend from the head named in that claim or adoption.
- A history rewrite (force push) needs a fresh `bind-pr` claim from a `delivery`, `resume` or
  `aat-remediation` grant.

**Workflow-made heads** (D5). A head H made by a named workflow (the `auto-babysit.yml` update-branch merge, for
example) counts as attested when all of these hold:

- H has two parents: a head P0 attested on the PR, and a commit on the base branch;
- the trusted workflow recomputes that merge with git and gets the same tree SHA.

If P0 also had a valid merge request from the current grant, that request **carries over** to H, because H is
P0's accepted tree merged with base and nothing else. Every other new head needs a new `merge-request`.
Rebases are not covered this way and need a new attestation and request from the run.

### 6.6 Applicability

A classifier workflow (Actions, on every `pull_request` event to `main`) sets `pipeline-authority` on each new
head. It reads the PR's `Pipeline binding` and does not trust the PR body alone.

| PR kind | How it is recognised | Status |
|---|---|---|
| Pipeline delivery | `Pipeline binding` with `state=bound`, or current linkage to a v2-owned issue | `pending: awaiting merge controller` (§6.7) |
| Ambiguous linkage | PR A reports `ambiguous`, or the PR references a v2-owned issue among others | `pending`; treated as pipeline (fail closed) |
| Agent PR not yet classified | author `pawpet-bot` / `pawpet-claude` and the engine has not yet recorded a binding decision for it | `pending: awaiting classification` |
| Standalone agent PR | author `pawpet-bot` / `pawpet-claude`, the engine has classified it and found no binding | `success: standalone-agent`; existing policy applies |
| Owner PR | author is the owner, not bound | `success: owner` |
| Dependabot | author `dependabot[bot]`, branch `dependabot/*` | `success: dependabot` |
| Integration and release PRs | head is an execute-plan integration or light-plan release branch | Phase 2 discovery; `pending` until a programme route exists |

The engine classifies every agent PR to `main` on its first tick after the PR opens: it writes a binding when
the PR is linked now, or when any v2-owned issue's timeline shows a cross-reference from it. Editing the issue
reference out of the body does not unbind a bound PR, because the binding lives in the Project field. Whether
cross-reference timeline events survive a body edit and cannot be deleted is a Phase 2 discovery item. Until it
is confirmed, a link seen only in a body that was edited before the engine's first tick can be missed (R5).

**Shared head SHA.** A commit status belongs to the SHA, not to the PR, so a `success` posted for one PR also
satisfies the check for any other PR with the same head. Therefore **every publisher** of a `success` (the
classifier and the controller):

- lists every PR associated with the SHA (`GET /repos/{owner}/{repo}/commits/{sha}/pulls`, open and closed);
- posts `success` only when every open PR on that SHA gets the same verdict, and none of them is bound unless
  the publisher is the controller merging that bound PR as the only open PR on the SHA;
- otherwise posts `failure: shared-sha`, and names the PR it evaluated in the description.

The classifier also re-runs on `reopened` and `edited` (base change) events. The controller checks that the
base is `main` at merge time. A head SHA that was accepted on one PR is not trusted for another: acceptance is
per PR (`Pipeline binding`), never per SHA.

### 6.7 Merge enforcement (M1)

- `pipeline-authority` becomes a required status on `main`, pinned to GitHub Actions like `execute-plan-scope`.
  Statuses from any other creator are ignored when observed.
- A pipeline PR's head stays `pending` until the merge controller sets it.
- The controller and the engine **disarm native auto-merge** on bound PRs, so an orphaned green status (below)
  cannot fire a merge by itself.

**The controller adds authority to the existing merge contract. It does not replace it.** Its merge step is
the existing merge path, `universal_babysit.sh --merge` with its `babysit_merge_preflight.sh --recheck
--expect-sha` recheck, so every gate that path enforces today still applies: required CI on the head, primary
and secondary review gates, Copilot quiescence, no unresolved review threads, the merge lease and base sync,
`do-not-merge` and revocation labels, the expected head, and a check that the merge happened. Draft 3 adds no
new copy of those gates. Phase 2 lists them against `universal_babysit.sh` and the preflight code (§10).

**No circular wait.** The existing merge path waits until every item of the PR's status rollup is green
(`isPrCiGreen` in `scripts/lib/babysit_merge_preflight_lib.js`, read by `babysit_merge_preflight.mjs` and
`universal_babysit.sh`). A `pending` `pipeline-authority` would therefore stop the controller from ever reaching
the step that sets it. The controller uses a controller-only CI evaluation that leaves out exactly one context,
`pipeline-authority` from `github-actions[bot]`, while it prepares (step 2). Every other check and review gate is
unchanged. Ordinary babysit callers keep the full rollup, so on a bound PR they wait, then hand off to the
controller (post `merge-request`) instead of merging. The authority check itself stays mandatory in step 3,
and GitHub still requires the status at the merge call.

**Controller steps** (`pipeline-merge.yml`, Phase 2 name; triggered by a `merge-request` claim or by the engine):

1. Read the `Run authority` field, the PR's binding and its current head.
2. Run the existing merge path's gates on that head (everything before its merge call), with the controller-only
   CI evaluation above; stop on any refusal.
3. Check `verifyCurrentGrant` and `evaluateOperationEligibility` for `merge`: attestation and merge request (or
   a carried-over request) for that exact head, head provenance, and exactly one open PR with this SHA.
4. Set `pipeline-authority: success` on the head, with the controller's run id in the description, and merge at
   once with `sha=<head>`.
5. In an `always()` step, set the status back to `failure` if the merge did not happen, and release the merge
   lease. The step confirms both by reading them back; the reconciler retries whatever it could not confirm.

**Controller environment.** The controller is privileged and runs only trusted code:

- It runs from a named workflow on `main` (no `pull_request` trigger), so the controller, verifier and
  preflight code come from `main`, never from the PR's branch.
- It never checks out or runs PR code in a job that holds credentials. The tree recomputation in §6.5 runs
  `git` only (no hooks, no repo scripts), in a job without the engine credential.
- Permissions are the narrowest that work: `statuses: write` for `GITHUB_TOKEN` only in the merge job (the
  status must come from GitHub Actions); the merge itself uses the token today's `auto-babysit.yml`
  uses (`ENGINE_PAT`), held only by the merge job, which runs nothing but trusted code from `main`; every
  other job (classification, tree recomputation) runs without it.
- An unreadable Project field, trail or rollup means **refuse** and leave the status `pending`.

**Orphaned green statuses.** `always()` steps run when a job is cancelled, but not when the runner is lost or
the status call itself fails. So:

- A reconciler, run by the engine on every tick and by a scheduled workflow, sets `failure` on any
  `pipeline-authority: success` on an open bound PR whose controller run is no longer in progress.
- Revoking or ending a grant also sets `failure` on the bound PR's head.
- A new push changes the head, and the new head starts `pending`.

**Stated limit (R4).** Normally the window between the controller's last read and the merge is a few seconds
inside one job. If the runner is lost after step 4, an orphaned green status can last until the next reconciler
pass. During that time only a direct merge through the raw API could use it (R1), because auto-merge is
disarmed.

**Alternative, trusted merge principal (D3).** A ruleset "restrict updates" rule on `main`, with the controller's
identity as the only bypass actor, would remove the status entirely: no one else could merge. It would also
route owner, Dependabot and execute-plan merges through the controller, so it is a larger change. Whether a
ruleset can name that identity is a Phase 2 discovery item.

### 6.8 Rollout and acceptance

0. **Key transport verified** (§6.9). No live signing key is issued before this.
1. **Shadow.** Keys, fields, trail records, claims and verifiers ship. Every decision is computed and logged,
   and nothing is refused. The classifier posts **no** `pipeline-authority` status in shadow mode: a `pending`
   status would block `isPrCiGreen` on every PR (§6.7). Decisions go to the run log and the audit trail only.
2. **Enforce in the CLIs and the controller.** Pipeline PRs merge through the controller; unversioned delivery
   records stop conferring authority; legacy PRs are adopted or re-opened.
3. **Required status** (D3). Add `pipeline-authority` to the `main` ruleset.

Moving from 1 to 2, and from 2 to 3, needs all of these (D6):

- at least one week of live traffic, **and** at least 5 live runs of engine delivery and 3 of every other route
  in §3 (D6). The gate applies per route: a route below its count stays in shadow on its own while the others
  move on;
- zero false refusals (a valid run refused) and zero false grants (an invalid claim accepted), per route;
- the adversarial suite in §7 passing against the live verifiers in dry-run mode, including the #2997 replay;
- every "Phase 2 discovery" item in §10 resolved.

### 6.9 Secret handling

- `PIPELINE_RUN_SIGNING_KEY` travels only in the run's environment: Cursor `envVars`, or the Claude dispatch
  input.
- **Gate before any live key:** verify, for both runners, who can read the key in transit and at rest: Cursor's
  storage and display of `envVars`, and the Claude `workflow_dispatch` input, which is visible to anyone who
  can read the run's event payload. Log masking alone does not make a value confidential. If a transport
  fails, that runner gets keys by another route (for example, the run fetches its key once from an
  engine-held store at start) before it joins shadow mode.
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
- **R4, controller window:** normally the seconds between the controller's live check and its merge call. If
  the runner is lost after setting green, until the next reconciler pass, and then only for a raw-API merge
  (§6.7).
- **R5, disguised standalone PR:** an agent PR that never references a v2-owned issue but contains its work is
  classified as standalone, so it avoids the authority check entirely. That is the #2997 failure class in
  another form. Bindings stop reclassification afterwards, but not a PR disguised from the start. **PR B is
  therefore not a universal enforcement boundary for agent PRs.** This is a temporary exception for the
  rollout, and PR C must resolve it (D9).
- **R6, in-scope misbehaviour:** a run that holds a valid key can do anything its purpose allows. That is the
  agent's normal power.
- **R7, field writers:** anyone with Project write access can change `Run authority`. Today that is the owner
  and the engine. Phase 2 verifies that no agent token has Project write access.

## 7. Phase 2 test plan

- **#2997 replay:** an owner-started orchestrator (`pawpet-bot`, no key) cannot produce a valid `implement`,
  `bind-pr`, `attest-head` or `merge-request`, including while a real `cursor-a` delivery grant is active on the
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
  missing, malformed or unreadable refuses. `g` is unchanged from pending to active.
- **Completion:** an unsigned `done` verdict from the agent's login, or a `done` claim signed by an older
  grant, does not end the current grant. A signed `done` from the current grant does.
- **Predicates:** a claim from an ended grant passes `verifyHistoricalClaim` (provenance) and fails
  `verifyCurrentGrant` (authority).
- **Laundering:** a babysit or resume grant cannot carry over, attest or merge an unauthorised PR. An adopted
  PR works. An attested head with an unattested, non-descendant force push is refused.
- **No circular wait:** a bound PR with `pipeline-authority: pending` and every other check green reaches the
  controller's authority step and merges. In shadow mode no status is posted, and babysit of every PR kind
  behaves as today. Ordinary babysit callers still see the full rollup.
- **Historical clock:** a claim signed by a superseded key with a back-dated `at` is rejected (its `created_at`
  is after the grant ended). Deleting the `v2:claim-accepted` record does not move the PR's accepted head back.
- **Shared SHA:** a standalone PR and a bound PR on the same head: the classifier posts `failure: shared-sha`.
  Reopening a PR, retargeting its base, and reusing a head SHA once accepted on another PR all re-evaluate,
  and none of them inherits acceptance.
- **Controller environment:** the controller never runs code from the PR branch; an unreadable Project field
  refuses; the lease is released and the status reset after a failed merge.
- **Workflow heads:** a correct update-branch merge is covered and keeps the parent's merge request; a merge
  commit whose tree differs from the recomputed merge is not.
- **Applicability:** each row of §6.6. Removing the issue reference from a bound PR keeps it `pending`, and so does deleting every
  comment that mentions it. An agent PR stays `pending` until the engine has classified it. Two open
  PRs sharing a head SHA block the controller.
- **Merge paths:** session babysit, `auto-babysit.yml` and native auto-merge cannot merge a pipeline PR
  without the controller. The controller merges a covered head and resets the status on a failed merge.
  Engine revocation sets `failure` on the bound head. A green status left by a killed controller run is reset
  by the reconciler. Each existing merge gate (review, Copilot quiescence, threads, lease, CI, `do-not-merge`)
  still refuses through the controller.
- **Forgery:** grant records not authored by `engine.logins`, or edited, are ignored. A status set by another
  creator is ignored.
- **Secrets:** no signing key in any posted body, log or snapshot. No engine credential in any launch payload.
- **Compatibility:** #3042's and PR A's suites pass unchanged. Vote and `done` verdicts behave as today.

## 8. What stays from draft 1

The separation between Stage eligibility (PR A) and run authority (PR B); shared GitHub accounts per agent
type; reuse of the launch lifecycle; publicly verifiable evidence; purpose-restricted operations; exact-head
attestation; shadow-mode rollout; owner approval before any merge-gate change; a documentation-only PR.

## 9. Owner decisions (recorded)

Recorded by the owner on 2026-12-15 in a PR comment on #3048 (comment `7719437907`, on head `000616b`).
Implementation (B-2 onward) starts only after PR A (#3047) has merged and this design is reconciled with it.

| # | Decision | Owner record |
|---|---|---|
| D1 | Per-run Ed25519 signatures as the authority mechanism, replacing the hash chain | Approved |
| D2 | Owner-started sessions get **no** delivery authority on v2-owned issues. Owner authority stays explicit: adoption (§6.5), revocation and owner PRs | Approved |
| D3 | Merge enforcement: M1 controller + just-in-time required status (reconciler, auto-merge disarmed); M1b trusted merge principal via a ruleset restriction | Approved: M1 for the rollout; prefer M1b if Phase 2 confirms it is feasible. The ruleset change needs a **separate owner go-ahead** after shadow mode |
| D4 | Provider attestation (Cursor API) | Approved: optional supporting evidence, never a merge dependency |
| D5 | Heads made by named Actions workflows | Approved: attested only under the §6.5 verified-merge rule |
| D6 | Shadow-to-enforcement acceptance criteria | Approved: §6.8 including the final-amendment regression cases (§7). N set in comment `7719654497`: at least 5 live runs for engine delivery and 3 for every other route in §3 within the shadow window. A route below its count stays in shadow on its own; the other routes may move to enforcement |
| D7 | Engine-only Project fields: `Run authority` per issue and `Pipeline binding` per PR | Approved |
| D8 | One exclusive grant per issue, no concurrent or delegated authority | Approved |
| D9 | Disguised standalone agent PRs (R5) | PR C must distinguish disguised pipeline work from legitimate standalone PRs (owner authorisation or standalone task grants). Authorized standalone PRs follow the default [babysit-plus route](../autonomous-pr-policy.md#driver-routing) |

## 10. Phase 2 discovery (before B-3)

- Reconcile this design with PR A as merged (read here at `db825fe`; `findWorkerAuthority` is still the seam).
- Every gate in `universal_babysit.sh` and `babysit_merge_preflight` that the controller must keep.
- Whether cross-reference timeline events survive a PR body edit and cannot be deleted (§6.6).
- Whether a ruleset can restrict merges on `main` to the controller's identity (D3, M1b).

- Execute-plan workers and driver: whether workers are launched per issue, and how the driver hands pipeline
  PRs to the controller.
- AAT remediation relaunch: record shape and PR binding.
- Integration and release PRs: a programme route for §6.6.
- Key transport for both runners (§6.9). This one gates B-2's live keys, not only B-3.
- That agent tokens have no Project write access, and which token the controller and classifier use to read
  the field.
- `exp` values per purpose.

## 11. Delivery plan

- **PR B-1 (this document):** proposal only. D1–D9 are recorded (§9); it can merge.
- **PR B-2:** key transport check, keys, the `Run authority` and `Pipeline binding` fields, grant trail records, claims, verifiers, classifier and shadow
  logging. Includes the `attest-dod` verifier and its acceptance record. Plugs into PR A's `findWorkerAuthority`.
- **PR B-3:** enforcement in the CLIs, the merge controller, hand-off from the babysit paths and the
  execute-plan driver, and the legacy cut-over.
- **PR B-4:** `pipeline-authority` as a required status on `main` (D3; owner approval as a gate change).

Each implementation PR folds its part of this document into `github-issue-workflow-behaviour.md` and the wire
doc (new `PIPE-V2-D-AUTH-*` rows). The last one deletes this file.

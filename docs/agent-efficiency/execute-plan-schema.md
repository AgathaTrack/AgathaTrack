---
title: Execute Plan Schema
owner: Documentation Team
audience: both
status: active
last_updated: 2026-10-15
tags: [agent-efficiency, policy]
---
# Execute-plan snapshot schema (canonical)

**Schema version:** 1  
**Status:** Phase A foundation — skills (`execute-plan`, `babysit-plus`) must import from this document, not redefine policy in prose.

Companion docs:

- **Operating the driver (v2):** [execute-plan-runtime.md](./execute-plan-runtime.md) — CLI, `tick`, pre-push (use this for day-to-day runs)
- **v2 build spec / work packages:** [plans/execute-plan-v2.md](./plans/execute-plan-v2.md) and `plans/execute-plan-v2/work-packages-*.md` (programme history, not routine ops)
- Human plan template: [plan-template.md](./plan-template.md)
- Exit checklist profiles: [phase-exit-checklists.md](./phase-exit-checklists.md)
- Cross-cutting PR autonomy policy: [autonomous-pr-policy.md](./autonomous-pr-policy.md)
- GitHub labels: [github-labels.md](./github-labels.md)

---

## Overview

An autonomous multi-phase run is driven by:

1. **Live plan** — `.agents/plans/<plan_id>.md` (human-readable, updated during run)
2. **Frozen snapshot** — `.agents/plans/<plan_id>.snapshot.json` (immutable after upfront approval)
3. **Control issue** — GitHub issue with autonomy labels (revoke / resume)

**Approval expiry:** `approved_until` is **mandatory**. Default: `approved_at + 48 hours`. Runs past expiry halt as `status: halted`, `status_reason: revoked`. If work routinely exceeds 48h, split the plan or re-approve after reviewing size, duplication, and blockers.

**Artifact location:** `artifact_branch_policy: phase-branch` (default). Plan files commit on the active phase branch; the control issue is the human index.

---

## Top-level snapshot fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `schema_version` | integer | yes | Currently `1` |
| `plan_id` | string | yes | Kebab-case identifier; matches filename |
| `approved_at` | ISO-8601 UTC | yes | Autonomy grant timestamp |
| `approved_by` | string | yes | User or agent principal |
| `approved_until` | ISO-8601 UTC | yes | **Mandatory.** Default `approved_at + 48h` |
| `content_hash` | string | yes | `sha256:` of canonical JSON (excluding this field) |
| `autonomy` | enum | yes | `active` \| `completed` \| `halted` \| `revoked` |
| `default_merge_mode` | enum | yes | `auto` only |
| `base_branch` | string | yes | **1 phase:** `main`. **2+ phases (active plan):** integration branch `cursor/<plan_id>-integration-<suffix>` — see §Multi-phase integration |
| `control_issue` | integer | yes | GitHub issue number |
| `artifact_branch_policy` | enum | yes | `phase-branch` (default) \| `main` |
| `phases` | array | yes | Ordered phase objects (see below) |
| `plan_kind` | enum | no | `roadmap` — parent orchestrator spanning multiple child `plan_id`s |
| `programme_ref` | string | no | Index doc for roadmap programmes (e.g. `docs/engineering/pet-care-hardening/README.md`) |
| `child_plans` | array | when roadmap | Child plan tracking objects (see below) |
| `current_child_plan_id` | string \| null | no | Active child `plan_id` when a child is `in_progress` |

### Roadmap child plan object (`plan_kind: roadmap`)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `plan_id` | string | yes | Child execute-plan id |
| `status` | enum | yes | `pending` \| `in_progress` \| `merged` \| `skipped` |
| `pr_url` | string \| null | no | Final child PR URL |
| `merge_commit` | string \| null | no | Merge commit after child completes |

Roadmap parents still require at least one orchestrator `phase` (usually a single phase for plan-artifact updates). Child plans are bootstrapped and executed via `/execute-plan` on each child `plan_id`; the parent tracks progress via `roadmap-set-child` CLI (see [execute-plan-runtime.md](./execute-plan-runtime.md)).

### Multi-phase integration (required)

When `phases.length >= 2` and `autonomy: active`:

1. Create `cursor/<plan_id>-integration-<suffix>` from `main` before `approve-autonomous`.
2. Set snapshot `base_branch` to that branch (pattern: `cursor/<name>-integration-<suffix>`).
3. Phase PRs target `base_branch`, not `main`.
4. After all phases merge into integration, open **one** PR integration → `main` (`/babysit-uat` on that merge).

`validateSnapshot` (via `scripts/lib/execute_plan_schema.js`) **rejects** `base_branch: main` for multi-phase active plans. **Grandfather:** `completed` and `revoked` snapshots are not re-checked on resume; `halted` plans must fix `base_branch` (or split phases) before returning to `active`.

**Disjoint landings:** use separate `plan_id`s (often single-phase each), not one multi-phase plan on `main`.

#### Phase PR vs release PR (common confusion)

Multi-phase delivery uses snapshot **`base_branch`** (integration) for every phase PR, then **one** integration → `main` release PR. Programme and canonical doc updates ride **phase PRs** and the **release PR**.

| Track | Typical base | Skill | Example (`agatha-care-journey`) |
|-------|--------------|-------|----------------------------------|
| **Phase PRs** | `base_branch` (integration) | `/babysit-plus` | PR-01…PR-14 → `cursor/agatha-care-journey-integration-b994`; control **#1835** |
| **Release** | `main` | `/babysit-uat` | [#1875](https://github.com/AgathaTrack/AgathaTrack/pull/1875) integration → `main` |

Orchestrators must read **`base_branch` from the snapshot**, not from stale PR descriptions on the same programme.

### `artifact_branch_policy`

| Value | Behavior |
|-------|----------|
| `phase-branch` | **Default.** `.agents/plans/<id>.*` commits on active phase branch. Control issue holds summary + `artifact_ref`. |
| `main` | After each phase merge, update plan on `main` via PR. Resume reads `origin/main`. |

### `artifact_ref` (on halt / resume)

Written to live plan markdown and control issue comment:

```yaml
artifact_ref:
  branch: cursor/example-phase-a-aec1
  plan_path: .agents/plans/example-plan.md
  plan_commit: abc1234
  snapshot_path: .agents/plans/example-plan.snapshot.json
  snapshot_commit: def5678
```

---

## Phase object

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | yes | Phase id (e.g. `"1"`, `"2"`) |
| `title` | string | yes | Short description |
| `branch` | string | yes | Feature branch name |
| `allowed_paths` | string[] | yes | Glob patterns (repo-relative) |
| `forbidden_paths` | string[] | yes | Glob patterns — match → drift |
| `allowed_exceptions` | enum[] | yes | Closed list — see below |
| `spawn_allowed` | boolean | yes | If true, may invoke `/spawn-sprint-agents` |
| `spawn_config` | object \| null | if spawn | Integration branch, ownership map ref |
| `merge_mode` | enum | no | Deprecated — must be `auto` if present |
| `merge_method` | enum | no | `squash` \| `merge` \| `rebase` — default `squash` |
| `exit_checklist` | string | yes | Profile name from phase-exit-checklists.md |
| `status` | enum | yes | See status model |
| `status_reason` | enum \| null | conditional | Required when `status` is `halted` or `blocked` |
| `status_detail` | string \| null | no | Human-readable detail |
| `pr_url` | string \| null | no | GitHub PR URL |
| `pr_head_sha` | string \| null | no | Updated on every push; revalidated on resume |
| `merge_commit` | string \| null | no | OID after merge |
| `debt_issue_refs` | integer[] | no | GitHub issue numbers for deferred work |
| `exception_files` | object[] | no | Audit trail for out-of-path files |

### `allowed_exceptions` (closed enum)

Every file **outside** `allowed_paths` must map to exactly one code at drift-check time:

| Code | Allows |
|------|--------|
| `tests` | Tests/fixtures for touched production code |
| `docs` | Docs required by exit checklist profile |
| `backend-route` | Node route changes |
| `file-split` | New files from splitting an allowed-path file |
| `governance-allowlist` | e.g. `scripts/file-size-allowlist.json` when phase permits |
| `spawn-integration` | Files on integration branch per ownership map |

Unclassified out-of-path file → `status: blocked`, `status_reason: drift`.

### `spawn_config` (when `spawn_allowed: true`)

```json
{
  "integration_branch": "cursor/sprint-12-example-integration-aec1",
  "ownership_ref": "docs/debt/refactoring-log.md#sprint-12-example"
}
```

---

## Status model

**`status`** (exactly one):

| Value | Meaning |
|-------|---------|
| `pending` | Not started |
| `in_progress` | Branch / PR work active |
| `merged` | Phase PR merged; `merge_commit` set |
| `halted` | Intentionally stopped (revoke, session limit, pause) |
| `blocked` | Cannot proceed without human intervention |

**`status_reason`** (required when `status` is `halted` or `blocked`):

| Value | `status` | Meaning |
|-------|----------|---------|
| `revoked` | `halted` | Control issue `autonomous-revoked` or past `approved_until` |
| `session_limit` | `halted` | Agent checkpoint after **~24h** continuous work or approaching session timeout; human `resume-plan` (no re-approve while `approved_until` valid) |
| `human_pause` | `halted` | Explicit pause without revoke |
| `governance_approval_required` | `halted` | Product/governance sign-off (e.g. Phase D D0.5, execute-plan re-approval after scope change) |
| `model_selection_approval_required` | `halted` | Clinical/product model-selection sign-off (e.g. Phase D D5b before Phase E) |
| `drift` | `blocked` | Path / scope violation |
| `ci_exhausted` | `blocked` | CI retry budget spent |
| `merge_failed` | `blocked` | Merge blocked or PR closed unmerged |
| `escalation` | `blocked` | Security / API / migration / product decision |
| `issue_create_failed` | `blocked` | Debt issue create/update failed |
| `resume_mismatch` | `blocked` | PR `headRefOid` ≠ recorded `pr_head_sha` |
| `uat_paused` | `halted` | UAT babysit sub-agent paused main work pending remedial prod-ready |

---

## Drift detection algorithm (canonical)

Run at each commit and before babysit-plus merge step.

```
FOR each file F in git diff(base..HEAD):
  IF F matches any phase.allowed_paths glob → continue
  IF F matches any phase.forbidden_paths glob → DRIFT(forbidden)
  IF F maps to exactly one phase.allowed_exceptions code → continue (score 0)
  ELSE → DRIFT(unclassified)

FOR each commit C on phase branch:
  IF C.message lacks /^phase\(\d+\/\d+\):/ → DRIFT(commit_convention)

IF work is not mapped to current phase.id → DRIFT(scope_creep)
```

**Hard stop:** any DRIFT → `status: blocked`, `status_reason: drift`, graceful halt.

**Commit message convention:**

```
phase(<id>/<total>): <type>: <description> [exception:<code>]
```

Example: `phase(2/3): test: FosterCard widget tests [exception:tests]`

**Optional audit:** append to `phase.exception_files`:

```json
{
  "path": "flutter_app/test/features/foster/foster_card_test.dart",
  "code": "tests",
  "phase_id": "2"
}
```

---

## Merge mode precedence

See [autonomous-pr-policy.md](./autonomous-pr-policy.md) §Merge modes. Summary:

1. `do-not-merge` label → never merge
2. `autonomous-revoked` on control issue → never merge
3. PR is `draft` → never merge
Agents **always squash-merge** when merge gates pass. Use `halt` + `resume-plan` for human checkpoints — not withheld merge.

Final PR to `main` uses **/babysit-uat** (pre-UAT E2E gate). Intermediate phase PRs use **/babysit-plus** only.

---

## Merge completion detection

```bash
gh pr view <url> --json state,mergedAt,mergeCommit,baseRefName,headRefOid
```

Require `state == "MERGED"`, `mergedAt` set, `mergeCommit.oid` present.

Before next phase:

```bash
git fetch origin <base_branch>
git merge-base --is-ancestor <mergeCommit.oid> origin/<base_branch>
```

---

## Resume invariants

1. Read frozen snapshot from `artifact_ref.snapshot_commit`
2. Control issue must not have `autonomous-revoked`; `approved_until` must not be past
3. `gh pr view` → `headRefOid` must equal `phase.pr_head_sha` unless human commented `accept-head` on control issue
4. Same `content_hash` — plan changes require new approval + new snapshot. For schema v1 plans, `content_hash` covers the snapshot JSON, not the Markdown; destination-only corrections under [the legacy exception](#legacy-schema-v1-destination-only-exception) do not change it.
5. Continue from `next_action` in live plan; do not redo `merged` phases

---

## Legacy schema v1: destination-only exception

This exception covers schema v1 plans only: a snapshot with `content_hash` and no `plan_file_sha256`, whose Markdown bytes are not bound to the approval hash. Schema v2 plans are not covered. The exception applies whether or not the plan's phases have already executed: the correction itself must not execute, resume or reactivate anything.

A link-destination correction to such a plan's Markdown is permitted without new approval or a new snapshot only when all of these hold:

1. Only link destinations change. Labels, prose, headings, objectives, scope, phases, acceptance criteria and execution instructions are unchanged. A hyperlink may be unwrapped only where a decision approves that specific unwrap.
2. The replacement is a content-verified equivalent of the original intended reference.
3. The snapshot JSON is byte-identical, and its approval, revocation and execution states are unchanged.
4. The correction does not execute, resume or reactivate the plan, and does not change its approval, revocation or execution state.
5. Each correction is recorded in the release pull request with its original and replacement destination.
6. The Markdown diff is checked to contain only the permitted changes.

Schema v2 `plan_file_sha256`, approval hashes and runtime enforcement are unchanged.

---

## Validation

```bash
node scripts/validate_execute_plan_snapshot.js .agents/plans/_example.snapshot.json
node scripts/validate_execute_plan_snapshot.js --drift-test
node scripts/execute_plan_runtime.js gate <plan_id> --labels autonomous-approved
```

Runtime CLI: [execute-plan-runtime.md](./execute-plan-runtime.md).

---

## v2 scope check

Applies to `schema_version: 2` snapshots only; the v1 drift algorithm above is unchanged.
Code: `scripts/lib/execute_plan_scope.js` (pure, no I/O). The CLI and the `execute-plan-scope`
check run that call it arrive in a later work package (build spec:
[execute-plan-v2.md](./plans/execute-plan-v2.md), WP2 / WP7a).

**Categories** (`categorizePull`; `<id>` = `plan_id`, `I` = `integration_branch`):

| Head → base | Category |
|-------------|----------|
| `cursor/<id>-p<n>` → `I` | `phase` (phase `n`) |
| `main` → `I` | `sync` |
| `cursor/<id>-sync-<n>` → `I` | `sync-resolve` |
| `I` → `main` | `release` |
| `cursor/<id>-remedial-<n>` → `main` | `remedial` |
| `cursor/<id>-p<n>`, `main`, or other heads → `I` when the head is not a recognized plan branch | `unsupported` — fail closed (side fixes target `main`; runbooks §7.5) |
| anything else | none — not a plan PR |

**Evaluation order** (`evaluateDiff`):

1. Plan stopped → `failure`, title `plan-stopped`; no file is evaluated.
2. No category, or `sync` → `success`, title `ok`; no file is evaluated.
2b. Category `unsupported` (integration target with unrecognized head) → `failure`, title `unsupported`;
   summary names the main-target side-PR route (runbooks §7.5); no file is evaluated.
2c. Categories `release` and `sync-resolve`: a file whose blob at the PR head equals the blob on the
   `main` tip is skipped (it is `main`'s own content — a merged side fix, or `main` merged in by a
   sync resolve). Category **`sync-resolve` only**: a path **absent on both** the PR head and the
   `main` tip is also skipped (symmetric deletion already landed on `main`), except the plan's own
   `.agents/plans/<id>.md` / `<id>.snapshot.json` (still checked for drift on release). Files the PR
   changes relative to `main` (e.g. resolved conflicts) are still evaluated.
3. Per file, first match wins:
   1. The plan's own `.agents/plans/<id>.md` / `<id>.snapshot.json` → allowed only in the
      `release` PR when their bytes equal the approved content; otherwise `drift`.
   2. Protected set → `protected`.
   3. `isForbiddenPath` from `.github/scripts/agent-safety-lib.js` → `forbidden`.
   4. Phase `forbidden_paths`: for `phase`, that phase's list (checked before its `allowed_paths`,
      step 5) → `forbidden`. For `release`, `sync-resolve`, and `remedial`, every phase's
      `forbidden_paths` → `forbidden` only when the file matches no phase's `allowed_paths` (step 5)
      and is not covered by step 6 (exceptions) or step 7 (companions).
   5. Scope: `phase` → that phase's `allowed_paths`; `release` / `sync-resolve` → union of all
      phases' `allowed_paths`; `remedial` → that union plus `e2e/**` → `allowed` (for non-`phase`
      categories, checked before steps 6–7 and before step 4's forbidden union).
   6. Exceptions the phase lists (`phase`: that phase; otherwise any phase; `remedial` always
      gets `tests`) → `exception:tests` / `exception:docs`.
   7. Companions (the phase's `companions` — every phase's for other categories — plus the fixed
      list) → `companion`; the 31st and later companion files are `companion-cap`.
   8. For `release`, `sync-resolve`, and `remedial` only: any remaining match on a phase's
      `forbidden_paths` → `forbidden`.
   9. Otherwise `unclassified`.
4. Conclusion `failure` iff any violation. Title = the most serious reason present:
   `drift` > `protected` > `forbidden` > `unclassified` > `companion-cap`; none → `ok`.

**Protected set** (`PROTECTED_PATHS`) — no plan PR may change these, even when listed in
`allowed_paths`: `scripts/execute_plan_runtime.js`, `scripts/execute_plan_runtime.test.js`,
`scripts/lib/execute_plan_*`, `scripts/validate_execute_plan_snapshot.js`,
`scripts/test/execute_plan_*`, `scripts/test/helpers/execute_plan_*`,
`scripts/test/fixtures/execute-plan-v2/**`, `scripts/pre-push.sh`, `scripts/pre-push-changed.sh`,
`.github/**`, `.cursor/rules/**`, `.cursor/skills/**`, `.cursor/hooks.json`, `.claude/**`,
`AGENTS.md`, `CLAUDE.md`, `.agents/plans/**` (other plans' files),
`docs/agent-efficiency/plans/execute-plan-v2.md`, `docs/agent-efficiency/plans/execute-plan-v2/**`.

**Fixed companions** (`FIXED_COMPANIONS`): `**/generated/**`, `**/*.g.dart`,
`**/*.freezed.dart`, `flutter_app/lib/l10n/*.arb`, `docs/architecture/openapi/*.json`,
`flutter_app/lib/features/*/*.dart` (feature barrel files). `scripts/ci/web-bundle-budget.json` is
also a companion when an in-scope phase has an `allowed_paths` glob under `flutter_app/` (the phase
may raise the web bundle cap). Companions are reported in `companionsUsed`; at most 30 per PR.

**Web bundle ratchet** (`runScopeCheck` in `scripts/lib/execute_plan_scope_run.js`): when a `phase`
PR touches `scripts/ci/web-bundle-budget.json`, the scope runner loads base (merge-base) and head
bytes and applies `validateBundleBudgetRatchet`: only `maxMainDartJsBytes` and `maxTotalBytes` are
ratcheted (each may increase by at most 1.5% vs base; metadata keys `version` / `description` may
differ); non-finite numbers fail closed. A ratchet violation is `forbidden`, not `protected`.

**Exception globs** (`EXCEPTION_GLOBS`): `tests` = `**/test/**`, `**/*.test.js`,
`**/*.test.mjs`, `**/*.test.ts`, `**/*_test.dart`, `e2e/**/*.spec.ts`; `docs` = `docs/**`,
`**/*.md`. Globs use `globToRegExp` (`**` any segments, `*` one segment); there is no brace
expansion.

**Never in a plan:** paths matched by `agent-safety-lib.js` — auth, billing, secrets,
migrations, infra, `server/config/security.js` — unless the phase needs them. They need no owner review
(CI-GATE-D-023): the scope check classifies them by the plan's own globs and lists them as advisory.

**Infrastructure failures:** when the scope runner cannot load the plan control state or complete
the check (missing status comment, snapshot load error, wrapper catch), it publishes `failure` with
title **`error`**, not `drift`. The driver republishes once per head per epoch; a persistent `error`
→ STOP `check-missing`. Own-plan tampering and evaluation `drift` are unchanged.

**`forbidden`** means the phase's own `forbidden_paths` matched. It fails the PR scope check without stopping
the plan: the driver launches agent `fix-scope`. Sensitive paths inside the phase scope pass and are listed
under `Sensitive paths (advisory, no owner review required)`. Sensitive paths outside it are `unclassified`.
An owner **APPROVING** review on the head is optional and still clears `forbidden` files. Phase PRs may treat ≤10 harmless
`unclassified` files as **advisory** (green `ok`, files listed under `Unclassified (advisory)` in the
job summary) when no other violations apply. When an owner review clears `forbidden` files, the check
is green but the job summary lists them under **`Forbidden — owner-approved (review #…)`** for audit.

Optional phase field **`approved_sensitive_paths`** (glob array): paths that match
`agent-safety-lib.js` forbidden rules but are pre-approved in the snapshot (included in
`approval_hash`). Use when amending a running plan's scope (init-branch republish → new hash →
resume). Validator warns when `allowed_paths` matches forbidden paths without
`approved_sensitive_paths`; rejects when `approved_sensitive_paths` is present but incomplete.
When a phase lists migration globs under **only** `server/scripts/migrations/` or **only**
`db/migrations/`, the validator warns that both trees are usually needed (runner JS vs SQL ledger).

**Release PRs** evaluate **protected paths and own-plan file drift only**; phase PRs already
checked the integration diff.

---

## JSON Schema (draft)

Full machine schema: [execute-plan-snapshot.schema.json](./execute-plan-snapshot.schema.json)

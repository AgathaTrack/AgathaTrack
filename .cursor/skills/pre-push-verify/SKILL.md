---
name: pre-push-verify
description: Run the correct pre-push verification before git push — changed-files subset during iteration, full-suite evidence before merge to main for release or tooling PRs. Use when ready to push, before creating PR, or when CI failed locally.
---

# Pre-push verify

## Which script?

| Situation | Command |
|-----------|---------|
| **During agent iteration** (most pushes) | `./scripts/pre-push-changed.sh` |
| **E2E remedial shard replay** (`/e2e-debug`) | `./scripts/pre-push-changed.sh --e2e-shards 3,8` (stack must be up) |
| **Any PR, before merge** | **CI green on the PR head SHA** with `ci-gate / CI passed` present (merge gate; see `autonomous-pr-policy.md` §Merge gates). Run `./scripts/pre-push-changed.sh` locally before push when practical — advisory, not a merge substitute. |
| **Integration or release PR into `main`, or merge-gate / verification tooling** | CI `ci-full` on the head SHA plus applicable checks green; run `./scripts/pre-push.sh` locally before release PR when touching full-scope paths (recommended; merge still requires CI). |
| **Unsure / touched many domains** | Treat as release: add `ci-full`; `./scripts/pre-push.sh` before push is recommended, not required |


## Before any push

```bash
git fetch origin main
git rebase origin/main   # or rebase onto integration parent
```

## UI-touching changes (automatic reminder)

When `./scripts/pre-push-changed.sh` detects edits under `flutter_app/lib/features/*/presentation/**`, theme, or router files, it prints a **UI touch reminder**. Complete **`.cursor/agent-kernel/protocols/accessibility.md` §Quick pass** before opening or updating the PR. Escalate to **`/ui-design-deep`** for theme, landing/auth, or multi-screen work.

## Changed-files script logic

`pre-push-changed.sh` diffs vs `origin/main` and runs:

| Changed paths | Runs |
|---------------|------|
| `server/routes/**`, `server/test/**` | Targeted or full Jest |
| `server/lib/**` | Jest |
| `flutter_app/lib/features/<x>/**` | analyze + `test/features/<x>/` (domain-scoped, `--concurrency` min(4, cpus)) |
| `e2e/**` | BDD coverage + file size gates (+ cheap gates via `scripts/ci/governance-blocking-steps.mjs`) |
| `scripts/**`, `.github/**` | Governance gates (shared list: `scripts/lib/prepush-governance.sh`) |
| Full scope (`.github/workflows/**`, `scripts/ci/**`, migrations, lockfiles, core Flutter) | Hands off to `./scripts/pre-push.sh` |

**E2E remedial:** `/e2e-debug` uses `./scripts/pre-push-changed.sh --e2e-shards <list>` after `./scripts/babysit_uat_bootstrap_stack.sh`. This is **not** part of normal iteration pushes.

**Local vs PR CI:** `pre-push-changed.sh` targets **feature domains** touched in the diff. PR CI currently runs **all Flutter test shards** whenever the Flutter stack runs — Phase F2 of `ci-test-depth-abc9` will align PR shards with changed domains.

**Cheap CI parity:** When Flutter/governance/docs scope applies, the script runs the same commands as CI for format, BDD priority tags and strict docs validation (registry: `scripts/ci/governance-blocking-steps.mjs`). On success it prints `parity: n/n cheap CI gates run for <sha>` — paste into the PR body. Playwright repro on streak 2: `./scripts/pre-push-changed.sh --e2e-specs <spec.ts …>` (stack on `localhost:3000`).

## Full script includes

Merge requirements are defined in `docs/agent-efficiency/autonomous-pr-policy.md` §Merge gates. A full local run is not a per-PR merge gate.

- Gates from `scripts/ci/governance-blocking-steps.mjs` (full-only coverage jobs stay in CI)
- `node scripts/npm_audit_gate.js --package server` + full Jest
- `build_runner`, `flutter analyze`, full `flutter test`

## CI is authoritative

Local changed-files run saves time. **Merge** requires CI green on the PR head with the umbrella `ci-gate / CI passed` check (`summarizeCiRollup` in merge preflight). `ci-full` is the full-suite evidence for release and tooling PRs (§Merge gates). Local pre-push failures do not block babysit merge unless `PREPUSH_MERGE_REQUIRED=1`.

## Concurrency (agents and parallel shells)

`pre-push.sh` and `pre-push-changed.sh` (including `--full`) share an **exclusive flock** via `scripts/lib/prepush-lock.sh` under `.git/prepush.lock.d`. A second invocation exits `2` with the other PID — **do not retry in a new shell until the first finishes**.

**Pass record:** on success with a clean tracked tree, `pre-push-changed.sh` writes `.git/prepush-pass/<full sha>` (`scripts/lib/prepush-pass-stamp.sh`). The record is written only if HEAD did not move during the run, and stores the merge-base. `universal_babysit.sh` skips the gate when HEAD has a record, the tree is clean and the merge-base still matches. A `pre-push.sh` full-suite pass writes the same record; `--full` delegates to it. The scorecard block is checked, not rewritten (a stale block is a warning).

- When `./scripts/pre-push.sh` is run, run it **in the foreground** (no `| tail` / no background) so logs stream and the shell exit code matches the script. Never leave it as a background job across turns.
- **`/dependabot-batch`**: see that skill’s **Local verification ladder** — push with `pre-push-changed`, trust PR CI for Flutter shards, run preventive Playwright once, then optionally `pre-push.sh` once before pushing a release PR or a tooling change. Manifest-only bumps skip the redundant full `flutter test` inside `pre-push-changed` (analyze still runs; merge gate is CI on the PR head).

## Tool tip

When copying strings for edits, use the `read` tool — grep output may scramble tokens (see `.agents/memory/tool-output-token-scrambling.md`).

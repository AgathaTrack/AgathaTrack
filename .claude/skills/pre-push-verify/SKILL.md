---
name: pre-push-verify
description: Run the correct pre-push verification before git push — changed-files subset during iteration, full-suite evidence from CI before merge to main for release or tooling PRs. Use when ready to push, before creating PR, or when CI failed locally.
---

# Pre-push verify (Claude Code wrapper)

Read and follow `.cursor/skills/pre-push-verify/SKILL.md`. That file is the procedure of record, including the script-choice table. This page lists only what changes in Claude Code. Do not copy the procedure here.

## Claude Code adaptations

| In the Cursor source | In Claude Code |
|----------------------|----------------|
| Full `./scripts/pre-push.sh` (release or tooling PRs only, §Merge gates) | Never start it with `run_in_background` or leave it running across turns: a sandbox suspension kills it silently. A full run can exceed the Bash timeout, so for these PRs `ci-full` on the head SHA is the full-suite evidence; run `pre-push.sh` only in a foreground call a person is watching. |
| §UI-touching changes: `/ui-design-deep` | Use the `ui-design-deep` wrapper for theme, landing/auth or multi-screen work. |
| §Tool tip: use the `read` tool for exact strings | Use Read (or Grep) for exact strings. |
| Parity line `parity: n/n cheap CI gates run` | Paste it into the PR's Test plan section. |
| §E2E remedial shard replay (`--e2e-shards`) | Needs the stack running. See the `e2e-debug` wrapper. |

The script choice and the changed-paths table follow the Cursor source. **Merge gate:** CI on the PR head with `ci-gate / CI passed` required; local pre-push is advisory unless `PREPUSH_MERGE_REQUIRED=1`.

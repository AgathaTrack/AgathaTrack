---
name: analyse-issue
description: Claude Code — run pipeline v2 analysis for one issue until Ready or a Blocked hold. Same procedure as .cursor/skills/analyse-issue/SKILL.md; wait with background watch or PR/issue subscription, never sleep (CLAUDE.md).
disable-model-invocation: true
---

# analyse-issue

Read and follow [`.cursor/skills/analyse-issue/SKILL.md`](../../../.cursor/skills/analyse-issue/SKILL.md) for procedure, engine contract, the `analyse-only` label, stop conditions, and the exit contract.

**Claude Code only:** do not use `composer-2.5`. When another agent holds the spec or review leg, park with `ScheduleWakeup` (≥1200 s when idle) or a subscription, per `CLAUDE.md` §Waiting on CI or review.

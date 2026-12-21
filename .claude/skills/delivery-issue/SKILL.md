---
name: delivery-issue
description: Claude Code — engine-first delivery from Ready through engine close-out, then hand off at In Main under v2 ownership (legacy monitor until Done otherwise). Same procedure as .cursor/skills/delivery-issue/SKILL.md; wait with background watch or PR subscription, never sleep (CLAUDE.md).
disable-model-invocation: true
---

# delivery-issue

Read and follow [`.cursor/skills/delivery-issue/SKILL.md`](../../../.cursor/skills/delivery-issue/SKILL.md) for procedure, engine contract, label order, method router, babysit gates, and monitor table.

**Claude Code only:** do not use `composer-2.5` or `cursor-subscriptions`. Wait on CI and PR activity with background watch, PR-activity subscription, or `ScheduleWakeup` (≥1200 s when idle) per `CLAUDE.md` §Waiting on CI or review.
Session end and rotation follow the [session lifetime table](../../../docs/agent-efficiency/pr-review-cost-efficiency.md#session-lifetime-2905); the Cursor skill links the same table.

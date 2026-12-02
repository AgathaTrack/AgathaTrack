---
name: ship-issue
description: Claude Code — thin wrapper for /ship-issue; subscription and timer park mechanics only. Procedure in .cursor/skills/ship-issue/SKILL.md.
disable-model-invocation: true
---

# ship-issue

Read and follow [`.cursor/skills/ship-issue/SKILL.md`](../../../.cursor/skills/ship-issue/SKILL.md) for the router table, leg delegation, exit contracts, and park-rule intent.

**Claude Code only (park mechanics):** do not use `composer-2.5` or `cursor-subscriptions`. Before ending a turn while the leg is open (not from In Main onward, when the leg has ended):

- Subscribe to issue comments and to PR activity for every PR this run opened (background watch or PR-activity subscription).
- Schedule a durable timer (`ScheduleWakeup`, minimum 1200 s when idle) that re-delivers `/ship-issue <n>` per the heartbeat table in the Cursor skill.
- End with the parking line from the Cursor skill §Park rule.

Do not restate analyse-issue or delivery-issue procedure here.
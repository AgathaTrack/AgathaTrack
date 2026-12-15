---
name: ship-issue
description: Claude Code — thin wrapper for /ship-issue; subscription and timer park mechanics only. Procedure in .cursor/skills/ship-issue/SKILL.md.
disable-model-invocation: true
---

# ship-issue

Read and follow [`.cursor/skills/ship-issue/SKILL.md`](../../../.cursor/skills/ship-issue/SKILL.md) for the router table, leg delegation, exit contracts, and park-rule intent.

**Claude Code only (park mechanics):** do not use `composer-2.5` or `cursor-subscriptions`. Run the shared compact status check before claiming or parking. For `engine-handoff`, `stop-wake`, or the live-v2 handoff from **In Main** onward, follow the shared exit procedure and cancel this coordinator's Claude watches and timers.

While the shared router still requires parking:
- Subscribe to issue comments and to PR activity for every PR this run opened (background watch or PR-activity subscription).
- Schedule a durable timer (`ScheduleWakeup`, minimum 1200 s when idle) that re-delivers `/ship-issue <n>` with the lease id per the Cursor skill (D4).
- End with the parking line from the Cursor skill §Park rule.

Do not restate analyse-issue or delivery-issue procedure here.

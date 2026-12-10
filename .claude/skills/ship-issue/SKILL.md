---
name: ship-issue
description: Claude Code — thin wrapper for /ship-issue; subscription and timer park mechanics only. Procedure in .cursor/skills/ship-issue/SKILL.md.
disable-model-invocation: true
---

# ship-issue

Read and follow [`.cursor/skills/ship-issue/SKILL.md`](../../../.cursor/skills/ship-issue/SKILL.md) for the router table, leg delegation, exit contracts, and park-rule intent.

**Claude Code only (park mechanics):** do not use `composer-2.5` or `cursor-subscriptions`. Before ending a turn:

- Subscribe to issue comments and to PR activity for every PR this run opened (background watch or PR-activity subscription).
- Schedule a durable timer (`ScheduleWakeup`, minimum 1200 s when idle) that re-delivers `/ship-issue <n>` per the heartbeat table in the Cursor skill (D4).
- From **In Main** onward under v2 ownership: cancel the watches and timers instead, retire your lease (`next=released`) and exit (Cursor skill §Park rule; PIPE-V2-D-SHIP-004 amended). A re-delivered wake with a released or unknown lease exits.
- End with the parking line from the Cursor skill §Park rule.

Do not restate analyse-issue or delivery-issue procedure here.
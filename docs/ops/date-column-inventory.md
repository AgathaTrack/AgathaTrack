---
title: DATE column inventory (TZ-4)
owner: Ops
audience: agent
status: active
last_updated: 2026-12-29
tags: [ops, postgres, calendar-dates]
---

# DATE column inventory (TZ-4)

Wire format for PostgreSQL `DATE` columns is always **`YYYY-MM-DD`** (see `docs/architecture/calendar-dates.md` and `server/lib/db/pgTypes.js`).

## Care / health (high risk during TZ incidents)

Physical tables: `care_items`, `care_occurrences` (`health_entries` / `health_occurrences` views dropped in `db/migrations/108_drop_health_entry_compat_views.sql`; `health_history` dropped in `db/migrations/093_drop_health_history.sql`). Occurrence rows use `health_entry_id` → `care_items.id`. Item `care_closed_reason` is item lifecycle only; occurrence `status = 'not_recorded'` is a dose state, not a DATE column.

| Table | Column | Notes |
|-------|--------|--------|
| `care_items` | `schedule_anchor_date`, `next_due_date`, `series_resumed_on`, `paused_until`, `paused_since`, `start_date`, `repeat_end_date`, `completed_on` | Item-level calendar fields |
| `care_occurrences` | `scheduled_date`, `series_date`, `completed_on` | Occurrence slots (`status` is not a calendar date) |
| `pets` | `date_of_birth` | Profile |

## Other app tables

Weight entries, planned absences, and audit tables also store calendar dates — search migrations for `DATE` when extending repair tooling.

## Ops

- **Read-only SQL:** `node server/scripts/ops/sql_readonly.js` (loads `server/.env`).
- **D5 manual review:** `node server/scripts/care/repair_tz_shift.js --report-d5 [--since=YYYY-MM-DD]`.

Pool bootstrap guard: `node scripts/check_pg_pool_bootstrap.js` (includes `scripts/care/`).

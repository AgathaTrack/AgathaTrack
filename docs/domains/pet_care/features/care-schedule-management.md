---
title: Care Schedule Management
owner: Product / Agent
audience: both
domain: pet_care
feature_id: care_schedule_management
status: active
last_updated: 2026-12-29
related_prs: []
---

# Care Schedule Management

**Internal name:** CSM · **Layer:** authoritative scheduling core of `care_planning`

## Summary / scope

- **Owns:** occurrence lifecycle, schedule types, commands (complete, skip, reschedule, postpone, undo, cadence), care tick, `projectSchedule`, `explainGap`, `health_entries` schedule cache, occurrence-backed history reads.
- **Does not own:** care meaning (`care_core`), agenda copy and completion UX ([care-item-evolution.md](./care-item-evolution.md)), item Closed/Close care UX ([care-status-model.md](./care-status-model.md)), maturity ([care-progression.md](./care-progression.md)), suggestions ([care-intelligence.md](./care-intelligence.md)).
- **Depends on:** pet home timezone ([calendar-dates.md](/docs/architecture/calendar-dates.md)); entitlements gates ([care-entitlements.md](./care-entitlements.md)).

CSM defines how AgathaTrack **creates, projects, changes, and explains the timing of care** — recurring and non-recurring, single and multiple times per day — while preserving a trustworthy care history.

```text
care_core (CareFamily, capabilities)
        ↑
   CARE SCHEDULE MANAGEMENT
        ↑        ↑             ↑
care_context  care_progression  care_intelligence
        ↓
  care_presentation
```

**Dependency rule:** Everything above reads from CSM. CSM depends on nothing above it.

## Vocabulary

| Term | Meaning |
|------|---------|
| Fixed schedule | `recurrence_anchor = from_due_date` — calendar slots, stacks (D-CSM-020, D-CSM-023) |
| After it's done | `from_completion` — one open date; next from done date (D-CSM-022) |
| Open occurrence | `health_occurrences.status = pending` |
| Not recorded | Fixed-schedule slot open when the next slot is due (UI: [care-item-evolution.md](./care-item-evolution.md) D-CIE-024) |

User-facing words: `docs/design/terminology.md` and care-item spec — **occurrence** is internal (D-CIE-001).

## Requirements

| ID | Rule | Status |
|----|------|--------|
| CARE-SCHEDULE-MANAGEMENT-R-001 | Every active planned item has ≥1 stored open occurrence; created in the same transaction as the command that needs it (D-CSM-019) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-002 | Schedule type defaults: medication → Fixed schedule; other families → After it's done unless explicit (D-CSM-020) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-003 | Complete/skip/history use `health_occurrences` + `care_schedule_events`; no new `health_history` writes (D-CSM-003, D-CSM-035) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-004 | Fixed-schedule open slots follow D-CSM-023; stacks close as `not_recorded` after the three-day window | Live |
| CARE-SCHEDULE-MANAGEMENT-R-005 | Late completion with a waiting date applies D-CSM-026 (remembered choice, `next_choice_applied`, 400 `next_choice_not_available`) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-006 | Postpone until / pause / absence move_after share one command (D-CSM-028); resume without catch-up (D-CSM-005) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-007 | Undo reverses the whole last command (D-CSM-029) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-008 | Care tick every 15 minutes; every command catch-up first (D-CSM-031) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-009 | `PUT /health-entries/:id` does not write `next_due_date`; schedule edits are commands (D-CSM-032) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-010 | One item row lock per command; 409 `occurrence_not_open` when stale (D-CSM-033) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-011 | Server supplies `as_of` and per-occurrence status; Flutter uses `HealthEntry.schedule` / `CareItemSchedule` for agenda grouping in production (not device `nextDueDate` alone) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-012 | Agenda placement: Today (Overdue first), Due soon (7d), Upcoming — server-backed grouping (D-CIE-025; timing rules here) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-013 | List and detail reads include `completions_today[]`: every completed occurrence whose `completed_on` equals `as_of.date` in the pet's home timezone (earliest slot first); additive wire field for multi-line Today cards on All care | In delivery |
| CARE-SCHEDULE-MANAGEMENT-R-014 | **Immediate closure:** no edit, date move, postpone or resume closes care without the record owner's explicit confirmation, and an automatic resume never closes care (D-CSM-037) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-015 | **Versioned saves:** partial saves for Name, Notes and reminders check only the fields they change; full saves need a current version (D-CSM-038) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-016 | **Preview and Undo:** a read-only server preview gives the dates, warnings and closure effect of a change before it is saved, and undoing a series move restores the original series (D-CSM-039, D-CSM-040). | Live |
| CARE-SCHEDULE-MANAGEMENT-R-017 | **Correcting a completion date re-applies the late rule** as if the care were recorded now: a choice made at completion stands, otherwise the item's saved rule, otherwise keep. The next date is left alone (`next_unchanged: true`) when a later action or date has overtaken it | Live |
| CARE-SCHEDULE-MANAGEMENT-R-018 | **Settings edits:** one save applies all the settings a person changed, or none, and keeps every other value. A change to repeat, schedule type, times or end date is previewed first; several times of day need a Fixed schedule (D-CSM-041) | Live |
| CARE-SCHEDULE-MANAGEMENT-R-019 | **New times after a recorded dose:** when the times of day of a Fixed schedule change, a recorded dose (done or skipped) whose time changes is still that dose and is not due again. Once-a-day care starts the next date; with several times a day, the other new times are due when still to come (D-CSM-042) | Live |

## Occurrence existence and status

| Schedule type | Stored open occurrences |
|---------------|------------------------|
| Once | Single occurrence until closed |
| After it's done | One `computed` unless `planned` dates exist (D-CSM-021) |
| Fixed schedule | Slots from today−3 through today, latest series date ≤ today, next series day, plus `planned` extras (D-CSM-023), less the slots covered by recorded doses (D-CSM-042) |
| Paused | Existing open rows stay hidden; tick still ages Fixed-schedule stacks (D-CSM-028) |

Server `status` on open rows: `coming_up` \| `due` \| `overdue` \| `not_recorded`. Timezone: pet home TZ; test clock `X-Care-As-Of` in dev/test/ci only.

## Client schedule status (Flutter)

For API-hydrated entries, **`CareItemSchedule` on `HealthEntry.schedule`** is the only source for overdue / due-today / agenda grouping. Device-clock fallbacks in `HealthEntry.isOverdue` / `isDueToday` apply only when `schedule == null` (widget tests, drafts). Production Pet Care surfaces must use server-backed entries from `CareItemsController`.

## Model in one page (D-CSM-019 … D-CSM-033)

- **Always a real next date.** Every active planned item has at least one stored open occurrence, created in the same transaction as the command that needs it (D-CSM-019). No T−1 window, no “ensure” step. `next_due_date` is a read-only cache of the earliest open date.
- **Two schedule types** (D-CSM-020): **Fixed schedule** (`from_due_date`, default for medication) and **After it's done** (`from_completion`, default for every other family).
- **Origins** (D-CSM-021): `schedule` (Fixed-schedule rule), `computed` (After-it's-done rule, at most one open), `planned` (set by a person). The app never moves `schedule` or `planned` dates on its own; planned dates take precedence over the rule.
- **Fixed schedule** (D-CSM-023): slots from today − 3 days through today plus the next series date are stored; a slot is Overdue until the next slot is due, then **Not recorded** (the stack); a Not recorded slot closes as `not_recorded` once the slot after it is three days old, and can still be recorded as given from History.
- **After it's done** (D-CSM-022): one open date, Overdue until done, skipped or postponed; the next date counts from the done date.
- **Month-end clamp** (D-CSM-024), **Plan another date** (D-CSM-025), **Keep the waiting date** when done late, unless the item remembers another choice (D-CSM-026, revised 2026-10-01), **This date only / This and following** (D-CSM-027), **Postpone until** as the only pause/absence move (D-CSM-028), **whole-command undo** (D-CSM-029), **early completion** confirmation (D-CSM-030).
- **Care tick** every 15 minutes, with the same catch-up run by every command first (D-CSM-031).
- **Edits are commands** (D-CSM-032); **one lock, one transaction** per command; 409 when the occurrence is no longer open (D-CSM-033).

```mermaid
flowchart LR
  subgraph Command["Every command (one transaction, item row locked)"]
    C1[Catch up: Fixed-schedule slots, 3-day window, paused_until] --> C2[Apply the action]
    C2 --> C3[syncOpenOccurrences: INV-1 … INV-5]
    C3 --> C4[Write next_due_date cache]
  end
  C4 --> P[After commit: audit, activity, notifications]
  T[Care tick every 15 min] --> C1
```

---

## Primitives

One entry point per real-world action. Every primitive runs inside `withCareItemLock` (D-CSM-033) and ends with `syncOpenOccurrences`, which restores the invariants below. Commands live in `server/lib/care/occurrence/commands/`; pure date rules in `server/lib/care/schedule/`.

| Primitive | Purpose | HTTP route |
|-----------|---------|------------|
| `complete` | Close an occurrence as done; store `completion_timing`; apply D-CSM-026 (no choice sent → remembered choice if it fits, otherwise keep); create the next date when nothing else is open | `POST …/occurrences/:occId/complete` |
| `skip` | Close as skipped (`close_reason = 'user'`); ledger `skipped` | `POST …/occurrences/:occId/skip` |
| `resolveStack` | Record earlier doses: Given → completed, Not given → skipped (`user`) | `POST …/occurrences/resolve-stack` |
| `recordAsGiven` | Record a closed Not recorded slot as given | `POST …/occurrences/:occId/record` |
| `changeDate` | Move one occurrence (`scope: this`) or the series from it (`scope: following`, Fixed schedule) | `POST …/occurrences/:occId/reschedule` |
| `planAnotherDate` | Add a `planned` occurrence | `POST …/occurrences` |
| `postpone` | Postpone until a date, or pause without one (D-CSM-028) | `POST …/:id/postpone` |
| `resume` | Resume on a chosen date (default: the date it would have had) | `POST …/:id/resume` |
| `adjustCadence` | Change the series rule forward from `effective_from` only | `POST …/:id/adjust-cadence` |
| `changeCompletionDate` | Change when a completed occurrence was done; After it's done also moves the computed next date its completion created (D-CSM-034); a Fixed schedule re-applies the late rule (D-CSM-036) | `PATCH …/occurrences/:occId` with `completed_on` |
| `undo` | Reverse the last command as a whole (D-CSM-029), for the person who logged it or someone who manages the item (PEOPLE-CARE-TEAM-R-053) | `POST …/:id/schedule/undo` |
| `projectSchedule` | Read-only projection with per-item certainty | Care-period projection |
| `explainGap` | Read-only schedule facts for CIM | `GET …/:id/schedule-explain` |
| `careTick` | Fixed-schedule slots, 3-day window, `paused_until` resume (D-CSM-031) | `server/scripts/care/care_tick.js` (host cron, every 15 min) |

Invariants (checked by a DB property test and `server/scripts/care/repair_occurrences.js --dry-run`):

| id | Invariant |
|----|-----------|
| INV-1 | Every active planned item has ≥ 1 open occurrence |
| INV-2 | At most one open `computed` occurrence per item, only when nothing else is open |
| INV-3 | Fixed-schedule open `schedule` slots = the D-CSM-023 set at the item's “now”, less the slots covered by recorded doses (D-CSM-042) |
| INV-4 | Completed or unplanned items have no open occurrences; paused items get no new ones |
| INV-5 | `next_due_date` = earliest open occurrence date (or null), written only by the sync |
| INV-6 | Commands hold the item row lock in one transaction |
| INV-7 | “Today” = the pet's home calendar day on every server path |
| INV-8 | No two open occurrences on the same (item, date, slot) (unique index, migration 047) |

---

## HTTP API (health entries)

All routes mount under `/api/health-entries` and `/backend/api/health-entries`. Calendar dates on the wire: `YYYY-MM-DD` ([calendar-dates.md](/docs/architecture/calendar-dates.md)).

### Routes

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/` (`?pet_id=`), `/:id` | — | Entry fields plus `open_occurrences[] { id, scheduled_date, scheduled_time, status, origin }` (`status`: `coming_up` \| `due` \| `overdue` \| `not_recorded`), `as_of { date, time, timezone }`, `estimated_next { date, basis }` (display only), `schedule_anchor_date`, `late_completion_choice`, `paused_until`, `paused_since`, `resume_default_date` (paused items) |
| GET | `/:id/occurrences` | Query: `status=open` (default) or `status=past`; optional `as_of` | Open or closed occurrence rows, with `origin` and `close_reason` |
| GET | `/:id/occurrences/:occId` | — | `{ occurrence (+ occurrence_status), entry { id, pet_id, name, care_family, recurrence_anchor, late_completion_choice, status, as_of }, last_action { type, occurrence_id } \| null, linked_weight? { value, unit } }`; 404 when not on that item |
| PATCH | `/:id/occurrences/:occId` | `{ completed_on }` alone, or `{ notes?, provider_contact_id?, provider_typed_name? }` | Completed occurrences only. `completed_on`: care command response plus `moved_next_id`, `next_unchanged` (D-CSM-034); 400 `invalid_completed_on` / `completed_on_in_future` / `completed_on_before_start` / `completed_on_with_other_fields`; 409 `occurrence_not_completed` |
| GET | `/:id/history` | — | Closed occurrences (completed, skipped), newest first, history wire fields (D-CSM-035) |
| POST | `/:id/occurrences/:occId/complete` | `{ completed_on?, notes?, next_choice?, remember_choice?, earlier_choice? }` | 200 `{ occurrence, next_due_date, entry, undo_token, next_choice_applied }` (D-CSM-026: no `next_choice` → remembered choice if it fits, otherwise `keep`; no `earlier_choice` → `keep`); **400 `next_choice_not_available`** when an explicit choice doesn't fit, nothing saved; **409 `occurrence_not_open`** |
| POST | `/:id/occurrences/:occId/skip` | `{ notes? }` | Same response shape as complete |
| POST | `/:id/occurrences` | `{ scheduled_date, scheduled_time? }` | New `planned` occurrence; `warnings[]` when another open date is within half an interval |
| POST | `/:id/occurrences/:occId/reschedule` | `{ scheduled_date, scope?: 'this' \| 'following', reason_code?, reason_note?, version?, preview_token?, closure_confirmation? }` | Validates per D-ACP-009 / D-CSM-027; ledger `rescheduled` or `schedule_scope_changed`; `warnings[]` for both scopes, `next_due_date`. With `?preview=true`, saves nothing and returns the preview (D-CSM-039) |
| POST | `/:id/occurrences/:occId/record` | `{ completed_on }` | Records a Not recorded slot as given |
| POST | `/:id/occurrences/resolve-stack` | `{ given: [ids], not_given: [ids] }` | Closes the listed stack slots |
| POST | `/:id/postpone` | `{ until: date \| null, reason: 'pause' \| 'absence' \| 'manual', absence_id? }` | Ledger `postponed`; 400 for a past date |
| POST | `/:id/resume` | `{ date?, reason_note? }` | `status = active`; without `date`, the default date (D-CSM-028); **no catch-up** |
| POST | `/:id/adjust-cadence` | `{ effective_from, frequency?, frequency_interval?, recurrence_anchor?, reason_note? }` | Series-forward rule change; ledger `cadence_adjusted`; past occurrences immutable |
| POST | `/:id/schedule/undo` | Optional `{ undo_token }` | Reverses the **latest** ledger command when `undo_token` is omitted; with `undo_token`, reverses that specific command (D-CSM-029) |
| GET | `/:id/schedule-explain` | Query: optional window | Structured schedule facts for CIM |

**Undo route parity (C3):** `POST …/schedule/undo` is canonical; per-occurrence undo uses the occurrence command surface (legacy `POST …/occurrences/:occId/undo` removed — see debt #1547). After a single completion they restore the same open occurrence. After a **multi-step** sequence (for example complete then reschedule the next date), `schedule/undo` without a token reverses only the **most recent** command (the reschedule), while per-occurrence undo targets the **completion** event for that occurrence id. Prefer `schedule/undo` with the `undo_token` from the command response in new clients.

**Compatibility routes (removed D-CSM-033; do not document as live endpoints):** formerly `POST /:id/mark-taken`, `POST /:id/occurrences/ensure-open`, `POST /:id/pause`, `POST /:id/occurrences/skip-missed`, `POST /:id/undo-complete`, and legacy `POST /:id/occurrences/:occId/undo` — use occurrence commands and `POST /:id/schedule/undo` instead. Pause: `POST /:id/postpone` with `until: null`.

`PUT /:id` does **not** write `next_due_date`; schedule edits are applied as commands (D-CSM-032).

**Item saves (D-CSM-038).** `GET /:id` and command responses carry `version` and `field_versions { name, notes, remind_days_before }` for people who manage the item; list reads and people who can only log do not get them.

- `PATCH /:id` takes `{ fields, field_versions }`. A field left out stays as it is; `notes: ""` or `null` clears the notes. Only the fields sent are checked: 409 `fields_changed` with `fields` naming the conflicts, or `version_required` when a field comes without its version. Completing care or moving a date in the meantime does not block it, and repeating a save that already went through succeeds. 400: `fields_required`, `unsupported_field`, `name_required`, `invalid_field`, `invalid_reminder`.
- `PUT /:id` needs `version`: 409 `version_required` without one, 409 `care_item_changed` when the item or its open dates changed since. The stored start date is always kept, whatever the request says.
- `PATCH /:id/settings` takes `{ fields, version, preview_token?, closure_confirmation? }` (D-CSM-041). `fields` holds any of `frequency`, `frequency_interval`, `recurrence_anchor`, `schedule_times`, `repeat_end_date`, `late_completion_choice`, `remind_days_before`, `care_family`, `care_setting`, `care_importance`, `dosage`, `care_blocks`, `provider_contact_id`, `provider_typed_name`, `health_issue_id`. `null` clears times, end date, late rule, provider and health issue. `version` is required and checked as for `PUT`. `?preview=true` saves nothing and answers as below. 400: `fields_required`, `unsupported_field`, `invalid_field`.
- Management commands accept an optional `version` with the same check.

**Changes that close care (D-CSM-037).** An edit, date move, postpone or resume that would leave no date to come is checked inside the same transaction, before anything is saved:

| Code | When |
|------|------|
| 403 `closure_owner_only` | The person may not close this care |
| 409 `closure_confirmation_required` | The owner has not agreed yet. The body carries `closure_confirmation`, valid for this proposal against this state; send the same request again with it |
| 409 `closure_no_longer_applies` | The change was confirmed, but no longer closes the care; review it again |

Care closed this way has no `undo_token` and `can_undo_last_action` is false. Completing or skipping the last date still finishes care as before, with Undo after a completion.

**Preview (D-CSM-039).** `POST …/reschedule?preview=true` and `PATCH /:id/settings?preview=true`, with the same body and access as the save. It runs the change inside the transaction, reads the result and rolls back. Paused care has no dates to show until it resumes.

| Field | Meaning |
|-------|---------|
| `previous_dates`, `dates` | Up to two dates, before and after; for a move, from the moved date on: `{ date, times[], estimated }`. `estimated` marks an After it's done date that depends on when care is done; it is never stored |
| `warnings` | The same codes as the move, for both scopes |
| `closes_care`, `can_close`, `closure_confirmation` | Whether the change would close the care at once, and what the owner sends back to agree (D-CSM-037) |
| `version`, `preview_token` | Send both with the save: 409 `care_item_changed` when the item changed since, 409 `preview_changed` when the effect would differ. Nothing is saved |

**Undo of a date move (D-CSM-040).** 409 `undo_unavailable`, with nothing changed, when newer care stands on the move.

**Held resume.** When `paused_until` is reached but resuming would close the care, the tick and the catch-up leave it paused, write no event, and reads carry `resume_held: true`. It clears when the owner changes the end date, resumes on another date or closes the care.

**Test clock:** in `development`, `test` and `ci` only, the header `X-Care-As-Of: <ISO local date-time>` replaces “now” for care reads and commands (ignored and logged on `uat` and `production`). See [care-item-evolution.md](./care-item-evolution.md) D-CIE-028.

Weight monitoring: use `POST /api/pets/:petId/care-rhythms/:entryId/occurrences/:occurrenceId/complete-weight` — generic occurrence `complete` returns `400` for `care_family = weight_monitoring` (requires a weight observation). Family → endpoint matrix: [care-item-evolution.md § Completion requirements](./care-item-evolution.md) (D-CIE-031).

**Removed (CSM-7):** `POST /:id/skip`, `POST /:id/unskip` — use occurrence skip APIs.

---

## Schedule types and defaults (D-CSM-020)

Applied on **create** when `recurrence_anchor` is omitted (`resolveRecurrenceAnchorForWrite` in `recurrenceAnchorDefaults.js`). The explicit choice always wins.

| Care family | Default | `recurrence_anchor` |
|-------------|---------|---------------------|
| `medication` | **Fixed schedule** | `from_due_date` |
| `vaccination`, `parasite_prevention`, `wellness_review`, `dental`, `weight_monitoring`, `grooming`, `nail_care`, `other` | **After it's done** | `from_completion` |

Several times of day require Fixed schedule (`times_require_fixed_schedule`).

### After it's done (`from_completion`)

Next date = **done date + interval** (month-end clamp, D-CSM-024). Late completions shift the rhythm, on purpose (D-CSM-002). While overdue, the item shows “Estimated next: today + interval” — display only (D-CSM-022).

### Fixed schedule (`from_due_date`)

Dates = `schedule_anchor_date + n × interval`, clamped, never chained. Missed slots stack for three days, then close as Not recorded (D-CSM-023).

#### New times after a recorded dose (D-CSM-042)

A dose is **recorded** when it was marked done or skipped. It counts for the date it was scheduled on in the series, whenever it was recorded. Extra dates a person planned do not count, and neither does a dose closed as Not recorded. “Now” is the pet's home wall clock; a time equal to now has already passed.

| Situation on a date with a recorded dose | New times on that date |
|------------------------------------------|------------------------|
| The new schedule is once a day | None: the new time starts on the next series date |
| As many doses recorded as the new schedule has times | None |
| A recorded dose's time is no longer in the schedule | That dose stands in for the nearest new time that nothing else holds, which is then not due |
| Any other new time | Due only when still to come |

Examples, twice daily at 08:00 and 20:00, 08:00 recorded at 08:05:

| Change | Saved at | Still due today |
|--------|----------|-----------------|
| 08:00 → 09:00 | 08:10 | 20:00 |
| 08:00 → 09:00, 20:00 → 21:00 | 10:00 | 21:00 |
| Add 14:00 | 08:10 | 14:00, 20:00 |
| Once a day at 20:00 | 08:10 | Nothing; 20:00 tomorrow |

A time that does not change is never replaced, and a dose still waiting from earlier in the day stays. A dose recorded early is treated the same way: an evening dose given in the morning and moved from 20:00 to 21:00 is not due again. With nothing recorded on the date, this rule does not apply. The same rule covers the preview, later catch-ups, the care tick and the away-plan and calendar projections.

`completion_timing` (`early` | `on_time` | `late`) is stored at write time on complete; it does not change the rules (D-CSM-002).

### Reschedule vs cadence change (D-CSM-006)

Moving one occurrence is **local** (`rescheduleOccurrence`). Changing the pattern going forward is **explicit** (`adjustCadence`). Never conflate.

### Schedule flexibility (D-ACP-006, read-only)

`resolveScheduleFlexibility(entry)` returns `{ flexibility, max_shift_days }` on every care-item read as `schedule_flexibility`. **Not persisted in v1** — derived from `care_family`, `care_source`, `recurrence_anchor`, and `frequency` (table-tested in `scheduleFlexibility.test.js`).

| `flexibility` | Planner | Manual reschedule |
|---------------|---------|-------------------|
| `fixed` | Never suggests a move | Allowed with non-blocking vet-schedule caution in `warnings[]` |
| `carer_task` | Counts as carer work only | Same as `fixed` for warnings |
| `earlier_only` | Earlier candidates only | Later moves return `earlier_only_later_move` warning |
| `flexible` | Full shift within `max_shift_days` | Gap / flexibility warnings only |

The Away Care Planner consumes flexibility strictly; guardians may still move dates from the care item (R-C4).

### Reschedule validation and cache sync (D-ACP-009)

`POST /:id/occurrences/:occId/reschedule` body: `{ scheduled_date, scope?, reason_code?, reason_note?, version?, preview_token? }`; preview first with `?preview=true` (D-CSM-039).

`validateReschedule` (repeating entries) returns **400** when:

- `scheduled_date` is in the past (calendar day)
- No-op (same date as the open occurrence)
- Beyond the next natural hop (`advanceByFrequency` from current open date)
- Before the last closed occurrence date (`completed_on` for `from_completion`, `scheduled_date` for `from_due_date`)

`once` entries: past date and no-op only.

Fixed schedule asks for the scope: **This date only** (default; the slot becomes `planned`; it cannot move past the next series date) or **This and following** (new `schedule_anchor_date`, open future `schedule` slots rebuilt). After it's done: the occurrence moves and becomes `planned` (D-CSM-027).

On success: occurrence row updates, ledger `rescheduled` event, **`health_entries.next_due_date` synced** from open occurrences, response `{ occurrence, warnings[], next_due_date }`. Accepting a planner suggestion uses `reason_code: away_planner` and re-validates on the server (BR-9). Undo via `POST …/schedule/undo` (R-C7).

---

## `health_history` retirement (D-CSM-003)

`health_history` is **retired for complete/skip purposes**:

- **CSM-7:** No new `health_history` rows on complete or skip; occurrence rows + `care_schedule_events` are authoritative.
- `GET /:id/history` reads closed occurrences (D-CSM-035); legacy rows are no longer read by care.
- The table is dropped by migration `*_drop_health_history` once the GDPR export reads occurrences (D-CSM-035).
- `POST /:id/undo-complete` and per-occurrence `undo` are **legacy** — replaced by `undoLastAction` (CSM-8).
- No backfill into `care_schedule_events` (pre-launch reset, care-next-occurrence-c1a7 §6.3).

---

## Data model (summary)

**Existing (retained):** `health_entries`, `health_occurrences`

**Additions (care occurrences, migration 083):**

- `health_occurrences`: `origin` (`schedule` | `computed` | `planned`), `close_reason` (`user` | `not_recorded` | `paused` | `covered` | `system`)
- `health_entries`: `schedule_anchor_date`, `late_completion_choice` (`keep` | `skip_next` | `shift_following` | null = keep), `paused_until`
- `care_schedule_events` types: `postponed`, `materialised`, `late_choice_applied`, `not_recorded_closed`, `schedule_scope_changed`

**Additions (CSM-1):**

- `health_entries`: `paused_since`, `schedule_policy_version`; `status` includes `paused`
- `health_occurrences`: `completion_timing` (`early` | `on_time` | `late`), stored at write time
- `care_schedule_events`: append-only ledger — `skipped`, `rescheduled`, `paused`, `resumed`, `cadence_adjusted`; tagged with `policy_version` (`1.0.0`)

---

## Domain interfaces

| Domain | Reads | Writes |
|--------|-------|--------|
| [care_context](./care-context.md) | `projectSchedule` (care-period projection) | — |
| [care_intelligence](./care-intelligence.md) | `explainGap` | — |
| [care_progression](./care-progression.md) | pause/resume events | — |
| `care_presentation` | recent schedule events | — |
| [care_entitlements](./care-entitlements.md) | primitive gates | — |

Care Through Change reschedule/pause **UI** (post–CC-4 tranche) is unblocked — the CSM-17 integration gate cleared on merge to `main` (D-CSM-008).

---

## Out of scope

- Care Item presentation strings and Care date screen layout ([care-item-evolution.md](./care-item-evolution.md)).
- Away planner resolution UX ([away-planning-carer-model.md](./away-planning-carer-model.md)).
- Notification copy and delivery timing.

## Still open

- GDPR export must read occurrences before `health_history` table drop (D-CSM-035).

## Acceptance criteria

Case matrix (AID = After it's done, FX = Fixed schedule). Agenda UX words: [care-item-evolution.md](./care-item-evolution.md) (D-CIE-024 … D-CIE-028).

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| AID-1 — When Monthly flea due 5 Jun, done 5 Jun then Next `computed` 5 Jul, same request | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-1 marking done creates the next date in the same request |
| AID-2 — When Not done; today 7 Jun then “Overdue · 5 Jun”; “Estimated next: 7 Jul” | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-2 overdue shows an estimated next date that moves with today |
| AID-3 — When Done on 6 Jun (recorded 7 Jun) then Next 6 Jul | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-3 / AID-4 done or skipped late count from the done date or today |
| AID-4 — When Skipped on 7 Jun then Next 7 Jul | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-3 / AID-4 done or skipped late count from the done date or today |
| AID-5 — When Done 20 May (16 days early of 30) then Confirmation; next 20 Jun | CARE-SCHEDULE-MANAGEMENT-R-001 | test: flutter_app/test/features/care_item/domain/done_decision_test.dart#AID-5 / DN-4 more than half an interval early asks to confirm; test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-5 done 16 days early sets next from the completion date |
| AID-6 — When Yearly wellness review due 1 Mar, done 15 Apr then Next 15 Apr next year | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#AID-6 yearly done late |
| AID-7 — When Daily dental chew, not done for 3 days then One Overdue occurrence (no stack) | CARE-SCHEDULE-MANAGEMENT-R-001 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AID-7 daily dental missed several days is one overdue row, not a stack; test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-7 daily dental not done for three days exposes one overdue occurrence |
| AID-8 — When “Twice a day, after it's done” then Rejected `times_require_fixed_schedule`; the form prevents it | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-8 several times of day need a fixed schedule |
| AID-9 — When Created with due date 200 days away then Open occurrence exists; Mark as done works | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#AID-9 a date 200 days away is a real occurrence that can be marked done early |
| AID-10 — When Overdue item shows “Estimated next” then Subtitle only; no row, action or reminder | CARE-SCHEDULE-MANAGEMENT-R-001 | test: flutter_app/test/features/care_item/presentation/detail/care_item_needs_attention_section_test.dart#AID-10 estimated next is subtitle only, not an actionable upcoming row |
| AID-11 — When Overdue item → Mark as done then “When was this done?” first; the answer is sent with the completion | CARE-SCHEDULE-MANAGEMENT-R-001 | test: flutter_app/test/features/care_item/domain/done_decision_test.dart#AID-11 / DN-3 After it's done overdue asks for the date; test: flutter_app/test/features/care_item/application/care_completion_service_test.dart#AID-11 / DN-3 sends the chosen date as a calendar day |
| FX-1 — When Twice daily 08:00/18:00, at 07:00 then Today's and tomorrow's slots exist; only today's are listed | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-1 twice daily stores today and tomorrow |
| FX-2 — When 08:00 not logged at 12:00 then “Overdue · 08:00” | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-2 / FX-3 overdue until the next dose, then not recorded |
| FX-3 — When 08:00 still not logged at 18:01 then 08:00 → Not recorded (stack); 18:00 Due | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-2 / FX-3 overdue until the next dose, then not recorded |
| FX-4 — When Mon, Tue not logged; today Wed then Stack of 4 (Review); Wed slots Due | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-4 / FX-5 the stack keeps three days, older doses close as not recorded |
| FX-5 — When On Fri, Mon's slots then Closed by the tick as `not_recorded` | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-4 / FX-5 the stack keeps three days, older doses close as not recorded |
| FX-6 — When Record a closed Not recorded dose from History then `completed`; nothing else changes; the tick leaves it | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-6 a closed not recorded dose can be recorded as given |
| FX-7 — When Weekly Mondays, done Wednesday then Next Monday; no prompt (gap shrank 2/7) | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-7 done two days late does not ask |
| FX-8 — When Weekly Mondays, done Saturday then Prompt: Keep Mon / Skip Mon / Move by 5 days | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-8 done on Saturday keeps the next date unless a choice is sent (D-CSM-026 v4) |
| FX-9 — When Monthly injection not logged then Stack of 1; next month's slot when due | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-9 monthly injection not logged keeps one overdue head and next month slot |
| FX-10 — When Record next dose early then Slot completed; dates unchanged; confirmation if more than half an interval early | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-10 completing the next dose early marks early timing without shifting other slots; test: flutter_app/test/features/care_item/domain/done_decision_test.dart#FX-10 / DN-5b due completes today; fixed overdue offers Change date
| FX-11 — When End date passes then No slots after it; the item finishes when nothing is open | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-11 repeat end date stops new slots and the item can finish |
| FX-12 — When Record earlier doses: one Given, one Not given then `completed` / `skipped` + `user`; History shows “Given” and “No… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#FX-12 record earlier doses: given and not given |
| FX-13 — When Twice-daily stack of 3 slots then “3 doses not recorded” (slots); other care: “3 not recorded” | CARE-SCHEDULE-MANAGEMENT-R-001 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#FX-13 / AG-7 a stack is one overdue row with its slot count (DN-1b); manual — medication-specific “doses” wording not differentiated in careStackCount l10n
| ME-1 — When FX monthly anchored 31 Jan then 28 Feb (29 leap), 31 Mar, 30 Apr, 31 May | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#ME-1 monthly anchored on 31 Jan counts from the anchor |
| ME-2 — When Every 6 months from 31 Aug then 28/29 Feb, 31 Aug | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#ME-2 every six months from 31 Aug |
| ME-3 — When Yearly from 29 Feb 2028 then 28 Feb 2029 … 29 Feb 2032 | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#ME-3 yearly from 29 Feb 2028 |
| ME-4 — When AID monthly done 31 Jan then 28 Feb; then from each completion | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#ME-4 after-it's-done monthly done 31 Jan |
| ME-5 — When FX “This and following” moved to 31 Oct then 30 Nov, 31 Dec | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#ME-5 this-and-following moved to 31 Oct |
| PL-1 — When Vaccine yearly AID: first dose 1 Jun, booster 1 Jul then 1 Jun done → next 1 Jul (no computed); booster done → 1 Ju… | CARE-SCHEDULE-MANAGEMENT-R-001 | bdd: care_booster.feature#PL-1 first dose then booster then yearly recurrence |
| PL-2 — When First dose done 20 Jun (due 1 Jun), booster 1 Jul waiting then Gap 11 < 15 → Keep / Skip / Move by 19 days | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PL-2 a late first dose keeps the booster unless a choice is sent (D-CSM-026 v4) |
| PL-3 — When Change date on the open computed 5 Jun → 20 Jun then Same occurrence, now `planned` | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PL-3 changing the computed date keeps one occurrence, now planned |
| PL-4 — When Plan another date 8 Jun while 5 Jun open then Warning; add anyway → two open | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PL-4 planning another date near an open one warns and adds it |
| PL-5 — When AID: mark the later 1 Jul done while 5 Jun is open then No `earlier_choice` → 5 Jun stays open; `complete` / `skip`… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PL-5 / OR-3 marking the later date first keeps the earlier one open unless a choice is sent |
| PL-6 — When Delete the only planned date then Rule creates the next; user confirms the date | CARE-SCHEDULE-MANAGEMENT-R-001 | manual — delete-only-planned-date flow is client-led confirm step; server PL-3/PL-5 cover planned occurrence rules
| PL-7 — When FX: plan an extra one-off dose then `planned`, independent of the series | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#PL-7 FX planned extra one-off dose is independent planned |
| PP-1 — When AID postpone 5 Jun → 20 Jun then Occurrence at 20 Jun (`planned`); done → next 20 Jul | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PP-1 postponing moves the date; done counts from the done date |
| PP-2 — When AID pause; resume 1 Aug then Hidden while paused; resume default 5 Aug; user picks 3 Aug | CARE-SCHEDULE-MANAGEMENT-R-001 | bdd: care_pause_resume.feature#PP-2 pause without end date then resume on the suggested date |
| PP-3 — When FX daily postpone until 10 Jun (today 5 Jun) then 6–9 Jun not created; stack stays; the tick resumes on 10 Jun | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#PP-3 postponing a fixed schedule pauses until the date, then the tick resumes it |
| PP-4 — When FX pause; resume 20 Jun then Default = first slot on or after now | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#PP-4 FX pause resume defaults to the first slot on or after now |
| PP-5 — When Absence 10–15 Jun: move after on AID flea due 12 Jun then Postpone until 16 Jun (`reason: absence`) | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PP-5 postpone with reason absence moves AID care until after the trip
| PP-6 — When Postpone to a past date then 400 | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PP-6 a past date is rejected |
| PP-7 — When Undo right after pause then Previous state | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PP-7 undo right after pause restores the item |
| PP-8 — When FX paused with 2 doses not recorded; 4 days pass then Not in the agenda; the tick closes old slots as `not_recorded… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#paused and ended items are left out; test: server/test/db/careOccurrences.fixed.integration.test.js#PP-8 paused FX with missed doses is hidden from open slots; tick closes old ones |
| LC-1 — When Remember “Skip the next date” then Applied automatically in the completion transaction; visible and resettable in A… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#LC-1 a remembered choice is applied without asking |
| LC-2 — When Nothing remembered, no choice sent then Keep; `next_choice_applied: keep` | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careItemContract.integration.test.js#complete matches CareCommandResponse with no choice sent, and a refused choice matches CareCommandError |
| LC-3 — When FX twice daily: 08:00 recorded at 15:00, 18:00 waiting then Gap 10 h → 3 h → the trigger fires; with no choice the … | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#LC-3 twice daily recorded at 15:00 with no choice keeps the 18:00 dose |
| LC-4 — When Sent with `next_choice: 'skip_next'` then One transaction: dose completed, 18:00 skipped; Undo reverses both | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#LC-4 skip next is undone as a whole |
| LC-5 — When Response lost; app retries then 409 `occurrence_not_open`; the app reloads the item | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#LC-5 completing a date twice answers 409 occurrence_not_open |
| UN-1 — When AID done → computed next → Undo then Reopen; computed next deleted | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#UN-1 undo reopens the date and removes the new computed date |
| UN-2 — When AID done → next changed (planned) → Undo then Reopen; planned kept | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#UN-2 a next date someone changed survives undo of the completion |
| UN-3 — When FX dose done → Undo then Reopen only | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#UN-3 FX dose done then undo reopens the slot only |
| UN-4 — When Done with “skip next” applied → Undo then Whole command reversed | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#LC-4 skip next is undone as a whole |
| UN-5 — When Delete a weigh-in's weight entry then Same as UN-1 | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/weightIntegrity.integration.test.js#L-12 DELETE linked weight returns reopened_occurrence |
| TS-1 — When FX → AID with 3 Not recorded + next scheduled then Confirm; all open `schedule` slots close as `not_recorded`; plan… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#TS-1 switching to after it's done closes the stack and computes from the last dose |
| TS-1b — When Same, with a `planned` date then The planned date is the only open occurrence; no computed date | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#TS-1b switching to after it's done keeps a planned date as the only open occurrence
| TS-2 — When AID → FX with a planned future date then Planned kept; anchor = open date; slots generated without duplicates | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#TS-2 switching to fixed schedule keeps a planned future date as anchor
| TS-3 — When FX weekly → every 2 weeks then Cadence “this and following” from today | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#TS-3 weekly fixed schedule cadence change with following scope rebuilds from today
| TS-4 — When a full save (`PUT`) changes the next date then Change date on the open occurrence | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#TS-4 editing the next date moves the open occurrence |
| AG-1 — When Only Anytime items today then Heading “Today's list”, no sub-groups | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-1 only anytime items → one group, no sub-headings |
| AG-2 — When Morning + Anytime then Two headings | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-2 morning and anytime → two headings |
| AG-3 — When Overdue items then First in Today | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG overdue first, then today by time group, due soon, upcoming |
| AG-4 — When Daily med after all doses done then Stays in Today as Done until the day ends; never in Due soon | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-4 daily med done today stays in Today, not Due soon or Upcoming |
| AG-5 — When Weekly item due in 3 / 20 days then Due soon / Upcoming (collapsed) | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-5 weekly due in 3 days is Due soon; 20 days is Upcoming |
| AG-6 — When Every-3-days item due tomorrow then Due soon | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-6 every-3-days due tomorrow is Due soon |
| AG-7 — When Stack of 3 then One row “3 doses not recorded” + Review | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#a stack is one overdue row with its count (DN-1b) |
| AG-8 — When Pet profile then Same groups, one pet | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-8 one pet agenda mirrors buildCareAgenda section buckets; test: flutter_app/test/features/pet_profile/presentation/widgets/pet_care_section/pet_care_section_test.dart#renders care_list Today and capped Upcoming |
| AG-9 — When Yearly vaccine in 200 days, reminder 7 days then Upcoming; no notification yet | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-9 yearly vaccine 200 days away is Upcoming; manual — push notification timing before remind window |
| AG-10 — When Nothing overdue or due today then “Nothing due today”, then Due soon / Upcoming | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG-10 no overdue or due today still lists Due soon and Upcoming |
| AG-11 — When Loading / error then Skeleton / Retry; no empty copy while loading | CARE-SCHEDULE-MANAGEMENT-R-012 | test: flutter_app/test/features/pet_profile/presentation/widgets/all_care/all_care_list_test.dart#AG-11 loading shows progress, not empty copy; manual — All care error Retry wiring not asserted in-widget |
| AB-1 — When AID done before a trip then The away plan lists it with its occurrence id | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/projectSchedule.test.js#AB-1 / materialised slots win over projected duplicates and expose occurrence_id
| AB-2 — When Plan a date inside the trip, looked after by Carol then The real occurrence carries the assignment | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/care/absence/plannedDatesInTrip.test.js#AB-2 enriches planned care in-trip with occurrence ids and looked_after_by
| AB-3 — When FX twice-daily med over a 7-day trip then One rhythm row; dates from the anchor; slots stored as days arrive | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/awayPlanPresentation.test.js#AB-3 collapses a twice-daily medication into one recurring_calendar row with both times
| AB-4 — When Trip dates change then Resolution “needs review” | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/care/absence/deriveResolutionState.test.js#returns needs_review when dates changed |
| CR-1 — When Tick overlaps itself then Advisory lock; no duplicates | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.catchupConcurrency.integration.test.js#CR-1 an overlapping tick skips the held advisory lock, then a later tick catches up once |
| CR-2 — When Tick late by 2 hours then The next command catches up first | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.catchupConcurrency.integration.test.js#CR-2 a command catches up a two-hour-late tick before applying its skip |
| CR-3 — When Pet timezone differs from server then Day boundaries per pet timezone | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.catchupConcurrency.integration.test.js#CR-3 one instant straddles the Tokyo/UTC calendar boundary for two pets |
| CR-4 — When Two carers complete the same slot then One 200, one 409 | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.catchupConcurrency.integration.test.js#CR-4 two authorized carers race for one dose: only one completion and one ledger event |
| CR-5 — When Two carers complete different stack slots then Both 200 | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.catchupConcurrency.integration.test.js#CR-5 concurrent completion of different stack slots commits both, with two ledger events |
| CR-6 — When Spring clock change, slot at 02:30 then Slot kept on its date; effective time 03:00; no duplicate | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/careSchedule/scheduleRules.test.js#CR-6 spring-forward 02:30 is due at the first real minute 03:00, not 03:30 |
| CR-7 — When Autumn clock change, tick runs twice in the repeated hour then No duplicate slots, no double closing | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.catchupConcurrency.integration.test.js#CR-7 two distinct UTC instants in Paris repeated 02:30 do not close twice or duplicate slots |
| OR-1 — When AID computed 5 Jun moved to 20 Jun (planned); the tick runs then Nothing created; one open occurrence | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#OR-1 tick does not add a computed row when the only open date is planned
| OR-2 — When FX with a planned extra; “This and following” rebuilds the series then Only `schedule` slots rebuilt; the planned e… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.fixed.integration.test.js#OR-2 following reschedule rebuilds schedule slots but keeps a planned extra dose
| OR-3 — When AID vaccine: first dose overdue, booster planned; booster done first then Asks about the earlier date (PL-5); no co… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.afterDone.integration.test.js#PL-5 / OR-3 marking the later date first keeps the earlier one open unless a choice is sent |
| OR-4 — When Any command sequence above then Property test: never zero open occurrences for an active planned item; never two co… | CARE-SCHEDULE-MANAGEMENT-R-001 | test: server/test/db/careOccurrences.property.integration.test.js#care occurrence invariants under random commands (OR-4) |
| COR-1 — When a dose is recorded on time and then corrected to a late date then The saved late rule moves the next date as if it had been recorded late | CARE-SCHEDULE-MANAGEMENT-R-017 | test: server/test/db/careOccurrences.lateRuleCorrection.integration.test.js#Skip next: a later date now skips the waiting date, and undo brings it back |
| COR-1b — When the repeat changed after a late completion and its date is then corrected then The newer schedule stays as it is | CARE-SCHEDULE-MANAGEMENT-R-017 | test: server/test/db/careOccurrences.lateRuleCorrection.integration.test.js#leaves the schedule alone after the repeat was changed |
| CLOSE-1a — When an edit, date move or resume would close the care then Only the owner can save it, after confirming that exact change; nothing is saved otherwise | CARE-SCHEDULE-MANAGEMENT-R-014 | test: server/test/db/careClosureGuard.integration.test.js |
| CLOSE-1b — When an edit, date move or resume would close the care then In the app: Only the owner can save it, after confirming that exact change; nothing is saved otherwise | CARE-SCHEDULE-MANAGEMENT-R-014 | test: flutter_app/test/features/care_item/presentation/sheets/closure_and_pause_sheets_test.dart |
| CLOSE-2a — When a pause ends after the end date then The care stays paused and the owner gets one prompt to change the end date or close it | CARE-SCHEDULE-MANAGEMENT-R-014 | test: server/test/db/careClosureGuard.integration.test.js |
| CLOSE-2b — When a pause ends after the end date then In the app: The care stays paused and the owner gets one prompt to change the end date or close it | CARE-SCHEDULE-MANAGEMENT-R-014 | test: flutter_app/test/features/care_item/presentation/detail/care_item_resume_held_test.dart |
| SAVE-1 — When a name or notes save meets a newer change then Only a conflict on the same field blocks it | CARE-SCHEDULE-MANAGEMENT-R-015 | test: server/test/db/careItemSaves.integration.test.js |
| SAVE-2a — When an old form is saved then Nothing changes and the person is offered a reload, keeping their draft until they choose it | CARE-SCHEDULE-MANAGEMENT-R-015 | test: server/test/db/careItemSaves.integration.test.js |
| SAVE-2b — When care changed elsewhere while an editor is open then In the app: Nothing is saved, the draft stays on top of the newest values, and the person decides again | CARE-SCHEDULE-MANAGEMENT-R-015 | test: flutter_app/test/features/experience/presentation/care_item/edit/more_details_editor_test.dart |
| MOVE-1a — When 6 Jan of a weekly fixed schedule moves to 8 Jan then **This date only** previews and saves 8 and 13 Jan; **This and following** 8 and 15 Jan | CARE-SCHEDULE-MANAGEMENT-R-016 | test: server/test/db/careDateMovePreview.integration.test.js |
| MOVE-1c — When a date with earlier open dates moves then The preview starts at that date, before and after | CARE-SCHEDULE-MANAGEMENT-R-016 | test: server/test/db/careDateMovePreview.integration.test.js |
| MOVE-1b — When a date is moved in the app then The dates and warnings of the chosen scope show before Save, and a failed or outdated preview cannot be saved | CARE-SCHEDULE-MANAGEMENT-R-016 | test: flutter_app/test/features/experience/presentation/care_item/edit/change_date_editor_test.dart |
| MOVE-2 — When a series move is undone after a later date was generated then The original series is back with no extra date; once care was recorded since, Undo is refused | CARE-SCHEDULE-MANAGEMENT-R-016 | test: server/test/db/careDateMovePreview.integration.test.js |
| SET-1a — When repeat, type, times or end date change then The preview gives the dates the save produces, and settings that were not sent keep their value | CARE-SCHEDULE-MANAGEMENT-R-018 | test: server/test/db/careSettingsEdit.integration.test.js |
| SET-1c — When times change on one-time care after a dose was recorded then That dose is not due again; only the remaining doses change | CARE-SCHEDULE-MANAGEMENT-R-018 | test: server/test/db/careSettingsEdit.integration.test.js |
| SET-1b — When a schedule setting changes in the app then Save waits for the newest preview, and an earlier answer is ignored | CARE-SCHEDULE-MANAGEMENT-R-018 | test: flutter_app/test/features/experience/presentation/care_item/edit/edit_schedule_editor_test.dart#a new cadence shows its dates before it can be saved |
| SET-2 — When the schedule type changes in the app then A step before saving states what happens to open dates; Back keeps the draft | CARE-SCHEDULE-MANAGEMENT-R-018 | test: flutter_app/test/features/experience/presentation/care_item/edit/edit_schedule_editor_test.dart#a type change is confirmed on its own step |
| SET-3 — When a settings change would close the care then The owner confirms on that same step; anyone else cannot save it | CARE-SCHEDULE-MANAGEMENT-R-014 | test: flutter_app/test/features/experience/presentation/care_item/edit/edit_schedule_editor_test.dart#the owner agrees before a change closes the care |
| RT-1 — When once a day, the dose is recorded and the time moves later then The new time starts the next date, and the tick does not bring today back | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#a later time does not make the recorded dose due again |
| RT-1b — When once a day has had its dose then A later catch-up or tick keeps the day complete | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#a later catch-up and the care tick do not bring the day back |
| RT-2 — When several times a day and the recorded dose moves to a later time then It is not due again | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#a recorded dose moved later is not due again |
| RT-2b — When a second time is added after the morning dose then It is due today | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#a time added after the morning dose applies today |
| RT-2c — When a time is added as the recorded one moves then Only the moved dose is left out | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#only the recorded dose is replaced when a time is added too |
| RT-2d — When the recorded time is removed then The doses still to give stay due | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#removing the recorded time keeps the doses still to give |
| RT-3 — When several times a day, a dose is recorded and another new time has passed then It is not due today | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#a new time already past is not due today, then or later |
| RT-3b — When a trip is projected after the change then No passed time appears on the recorded date | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/careSchedule/recordedDays.test.js#adds no passed time to a day with several doses |
| RT-3c — When a dose given early is moved to a later time then It is not due again that day | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#an evening dose given early and moved later is not due again |
| RT-4 — When every dose of the day is recorded and the times change then Nothing more is due that day | CARE-SCHEDULE-MANAGEMENT-R-019 | test: server/test/db/careRetimeRecordedDose.integration.test.js#a day with all its doses recorded gets no more |

## Decision log

| ID | Decision | Rationale | Status | Date | PR |
|----|----------|-----------|--------|------|----|
| D-CSM-001 | Recurrence anchor defaults by care family (amended by D-CSM-020) | Explicit choice wins on create | Live | 2026-09-15 | — |
| D-CSM-002 | `from_completion` drift is intentional; `completion_timing` informational | Guardian-paced rhythms | Live | 2026-09-15 | — |
| D-CSM-003 | `health_history` retired for complete/skip; no backfill | Occurrences + ledger authoritative | Live | 2026-09-15 | — |
| D-CSM-004 | Remove `anchor+1` pre-materialisation at create | Unified advanceSeries | Superseded by D-CSM-019 | 2026-09-15 | — |
| D-CSM-005 | Pause resume has no catch-up | Matches care progression | Live | 2026-09-15 | — |
| D-CSM-006 | Reschedule one occurrence vs `adjustCadence` series-forward | Never implicit rule change | Live | 2026-09-15 | — |
| D-CSM-007 | Demo/UAT seed exercises CSM edge cases | Parallel infra | Live | 2026-09-15 | — |
| D-CSM-008 | Care Through Change reschedule UI gated on CSM integration | Satisfied on main | Live | 2026-09-15 | — |
| D-CSM-018 | Intent-based `ensure-open` for open head | On-demand materialisation | Superseded by D-CSM-019 | 2026-09-28 | — |
| D-CSM-019 | Always ≥1 stored open occurrence; no T−1; `next_due_date` cache | Same-transaction create | Live | 2026-09-29 | — |
| D-CSM-020 | Fixed schedule vs After it's done; family defaults | Medication fixed; others after done | Live | 2026-09-29 | — |
| D-CSM-021 | Origins `schedule` / `computed` / `planned` + precedence rules | App never moves planned/schedule alone | Live | 2026-09-29 | — |
| D-CSM-022 | After-it's-done done/skip/overdue/estimated-next rules | Display-only estimated next | Live | 2026-09-29 | — |
| D-CSM-023 | Fixed-schedule slots, stack, not recorded window | Three-day stack close | Live | 2026-09-29 | — |
| D-CSM-024 | Month-end clamp from anchor or done date | No JS overflow dates | Live | 2026-09-29 | — |
| D-CSM-025 | Plan another date; booster pattern | Planned extras | Live | 2026-09-29 | — |
| D-CSM-026 | Late completion with waiting date; remembered choice; 400 not 409 | Revised 2026-10-01 | Live | 2026-10-01 | — |
| D-CSM-027 | Change date scopes this vs following | Re-anchors fixed series | Live | 2026-09-29 | — |
| D-CSM-028 | Postpone until unifies pause/absence/resume | No catch-up on resume | Live | 2026-09-29 | — |
| D-CSM-029 | Undo reverses whole command | Deletes computed next only if still computed | Live | 2026-09-29 | — |
| D-CSM-030 | Early completion with half-interval confirm | Any surface | Live | 2026-09-29 | — |
| D-CSM-031 | Care tick every 15 min + command catch-up first | Advisory lock per item | Live | 2026-09-29 | — |
| D-CSM-032 | Schedule edits via commands; `PUT` no `next_due_date` | Type switch rules documented | Live | 2026-09-29 | — |
| D-CSM-033 | One lock per command; write-path guard; compatibility routes temporary | 409 when not open | Live | 2026-09-29 | — |
| D-CSM-034 | PATCH `completed_on` on completed occurrence | Moves computed next when applicable | Live | 2026-10-01 | — |
| D-CSM-035 | History reads occurrences only; table drop pending GDPR export | Replaces `health_history` reads | Live | 2026-10-01 | — |
| D-CSM-036 | Changing `completed_on` re-applies the item's saved late rule to the next date | Recording late and correcting the date afterwards must give the same schedule, whoever logged it. Extends D-CSM-034 | Live | 2026-12-27 | #3243 |
| D-CSM-037 | Only the owner can close care through an edit or a date, after confirming; an automatic resume waits instead | Closing is permanent, so it must never be a side effect. Completing with **Move this and following**, or correcting a completion date, may still finish the care: that is logging, as today | Live | 2026-12-27 | #3243 |
| D-CSM-038 | Saves are checked against content versions, and full saves without one are refused | A stale form must not undo newer changes. Versions are digests of the current values, so there is no column to maintain. The server and web app ship together, so the check starts with the app version that sends it; a tab left open from before can still read and record care, and its full save asks the person to reload. There is no transition period | Live | 2026-12-27 | #3243 |
| D-CSM-039 | A preview runs the real command and rolls it back | The preview and the save cannot disagree, because they are the same code against the same state. The save repeats the preview's `version` and `preview_token`, so a changed effect is reviewed again instead of saved | Live | 2026-12-27 | #3243 |
| D-CSM-040 | Undo of a date move is refused once anything has been built on it | Putting a date back must not erase newer care. After a series move, any later action blocks Undo; after a single move, the date must still be open where it was moved to, and its old day still free. Dates the schedule generated by itself do not block: they are removed with the move. Narrows D-CSM-029 | Live | 2026-12-27 | #3243 |
| D-CSM-041 | Settings are saved as changes, on the same path as the full save | A request with only the changed settings cannot overwrite anything else, and clearing a value is explicit. Sharing one write path keeps the older full save and the editors in agreement. Care that stops repeating keeps its next date as a planned date, or its latest open date when nothing is coming up, instead of losing it | Live | 2026-12-27 | #3243 |
| D-CSM-042 | After a recorded dose, a changed time does not make a recorded dose due again: once-a-day care starts the next date, and with several times a day the other new times start at the next time after now | A recorded dose must not come due again, and a dose still to come today must not be lost. Owner decision. This matches one-time care. A date with all its doses recorded gets no more. Worked out from the rows of the date, so nothing new is stored and later catch-ups agree | Live | 2026-12-29 | #3263 |

## Related

| Kind | Link |
|------|------|
| Care Item UX | [care-item-evolution.md](./care-item-evolution.md) |
| API index | [api-reference.md](/docs/architecture/api-reference.md) |
| Calendar dates | [calendar-dates.md](/docs/architecture/calendar-dates.md) |
| Care tick ops | [care-tick.md](/docs/ops/care-tick.md) |
| BDD | `flutter_app/test/bdd/features/care_agenda.feature`, `care_booster.feature`, `care_pause_resume.feature` |


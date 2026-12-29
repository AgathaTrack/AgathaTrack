---
title: Calendar dates in Agatha Track
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-29
tags: [documentation]
---
# Calendar dates in Agatha Track

Some fields represent a **calendar day** (due date, date of birth, weight day,
health-issue start/end). Others represent an **instant in time** (`created_at`,
`marked_at`, notifications).

## Rules

| Kind | DB type | API wire format | Example fields |
|------|---------|-----------------|----------------|
| Calendar date | `DATE` | `YYYY-MM-DD` | see inventory below |
| Timestamp | `TIMESTAMPTZ` | ISO-8601 with timezone | `created_at`, `marked_at` |

**Do not** use `toISOString()` / `toIso8601String()` for calendar dates. A
PostgreSQL `DATE` read through node-pg becomes midnight UTC; serializing that
as `…T00:00:00.000Z` makes clients west of UTC display the **previous day**.

**Do not** store calendar dates in `TIMESTAMPTZ` columns. A `YYYY-MM-DD` insert
is interpreted in the session timezone; reading the instant back with UTC date
components shifts the day for users east of UTC. `next_due_date` is a `DATE`
column on the care item table (`011_next_due_date_to_date.sql` on
`health_entries`). The physical table was renamed to `care_items` in
`107_care_items_table_rename.sql`.

All Node DB connections set `TIME ZONE 'UTC'` on connect (`server/bin/server.js`).

## Calendar-date field inventory

### Personal pets (`pets`, care, weight)

Care uses physical tables `care_items` (schedule/item-level **calendar** dates) and
`care_occurrences` (per-dose slots). Compatibility views `health_entries` /
`health_occurrences` were dropped (`db/migrations/108_drop_health_entry_compat_views.sql`);
`health_history` was retired (`db/migrations/093_drop_health_history.sql`). Each
`care_occurrences` row still stores `health_entry_id`, which references `care_items.id`
(FK `health_occurrences_health_entry_id_fkey` in `db/schema/canonical.sql`). API and
Flutter layers keep "health entry" naming; ops SQL should use `care_*` table names.
Occurrence `status` (`pending`, `completed`, `skipped`, `not_recorded`) is not a calendar
field. Item `care_closed_reason` (`ended`, `stopped_by_user`) is item lifecycle only.

| Field | Table / entity | Flutter model / screen |
|-------|----------------|------------------------|
| `date_of_birth` | `pets` | `PetModel`, `pet_form_screen`, `pet_dob_section` |
| `home_timezone` | `pets` | IANA string on `PetModel` / pet profile (care "today"; not absence D24) |
| `neutered_date` | `pets` | `PetModel`, `pet_form_screen` |
| `start_date` | `care_items` | `HealthEntryModel`, health entry forms |
| `next_due_date` | `care_items` | `HealthEntryModel`, due-date pickers |
| `repeat_end_date` | `care_items` | `HealthEntryModel`, repeat-end picker |
| `schedule_anchor_date`, `paused_until`, `series_resumed_on` | `care_items` | CSM item anchors — see [care-schedule-management.md](../domains/pet_care/features/care-schedule-management.md) |
| `paused_since` | `care_items` | CSM pause cache — same doc |
| `completed_on` | `care_items` | Item-level completion date, primarily for one-off care (`HealthEntryModel`). May remain null when recurring care ends. Do not use this field alone to determine series closure. |
| `scheduled_date` | `care_occurrences` | Calendar day of the materialised dose slot (CSM) |
| `series_date` | `care_occurrences` | Series grouping date when it differs from `scheduled_date` (fixed-schedule stacks) |
| `completed_on` | `care_occurrences` | Calendar date on which an individual occurrence was completed |
| `from_date` / `to_date` / `effective_from` | `care_schedule_events` | CSM ledger — reschedule, pause, cadence events |
| `start_date` / `end_date` | `health_issues` | `HealthIssueModel`, health issues section |
| `date` | `weight_entries` | `WeightEntryModel`, weight tracking section |

### Organisation pets & events

| Field | Table / entity | Flutter model / screen |
|-------|----------------|------------------------|
| `date_of_birth` | `pets` (org-owned) | `organization_providers` → `Pet` |
| `from_date` | `family_events` | `FamilyEvent`, org family-event APIs |
| `to_date` | `family_events` | `FamilyEvent` (completed-on for foster/placement) |
| `due_date` / `completed_on` | `family_event_history` | server `pets.js` family-event mark-complete |

Org pets are created via `POST /api/pets` with `organization_id`; family events
via `POST /api/pets/:id/family-events`. Both paths normalize writes with
`normalizeCalendarDateInput`.

### Sharing (read-only calendar fields)

| Field | Route | Flutter |
|-------|-------|---------|
| `date_of_birth` | `sharing.js` shared pet view | `shared_pet_screen` (`parseCalendarDate`) |
| `start_date` / `next_due_date` | `sharing.js` health summary | n/a (display only) |

## Shared helpers

- **Flutter:** `flutter_app/lib/core/utils/calendar_date.dart`
  - `parseCalendarDate` — API → local `DateTime(y, m, d)`
  - `toCalendarDateString` — `DateTime` → `YYYY-MM-DD`
  - `calendarDateOnly` — normalize date-picker values
  - `formatCalendarDateDisplay` / `formatCalendarDateFull` / `formatCalendarDateCompact` / `formatCalendarDateChartAxis` — locale presentation (see table below)
- **Flutter care instants:** `flutter_app/lib/core/utils/care_instant_format.dart`
  - `formatHealthEntryStatusDate`, `formatCareRecordedCalendarDate`, `formatCarePresentationDateTime`
- **Node:** `server/lib/calendarDate.js`
  - `dateToIsoDate` — DB value → `YYYY-MM-DD` for JSON responses
  - `normalizeCalendarDateInput` — request body → `YYYY-MM-DD` for DB writes
  - `todayCalendarIso` — today's calendar date on the server
- **Care Context:** `resolvePlannedAbsenceTodayIso` (declarer account IANA TZ) is resolved **once per HTTP request** on absence list/create/patch and overlap helpers; away-plan readiness still uses each pet's `home_timezone` for schedule "today" when the caller does not pass an explicit `todayIso`.

## Date pickers

After `showDatePicker`, always normalize:

```dart
onChanged(calendarDateOnly(picked));
```

For user-facing calendar dates, display via the presentation formatters in
`calendar_date.dart` and `care_instant_format.dart` (never two-digit years in
UI). Pickers still show numeric day-first entry via
`formatCalendarDateDisplay`. Use `showCalendarDatePicker` (from
`calendar_date_picker.dart`) so manual entry in the picker matches that format;
it passes a day-first Material locale (`en_GB` / `fr_FR`) without changing app
language.

`calendarDateOnly` / `toCalendarDateString` convert UTC-flagged instants through
`toLocal()` before reading Y-M-D. On Flutter web, a picked calendar day can be
represented as a UTC `DateTime` (e.g. July 8 00:00 CEST → `…T22:00:00.000Z`);
reading UTC `.day` would shift the stored date back one day east of UTC.

## Presentation formatters (Flutter)

| Variant | API | Use |
|---------|-----|-----|
| Wire | `toCalendarDateString` | API `YYYY-MM-DD` only — never show in UI |
| Numeric | `formatCalendarDateDisplay` | Pickers, ranges, form preview |
| Full | `formatCalendarDateFull` | Profile facts, tooltips, PDF tables |
| Compact | `formatCalendarDateCompact` / `formatHealthEntryStatusDate` | Care due lines, history (year shown when not current year) |
| Chart axis | `formatCalendarDateChartAxis` | Weight charts and PDF sparkline axes |
| Date + time | `formatCarePresentationDateTime` | Recorded attribution, consent-style labels |

English maps to `en_GB` day-first order; French uses `fr_FR`. Month names follow the active locale.

## Tests

- `flutter_app/test/core/utils/calendar_date_test.dart`
- `flutter_app/test/core/utils/calendar_date_fields_test.dart` — inventory-driven regression for every calendar-date field in models (see field inventory above)
- `flutter_app/test/helpers/calendar_date_field_expectations.dart`
- `server/test/calendarDate.test.js`
- Model tests: `pet_model_test.dart`, `health_entry_model_test.dart`,
  `health_issue_model_test.dart`, `weight_entry_model_test.dart`,
  `family_event_test.dart`
- Route tests assert date-only JSON on read and `YYYY-MM-DD` params on write:
  `pets.test.js`, `healthEntries.test.js`, `healthIssues.test.js`,
  `weightEntries.test.js`

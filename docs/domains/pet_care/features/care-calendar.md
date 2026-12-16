---
title: Care calendar (read-only)
domain: pet_care
feature_id: care_calendar
status: active
related_prs: [2610]
related_bdd: []
last_updated: 2026-12-15
tags: [pet_care, care, calendar]
---

# Care calendar (read-only)

## Summary / scope

- **Owns:** Month grid of open/projected care beside the care agenda on the Pet Care dashboard and pet profile; `GET /api/pets/:petId/care-calendar`; server-side visibility and calendar DTO.
- **Does not own:** Agenda actions (D-CIE-025), away-plan JSON (`care-period-projection`), cross-pet routes, client-only absence filtering.
- **Depends on:** Schedule projection (`loadScheduleDataForProjection` + `projectSchedule`), occurrence status helpers, `HEALTH_VIEW`, pet home timezone + account timezone for window caps.

## Vocabulary

EN **Care calendar** / FR **Calendrier de soins** — read-only month view beside the agenda. Overdue and open care appear on their scheduled dates in the selected month (no strip).

## Requirements

| ID | Rule | Status |
|----|------|--------|
| CARE-CALENDAR-R-001 | Calendar grid is read-only and sits beside the agenda; the agenda stays the main action hub. Day-sheet rows may complete a materialised occurrence (R-022) | Live |
| CARE-CALENDAR-R-002 | `GET /api/pets/:petId/care-calendar` — legacy padded window ≤ 42 days with `starts_on ≥ account_today − 70`; month view (`view=month`) accepts one exact calendar month per request with no 70-day floor; `ends_on ≤ account_today + 366` for both | Live |
| CARE-CALENDAR-R-003 | Projection via `projectSchedule` path; statuses via `occurrenceDto` / `occurrenceStatus`; retain `uncertainties` for notices | Live |
| CARE-CALENDAR-R-004 | Materialised open rows may open Care date; projected rows informational only | Live |
| CARE-CALENDAR-R-005 | `HEALTH_VIEW` authorization; foster/org/view-only matrix same as health read | Live |
| CARE-CALENDAR-R-006 | Server excludes paused/ended series and done/skipped occurrences | Live |
| CARE-CALENDAR-R-007 | Month chrome uses account `users.timezone` (fallback UTC); wire dates in pet home TZ | Live |
| CARE-CALENDAR-R-008 | Month view places eligible open rows (including overdue) on `days[scheduled_date]`; legacy callers still receive `before_month` until migrated | Live |
| CARE-CALENDAR-R-024 | Dashboard shows one Agenda/Calendar switch below the Care section title; pet profile keeps a local switch; switching Agenda to Calendar opens the account current month | Live |
| CARE-CALENDAR-R-009 | Fixed-schedule stack: one day marker with count | Live |
| CARE-CALENDAR-R-010 | Multi-pet dashboard: parallel fetch concurrency 4; cancel on month change; per-pet error chip | Live |
| CARE-CALENDAR-R-011 | Empty/sparse month copy EN+FR + release-note expectation for after-it's-done sparsity | Live |
| CARE-CALENDAR-R-012 | Semantics ids `care_calendar_*` on web | Live |
| CARE-CALENDAR-R-017 | `planned_absence_overlays[]` on care-calendar for declarer, Full-access co-visible, and in-handover guest grants; clipped to request window. Guest-only overlays (viewer holds only an active guest grant, inside the handover) omit `title` and `declarer_display_name` and set `can_open_away_plan: false`; cancelled absences and revoked grants are never returned | Live |
| CARE-CALENDAR-R-018 | Overlay layer distinct from care badges; mixed days keep care tap / day-sheet behaviour | Live |
| CARE-CALENDAR-R-019 | Absence-only semantics via `careCalendarAbsenceOverlayDay`; overlay does not increment badge counts | Live |
| CARE-CALENDAR-R-020 | When `can_open_away_plan`, absence-only day opens pet away plan; mixed days remain informational | Live |
| CARE-CALENDAR-R-021 | Day-sheet rows use the agenda row skin (`CareActionRow` + shared `careOccurrenceStatusText` / `careOccurrenceStatusTreatment`): family icon, title, `pet · family · cadence` line, status pill. Status is the tapped day's occurrence, not the agenda's leading occurrence; the date is omitted when it is the pet's as-of day (same rule as the agenda) | Live |
| CARE-CALENDAR-R-022 | On the multi-item day sheet, materialised rows show a Done tick that runs the agenda completion flow on that occurrence (`CareCommandSource.careCalendar`, same `decideDone` decision as the agenda). A Done whose decision opens another screen (the item needs input, or the care item is the next step) closes the sheet first and opens that screen. Otherwise the calendar reloads after any outcome and the sheet closes only on success, so a failed Done keeps the sheet open. A day with one materialised item opens the Care date directly (R-004) and has no sheet or tick. Projected rows, and rows whose care item is not loaded, show no tick and no opens hint | Live |
| CARE-CALENDAR-R-023 | Each day item carries `recurrence` (`frequency`, `frequency_interval`, `repeat_end_date`) from its care item; additive to the wire | Live |

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| Given a carer with HEALTH_VIEW When they request a valid legacy 42-day window Then the API returns days[], before_month, notices, and as_of | CARE-CALENDAR-R-002 | test: server/test/careContext/careCalendarApi.test.js |
| Given `view=month` and an exact calendar month When requested Then overdue open rows appear in `days[]`, `before_month` is empty, and `account_today` is set | CARE-CALENDAR-R-002, CARE-CALENDAR-R-008 | test: server/test/care/mapCareCalendarResponse.test.js |
| Given a window > 42 inclusive days When requested Then 400 `care_calendar_window_span` | CARE-CALENDAR-R-002 | test: server/test/care/careCalendarWindow.test.js |
| Given dashboard pets excluding passed-away When Calendar tab is selected Then each pet loads via care-calendar with concurrency 4 | CARE-CALENDAR-R-010 | bdd: flutter_app/test/bdd/features/care_calendar.feature#Dashboard calendar tab |
| Given a materialised occurrence When user taps a single-item day Then Care date opens via `openOccurrenceScreen` | CARE-CALENDAR-R-004 | bdd: flutter_app/test/bdd/features/care_calendar.feature#Open Care date from calendar |
| Given after-it's-done sparse projection When future month has no dated slots Then empty-state copy explains sparsity | CARE-CALENDAR-R-011 | test: flutter_app/test/features/pet_care/calendar/care_calendar_empty_month_test.dart |
| Given an active planned absence including the pet When care-calendar is loaded for an overlapping window Then `planned_absence_overlays` lists the trip clipped to the window | CARE-CALENDAR-R-017 | test: server/test/careContext/careCalendarOverlay.test.js; server/test/db/careCalendarOverlay.integration.test.js (visibility matrix, real DB) |
| Given a declarer away window When the dashboard calendar tab shows an in-window day Then day semantics include away-plan window copy | CARE-CALENDAR-R-017 | test: e2e/playwright/tests/care.calendar.spec.ts#Planned absence overlay on calendar grid |
| Given `can_open_away_plan` on an absence-only day When the day is activated Then the app navigates to the pet away plan route | CARE-CALENDAR-R-020 | test: flutter_app/test/features/pet_care/calendar/care_calendar_absence_overlay_test.dart |
| Given absence-only grid days When overlay renders Then luggage marker + semantics; care badges unchanged on mixed days | CARE-CALENDAR-R-018 | test: flutter_app/test/features/pet_care/calendar/care_calendar_absence_overlay_test.dart |
| Given absence-only grid days When overlay renders Then semantics include away-plan window copy | CARE-CALENDAR-R-019 | test: flutter_app/test/features/pet_care/calendar/care_calendar_absence_overlay_test.dart |
| Given a multi-item day When the day sheet opens Then each materialised row shows the agenda skin with cadence and status, and a projected row has no Done tick | CARE-CALENDAR-R-021, CARE-CALENDAR-R-022 | test: flutter_app/test/features/pet_care/calendar/care_calendar_day_sheet_test.dart |
| Given a materialised row with a loaded schedule When Done is tapped Then the real completion flow runs as a one-tap completion with `careCalendar` and the sheet closes | CARE-CALENDAR-R-022 | test: flutter_app/test/features/pet_care/calendar/care_calendar_day_sheet_test.dart |
| Given a row whose family needs input When Done is tapped Then the sheet closes, the Care date opens, and nothing is completed | CARE-CALENDAR-R-022 | test: flutter_app/test/features/pet_care/calendar/care_calendar_day_sheet_test.dart |
| Given a row whose Done fails When the outcome arrives Then the sheet stays open with its retry context | CARE-CALENDAR-R-022 | test: flutter_app/test/features/pet_care/calendar/care_calendar_day_sheet_test.dart |
| Given a day item from the care-calendar wire When the client parses it Then `recurrence` is read as sent and an unrecognised `frequency` is kept as sent; the day sheet leaves the cadence out rather than showing one-time | CARE-CALENDAR-R-023 | test: flutter_app/test/features/pet_care/calendar/care_calendar_model_test.dart |
| Given a projected item with a cadence When `GET care-calendar` maps it Then the day item carries `recurrence`, defaulting to `once` with interval 1 and no end date | CARE-CALENDAR-R-023 | test: server/test/care/mapCareCalendarResponse.test.js |
## States & data

Wire shape (indicative):

```json
{
  "pet_id": "…",
  "as_of": { "date": "YYYY-MM-DD", "time": "HH:MM", "timezone": "IANA" },
  "starts_on": "YYYY-MM-DD",
  "ends_on": "YYYY-MM-DD",
  "projection_status": "complete|partially_indeterminate",
  "account_today": "YYYY-MM-DD",
  "before_month": { "items": [] },
  "days": [{ "date": "YYYY-MM-DD", "items": [] }],
  "notices": [{ "kind": "from_completion_chain", "health_entry_id": "…" }],
  "planned_absence_overlays": [{
    "absence_id": "…",
    "starts_on": "YYYY-MM-DD",
    "ends_on": "YYYY-MM-DD",
    "overlay_starts_on": "YYYY-MM-DD",
    "overlay_ends_on": "YYYY-MM-DD",
    "declarer_is_viewer": true,
    "can_open_away_plan": true,
    "title": "optional",
    "declarer_display_name": "optional"
  }]
}
```

Day `items[]` include `display_status` (`coming_up`|`due`|`overdue`|`not_recorded`), `source` (`materialised`|`projected`), `scheduled_date`, `scheduled_time`, care metadata, and `recurrence` `{ frequency, frequency_interval, repeat_end_date }` (R-023).

## UX surfaces

- Pet Care dashboard care block: screen-level Agenda | Calendar control below the Care title (D-CAL-001).
- Pet profile care section: same pattern, single pet.
- Day sheet bottom sheet for multi-item days (D-CAL-011). Rows use the agenda row skin (R-021); materialised rows have a Done tick (R-022).

## Out of scope (v1)

Cross-pet route; new GoRoute; `loadAwayPlanProjection` / away-plan JSON passthrough on this route; v1 forward estimator for `from_completion`; done/skipped on grid cells (Done is on the day sheet only, R-022).

## Release note (accepted product risk)

**EN:** The care calendar may show few future dates for after-it's-done care until you mark care done — use the agenda for what needs attention today.

**FR:** Le calendrier peut afficher peu de dates futures pour les soins « après réalisation » tant qu'un soin n'est pas marqué comme fait — l'ordre du jour reste la référence pour aujourd'hui.

## Decision log

| ID | Decision | Rationale | Status | Date | PR |
|----|----------|-----------|--------|------|-----|
| D-CAL-001 | Surfaces beside agenda; agenda unchanged | Owner v1 | Live | 2026-11-17 | — |
| D-CAL-002 | Dedicated `care-calendar` route and window rules | Distinct from away-plan | Live | 2026-11-17 | — |
| D-CAL-003 | `projectSchedule` + calendar mapper; uncertainties preserved | No `formatProjectionReadContract` | Live | 2026-11-17 | — |
| D-CAL-004 | Read-only; projected visually distinct | v1 | Live | 2026-11-17 | — |
| D-CAL-005 | Materialised → Care date; projected info only | D-CAL-011 | Live | 2026-11-17 | — |
| D-CAL-006 | `HEALTH_VIEW` authz | Foster/org view | Live | 2026-11-17 | — |
| D-CAL-007 | Server filter paused/ended; no done/skipped on grid | INV-4 spirit | Live | 2026-11-17 | — |
| D-CAL-008 | Account TZ chrome; pet-home wire dates | D-CIE-023 chain | Live | 2026-11-17 | — |
| D-CAL-009 | Stack: one marker + count | AG-7 | Live | 2026-11-17 | — |
| D-CAL-010 | v2 overlay #2418 | Tracked in #2418; not in v1 | Live | 2026-11-17 | — |
| D-CAL-011 | Day sheet + Care date rules | No list rows | Live | 2026-11-17 | — |
| D-CAL-012 | `before_month` strip | Overdue outside grid | Superseded by D-CAL-019 | 2026-11-17 | — |
| D-CAL-019 | Month view on scheduled dates; strip removed from Flutter; legacy API retains strip | Owner v2 calendar navigation | Live | 2026-12-15 | TBD |
| D-CAL-013 | Sparse `from_completion` + month notices | D-CAL-013 | Live | 2026-11-17 | — |
| D-CAL-014 | Merge pet A→Z; within day earliest instant first; cells upcoming-only | Dashboard merge | Live | 2026-11-17 | — |
| D-CAL-015 | Concurrency 4; cancel; per-pet chip | Dashboard | Live | 2026-11-17 | — |
| D-CAL-016 | Empty/sparse copy + release note | Product risk | Live | 2026-11-17 | — |
| D-CAL-017 | Day-sheet rows reuse the agenda row skin and offer Done on materialised occurrences; the grid itself stays read-only | Owner decision 2026-11-30 (mockup) supersedes the read-only sheet in D-CAL-011 | Live | 2026-11-30 | — |
| D-CAL-018 | Cadence travels on the wire (`recurrence`) instead of a client lookup; stack count is not shown on day cells because overdue items sit in `before_month`, not in days | Additive contract; the day sheet only holds non-overdue items | Live | 2026-11-30 | — |

## Related

| Kind | Link |
|------|------|
| BDD | `flutter_app/test/bdd/features/care_calendar.feature` |
| API | `docs/architecture/api-reference.md` § Care calendar |
| Agenda | [care-item-evolution.md](./care-item-evolution.md) D-CIE-025 |
| Issue | [#1539](https://github.com/AgathaTrack/AgathaTrack/issues/1539) |
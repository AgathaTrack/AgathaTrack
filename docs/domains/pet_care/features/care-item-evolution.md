---
title: Care Item — functional spec
owner: Product / Documentation
audience: both
domain: pet_care
feature_id: care_item
status: active
last_updated: 2026-12-29
related_prs: [1797, 1805, 1812, 1817, 2129, 2145, 2420, 2056, 1541, 2689, 3245]
---

# Care Item — functional spec

**Internal name:** Care Item · **Layer:** `care_presentation` (UX, copy, completion flows, absence resolutions on the item)

## Summary / scope

- **Owns:** Care Item detail and agenda presentation, occurrence status copy, Needs attention layout, context strip, completing care UX (including Care date screen), absence resolutions per item, providers and category blocks on the item, lifecycle copy (Pause, Closed). Item **Closed** lifecycle and **Closed care** list: [care-status-model.md](./care-status-model.md).
- **Does not own:** schedule commands, tick, or timing rules ([care-schedule-management.md](./care-schedule-management.md)); establishment ([care-progression.md](./care-progression.md)); absence invariants ([care-context.md](./care-context.md)).
- **Depends on:** People & Care Team ([people-care-team.md](../../people/features/people-care-team.md)); pet home timezone ([calendar-dates.md](/docs/architecture/calendar-dates.md)); CSM `as_of` and occurrence status on the wire (D-CIE-028).

Historical profile refactor and 2026-09-13 delivery plan text: [archive/care-item-model-delivery-plan-2026-09-13.md](../changes/archive/care-item-model-delivery-plan-2026-09-13.md). Superseded execute-plan [`pet-care-item-model`](../../../../.agents/plans/pet-care-item-model.md) — do not start new work from it.

## Requirements

| ID | Rule | Status |
|----|------|--------|
| CARE-ITEM-R-001 | App bar uses `careItemScreenTitle`; care name lives in the context strip (D-CIH-001 … D-CIH-014) | Live |
| CARE-ITEM-R-002 | At most one strip status chip: **Closed** or Paused (CARE-STATUS-MODEL-R-010; supersedes Finished/Archived chip) | Live |
| CARE-ITEM-R-003 | Agenda: Today (Overdue first), Due soon (7d), Upcoming collapsed (D-CIE-025) | Live |
| CARE-ITEM-R-004 | List rows: one trailing action; server confirms before row updates (D-CIE-026) | Live |
| CARE-ITEM-R-005 | Status words Coming up, Due, Overdue, Not recorded, Done, Skipped, Paused (D-CIE-024) | Live |
| CARE-ITEM-R-006 | Single **Done** rule on every surface; no `next_choice` on one tap (D-CIE-030) | Live |
| CARE-ITEM-R-007 | Care date screen per occurrence; open actions Mark as done / Skip / Change date (D-CIE-029, D-OCC-001 … D-OCC-017) | Live |
| CARE-ITEM-R-008 | Stack = two or more **started** open Fixed-schedule slots (D-CIE-034) | Live |
| CARE-ITEM-R-009 | Needs attention: attention group (started rows) then Coming up (max 3 + show more); **Select** mode for subset bulk, or Mark/Skip all when ≥2 started rows and not selecting; sticky bar and count labels at ≥2 **selected** started rows (FR-1 … FR-17) | In delivery |
| CARE-ITEM-R-010 | Row Mark done / Skip use `check_circle` / `skip_next`; per-row semantics name date/time (FR-7, FR-18 … FR-22) | In delivery |
| CARE-ITEM-R-011 | Reads and commands agree on open occurrences; PostgreSQL `DATE` parsed calendar-safe; catch-up visible on read or heal without user trap (remediation § below) | In delivery |
| CARE-ITEM-R-012 | Same-day multi-dose: dose selector when multiple pending on one calendar day; do not treat all pending as missed-dose review | Live |
| CARE-ITEM-R-013 | Mobile due preview: reversible completion in list position with Undo after date sheet (below mobile breakpoint only) | Live |
| CARE-ITEM-R-014 | Vet visits: `vet_visits` + `vet_visit_occurrence_links`; pet-scoped API under `/pets/{id}/vet-visits`; calendar dates on wire; UI deferred | Live |
| CARE-ITEM-R-015 | Completing a vet visit updates the visit row only — linked `health_occurrences` stay on their CSM status until explicitly completed | Live |
| CARE-ITEM-R-016 | Care date **four-block layout**: context (Block 1) → schedule/absence (Block 2) → completion (Block 3) → chronological previous/next (Block 4) | Live |
| CARE-ITEM-R-017 | Care date Block 1: pet rail + linked care name; dose line; strength/form for medication families; care name link replaces View care details | Live |
| CARE-ITEM-R-018 | Care date Block 2: Due row + icon reschedule/skip; read-only carer; absence in-block; Reopen when `canUndoHere` on closed rows | Live |
| CARE-ITEM-R-019 | Care date Block 3: inline **completion date** (default `min(due, as_of.date)`); scheduled time read-only; complete icon; no DN-3 sheet on leaf | Live |
| CARE-ITEM-R-020 | Care date Block 4: server `previous_occurrence` / `next_occurrence`; empty-state copy when none; replace-route navigation | Live |
| CARE-ITEM-R-021 | Persisted **completion time of day** on occurrences (display + API) | Planned |
| CARE-ITEM-R-022 | Care date footer for person-closed **Done** / **Skipped**: `Recorded {dd MMM yy} at {HH:mm} by {name}` (`marked_at`, `marked_by_name`); notes on a second line; hidden for open dates and system-closed Not recorded; `Unknown user` when name missing (CARE-ITEM-D-009). Coverage: `test: flutter_app/test/features/experience/presentation/care_item/occurrence/occurrence_recorded_attribution_line_test.dart`, `test: flutter_app/test/features/care_item/presentation/occurrence_screen_test.dart` | Live |
| CARE-ITEM-R-023 | History one-line pills (inline + pop-up): `dd MMM yy` / `HH:mm` due line; completed weigh-ins append `· {weight}` in the user's unit; status icons not words; close calendar date shown only when its day differs from the due day (semantics still announce the close day); **See history** only over inline cap; pop-up from `status=past` list with `linked_weight` on completed rows (CARE-ITEM-D-010). Coverage: `test: past_occurrence_history_pill_test.dart`, `test: pet_event_administration_history_dialog_test.dart`, `test: pet_event_past_occurrences_section_test.dart`, `test: server/test/db/weightFulfilment.integration.test.js#F-25` | Live |
| CARE-ITEM-R-024 | Multi-line care-item cards (**Today** + **Upcoming**, no Due soon): global **All care** (`/pc/events`); guardian **dashboard** (Today only); **pet profile** (Today + Upcoming capped at five cards); Care tab badge counts open Today slots (`care_list_*` semantics). [all-care-by-item delivery](../changes/all-care-by-item-delivery-plan.md) | In delivery |
| CARE-ITEM-R-025 | Global **All care**: multi-select pet chips synced to `?pet=` on the route; compact Care pet rail (D-CIE-066) shares the same query encoding below 600 px | In delivery |
| CARE-ITEM-R-026 | Paused item: Needs attention on the Care item view shows the paused banner only — no per-occurrence or bulk actions; Resume via the care item menu (D-CIE-043) | Live |
| CARE-ITEM-R-027 | Today card layout (D-CIE-051): line 1 shows the lead slot's date and time, in red when that slot is missed; line 2 shows the overdue and not-recorded counts as text ("1 overdue", "2 not recorded", "1 overdue · 3 not recorded") in red whenever a slot is missed; icon centred. Applies to All care, the guardian dashboard and the pet profile. Coverage: `test: flutter_app/test/features/pet_care/presentation/widgets/care_list/care_list_today_card_test.dart`, `test: flutter_app/test/features/care_item/domain/care_list_lead_line_test.dart` | Live |
| CARE-ITEM-R-029 | Compact Care actions dock (D-CIE-063, 02D #2979): with the Care-first flag on and viewport below 600 px, `careCompactDockSlotProvider` mounts `CareActionsDock` in the bottom safe area, replacing the compact Add footer. Collapsed: scope label, one-tap **New care**, expand. Expanded: **New care**, **Record weight**, and per-pet report share/print when `downloadReport` is allowed. **New care** alone sets `careOrigin=1` on the add route and binds `careOriginPendingProvider` to that path; save, cancel, system Back, and add-route dispose restore or clear without affecting other forms. Weight and report flows do not capture Care-origin return. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_actions_dock_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_origin_navigation_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_weight_picker_test.dart`, `test: flutter_app/test/features/experience/presentation/pet_profile/controllers/pet_report_*_test.dart` | Live |
| CARE-ITEM-R-028 | Compact Care list (D-CIE-056, D-CIE-058, D-CIE-059): below 600 px with the Care-first flag on, All care renders as the compact Care list with selector, contextual, dock and no-pets seams; one Filter trigger with removable active selections and reset; distinct load, retry, no-pets, no-active-plan, paused-only, all-clear and filtered-empty states. Flag off, or 600 px and above, keeps the existing list. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_seams_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_flag_width_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_filter_scope_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_states_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_all_parity_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_logic_test.dart` | Live |
| CARE-ITEM-R-030 | Compact Care pet rail: no All pets quick picker; implicit household (`CareScope.all()` with empty `listFilter`) shows every eligible card selected and the first tap selects only that pet; multi-select adds or removes one pet at a time, keeps an explicit full `listFilter` when every pet is selected via toggles so re-tap deselects only that pet (D-CIE-074), and clearing the last explicit selection returns to implicit household; Filter sits on the summary row (overdue · due today) and stacks below 360 px wide or with large text (D-CIE-072). Every selected card has a panel that opens the pet's profile (D-CIE-073). Species portrait fallbacks on cards unchanged. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail_scope_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_scope_contract_test.dart` | Live |
| CARE-ITEM-R-031 | Care list sections (All care and compact Care): Today, Suggested by Agatha, vet safeguards, Upcoming, Paused and Closed share one heading style on the page and one content width; headings that collapse have aligned chevrons and a full-width target at least 48 px high; the static Today heading stays compact so the first overdue row clears Add care (D-CIE-068). Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_section_alignment_test.dart`, `test: flutter_app/test/features/pet_care/presentation/widgets/care_surface/care_section_header_test.dart` | Live |
| CARE-ITEM-R-032 | **Delete care** is offered to the record owner on care that isn't closed; the server refuses everyone else, and any delete of closed care (PEOPLE-CARE-TEAM-R-053). It is in the Care details menu | Live |
| CARE-ITEM-R-033 | **Focused editors:** Edit schedule, More details and Manage documents replace the shared Edit form on Care details | Live |
| CARE-ITEM-R-034 | **Inline Details:** Edit details changes Name and Notes in the Details card with one partial save that rejects a conflicting field and ignores other changes | Live |

## Verdict

The Care Item becomes the place where a pet parent sees and acts on one part of a pet's ongoing care. The View puts what needs attention first. It answers, in order: which pet, what care, what needs doing now, how the schedule works, whether an absence affects it, who is involved, and what happened before.

| Concept | What it is | Today |
|---|---|---|
| Care item | The lasting definition of care for one pet | `care_items` |
| Occurrence | One scheduled or performed instance | `care_occurrences`, plus the `care_schedule_events` ledger |
| Contact | A person or organisation involved in care | People spec (replaces `vets`) |
| Absence | A period when normal care arrangements change | `planned_absences` |
| Absence resolution | What the user decided for one care item during one absence | New |

Four principles:

1. **Build on what works.** Care Schedule Management (CSM) keeps owning timing: recurrence, rollover, reschedule, pause, projection and flexibility. Requirements that describe existing behaviour are labelled **Preserve**. Where the care occurrences programme changed the timing itself (always a real next date, two schedule types, Postpone until), the row is labelled **Amends (timing)** and points to the CSM decision.
2. **Store decisions, work out statuses.** The app stores what a person decided. Whether something is reviewed, resolved or needs review is worked out when read, like readiness in Away Planning (D-AWAY-001/002) and "needs review" in People (D18).
3. **Calm by default.** Status answers "when?". Priority answers "how important?". The two signals never mix.
4. **Quick to complete, rich if wanted.** Marking care done never requires details, but it never guesses a date that changes the schedule.

## Decision log
| ID | Decision | Rationale | Status | Date | PR |
|---|---|---|---|
| D-CIE-001 | "Occurrence" is an internal word | The View never says "Current occurrence". Status and date speak for themselves: "Overdue · 11 Sep 2026" | Live | — | — |
| D-CIE-002 | One word for late, unresolved care: **Overdue** | "Missed" leaves the UI. Stored statuses stay `pending` / `completed` / `skipped`. There is no `cancelled`. D-CIE-024 adds **Not recorded** for Fixed-schedule doses whose next dose is already due | Live | — | — |
| D-CIE-003 | Timed care: Coming up until its time, **Due until the planned time, then Overdue** | Matches live `isOccurrenceMissed` / `isOccurrenceMissed` (server + client). Multi-dose days: each slot has its own status | Live | — | — |
| D-CIE-004 | Status describes the schedule and what has been logged, not medical safety | No wording implies that a late dose is safe or unsafe | Live | — | — |
| D-CIE-005 | Care uses the pet's home timezone | Occurrences, reminders, absence boundaries, "today" and status changes all use one timezone | Live | — | — |
| D-CIE-006 | Overdue looks the same at every priority | A small Overdue pill. Priority only changes ordering. Overdue items of every priority are listed and counted in Actions | Live | — | — |
| D-CIE-007 | Reminders never change status | "Remind me 7 days before" doesn't make care Due | Live | — | — |
| D-CIE-008 | The attention area can hold several occurrences | Twice-daily care shows today's doses, each with its own status and action | Live | — | — |
| D-CIE-009 | Completing overdue care asks when it was done | A correctness rule. For "after completion" schedules, that date sets every following date | Live | — | — |
| D-CIE-010 | History lists resolved past occurrences | Completed and skipped. An unresolved overdue occurrence stays in the attention area only | Live | — | — |
| D-CIE-011 | Three text scopes: Instructions, Notes, Absence note | No separate "default carer instructions" field. Instructions serve that purpose | Live | — | — |
| D-CIE-012 | Absence handling is resolved per care item, per absence | Amends D-AWAY-003 ("per-item assignment is out of scope") | Live | — | — |
| D-CIE-013 | Store the resolution, work out the status | No stored "plan needed", "confirmed" or "needs review" | Live | — | — |
| D-CIE-014 | No permanent carer on a care item | The pet's carer on the absence is the suggested "who". One occurrence can name someone else (People D10) | Live | — | — |
| D-CIE-015 | Schedule flexibility stays worked out, not stored | D-ACP-006 unchanged. A per-item override stays deferred | Live | — | — |
| D-CIE-016 | A provider is a contact, or a typed name for now | Typed names have limits (see Providers). Contacts remain the normal path | Live | — | — |
| D-CIE-017 | Occurrence actions and care item actions live in separate menus | Makes "this time only" vs "the schedule" visible in the layout. Occurrence menu: Skip, Postpone, Plan another date, Add note, Looked after by. Care item menu: Edit, Pause or Resume, Archive or Restore, Delete. List rows carry one action only (D-CIE-026) | Live | — | — |
| D-CIE-018 | Lifecycle: Active, Paused, Finished, Archived, Deleted | "Close event" and "Reopen event" are retired. Pause and "pause until" are **Postpone until**; Resume asks the date, pre-filled with the date it would have had | Live | — | — |
| D-CIE-019 | Category fields are built from shared blocks | Categories choose blocks. Route or method is optional where useful | Live | — | — |
| D-CIE-020 | Historical facts don't change when defaults change | Occurrences keep the provider, dose and people recorded at the time | Live | — | — |
| D-CIE-021 | Reminder delivery is a separate track | It can start early and doesn't block the redesign | Live | — | — |
| D-CIE-022 | Out of scope: cost, vaccination courses, stock and refills | See Out of scope | Live | — | — |
| D-CIE-024 | Status words: Coming up, Due, Overdue, **Not recorded**, Done, Skipped, Paused | Not recorded = a Fixed-schedule dose still open when the next dose is due. Neutral info styling, not error: it assumes the care was given and only the record is missing. See Occurrence status | Live | — | — |
| D-CIE-025 | One agenda: **Today** (Overdue first), **Due soon** (7 days), **Upcoming** (collapsed) | Same component on the dashboard (all pets) and the pet profile (one pet). See Agenda | Live | — | — |
| D-CIE-026 | One row, one action | Rows show name, status and date, and one trailing action: **Mark as done**, or **Review** for doses not recorded. Other actions are on the Care Item view. The row changes only after the server confirms | Live | — | — |
| D-CIE-027 | Create and Edit: main fields first, **Advanced settings** collapsed | Plan something shows only **Due date**; Record something shows only **Completed on**. Advanced settings: Where, Priority, Schedule type, If done after the due date, Provider, Documents. See Edit | Live | — | — |
| D-CIE-028 | The server supplies "today" | Responses carry `as_of` and a status per open occurrence, in the pet's home timezone. The app refreshes on resume, every 15 minutes while care is on screen, and when the pet's day changes | Live | — | — |
| D-CIE-029 | One **Care date screen** per occurrence, for every status | Agenda rows open the Care date route (`OccurrenceScreen`). Context tile links to Care details. Open: completion date, **Mark as done**, **Skip**, **Reschedule** (`changeDate`, this date only). Done / Skipped: status pill uses **Done** / **Skipped** (not action verbs). Completed: editable completion date (D-CSM-034), Undo when `canUndoHere`. Server: `GET /:id/occurrences/:occId`. See § Care date screen | Live | — | — |
| D-CIE-036 | Care date **module layout** (identity → This date → Away → Next open) | `ExperienceShellScaffold` + `CareItemDetailCanvas`. **View care details** (`occurrence_open_care_details`) only path to Care details from identity; left column not tappable. Open actions in **This date** module (`occurrence_reschedule` there only). **Next open date** when `nextOpenOccurrenceAfter` finds a successor. After Mark as done / Skip / Reschedule success, route stays open and reloads (`onChanged`). Semantics: `occurrence_identity_card`, `occurrence_next_open`. See § Care date screen | Superseded by D-CIE-037 | 2026-10-08 | #1797 |
| D-CIE-037 | Care date is the **canonical leaf** for one occurrence | Per-date APIs always target `occurrenceId`. Care item **Needs attention** rows and bulk Mark/Skip are shortcuts; bulk resolves N occurrences. Open schedule actions (**Change date**, **Skip**) live on the identity card; completion (**Mark as done**) in the Complete module. After-done overdue on non-fixed schedules uses the completion-date sheet (DN-3), not an inline picker | Live | 2026-10-08 | #1812, #1817 |
| D-CIE-035 | Agenda and away-plan **list rows** open **Care details** only | Dashboard, All care, pet profile care, pet All care, and away-plan planned-care rows use `petEventView` — never the Care date route on row tap. Per-date work uses Care item **Needs attention** rows or trailing **Mark as done** / **Review** (D-CIE-030). Retires list-row navigation to Care date from D-CIE-029; Care date screen definition in D-CIE-029 and § Care date screen still applies when opened from Care item or commands | Live | — | — |
| D-CIE-030 | **Done** follows one rule on every surface | A stack, an earlier open After-it's-done date, or a required input opens a screen and saves nothing; an overdue After-it's-done date asks "When was this done?"; more than half an interval early asks to confirm; anything else completes today in one request. The app never sends `next_choice` on one tap | Live | — | — |
| D-CIE-031 | Completion requirements per family, **required inputs only** | Today only weight monitoring (a weight above 0, sent to `complete-weight`) | Live | — | #1541 |
| D-CIE-032 | Copy: no "dose" | Buttons say **Done** where appropriate. **Care date** open actions use **Mark as done** (care name on context tile only). List rows and other surfaces may still use care name in copy where D-CIE-026 requires. Confirmation "{name} done" | Live | — | — |
| D-CIE-033 | Calendar: read-only projection, deferred | Stored occurrences plus estimated dates; estimates carry no actions. Out of scope for the care occurrences programme | Superseded by D-CAL-001 | — | #1539 |
| D-CIE-034 | **Stack** = two or more open slots of one Fixed-schedule item that have **started** | Overdue, not recorded, or due with their time reached; a slot without a time has started from the beginning of its day. Coming-up slots and slots later today never count | Live | — | — |
| D-CIE-038 | Open-occurrence list order: **closest to present first** | **Started** rows (overdue, not recorded, due-now): latest scheduled instant first. **Upcoming** rows (later today, future dates): earliest instant first. Same rule on agenda overdue vs due-soon/upcoming rows and on health-tracking zone lists | Live | 2026-10-09 | — |
| D-CIE-023 | Pet **home timezone** on `pets.home_timezone` (IANA) | Default at create: owner account TZ when People P4 exists, else `X-Client-Timezone` once, else `UTC`. Editable on pet profile. Care "today" and timed Overdue use this zone. **Absence guest access** keeps People **D24** (creator account TZ on the absence) — two fields, two jobs. Fallback chain: pet → owner account TZ → `UTC` | Live | — | — |
| D-CIH-001 | App bar: **`careItemScreenTitle`** | Care details / Détail du soin — not item name | Live | — | — |
| D-CIH-002 | Care item **name** in context strip (max two lines) | — | Live | — | — |
| D-CIH-003 | Pet chip → `openPetDetail` with `returnTo` | — | Live | — | — |
| D-CIH-004 | `CareItemPetContextTile` — photo helper only; do not change `UnifiedPetTile` / `PetCard` | — | Live | — | — |
| D-CIH-005 | Pet name always visible; species optional on chip | — | Live | — | — |
| D-CIH-006 | Category icon decorative; family in care-name header semantics | — | Live | — | — |
| D-CIH-007 | Strip: at most one status chip; Needs attention owns dates/actions | — | Live | — | — |
| D-CIH-008 | Strip scrolls away (not sticky) | — | Live | — | — |
| D-CIH-009 | App bar title is not "Care routine" | — | Live | — | — |
| D-CIH-010 | Pet chip: button semantics; label = pet name | — | Live | — | — |
| D-CIH-011 | `Semantics(header: true)` on care name `Text` only | — | Live | — | — |
| D-CIH-012 | `CareItemContextStrip` in dedicated file; detail body ≤500 lines | — | Live | — | — |
| D-CIH-013 | Chip priority Finished > Paused; no Archived until `closed_reason` | — | Live | — | — |
| D-CIH-014 | Strip title typography vs shell `screenTitle` at 600 px breakpoint | Independent of 900 px two-column breakpoint | Live | — | — |
| D-BULK-001 | Started group heading stays **Needs attention** | Row pills show Overdue / Not recorded / Due | Live | — | — |
| D-BULK-002 | One started row: row controls only; no bulk block (FR-12a) | Plan another date moves to app-bar ⋯ | Live | — | — |
| D-BULK-003 | `CareMarkDoneButton` shared round `check_circle` everywhere | — | Live | — | — |
| D-BULK-006 | List-row **Mark done** is outlined `check_circle_outline` | 48×48 touch target on Today and Upcoming cards; filled plum remains for full-width Care item primaries (UI/UX §12 #2834 P2). Coverage: `test: flutter_app/test/core/widgets/care_mark_done_button_test.dart` | Live | 2026-12-01 | #2834 P2 |
| D-BULK-004 | Coming up cap **3** rows then "Show {n} more" | — | Live | — | — |
| D-BULK-005 | Bulk Mark/Skip success with undo uses shared undo snackbar (5 s, close control, `snackBarSurface`) | Same helper as single Done (regression guard after #1671) | Live | 2026-10-08 | — |
| D-CIE-039 | Vet visit completion is not bulk occurrence completion | Visit records group care done at the clinic; each occurrence still uses CSM Mark as done / Skip (AC-FB-02) | Live | 2026-10-13 | PR-14 |
| D-CIE-040 | History has no inline Unmark done | Past-occurrence rows in Care item History open the occurrence record; undo Done and other edits happen there, not via list shortcuts | Live | 2026-11-03 | — |
| D-CIE-041 | Documents on Care item view | Own **Documents** module directly above **History** (mobile and web main column). Hidden when the entry has no attachments; while loading, the section shows the strip progress indicator. Closed care: same muted styling as other modules. History lists only resolved past occurrences plus **See history**; shows **No history yet** when none qualify. Supersedes placing documents under History / future Details placement (line §Details). | Live | 2026-11-07 | — |
| D-CIE-042 | History refreshes after care commands | After a successful Done, Skip, or Undo (including snackbar undo), the Care item **History** module and other detail occurrence surfaces reflect server state without leaving the screen or reloading the page. Shared `careDataChangedProvider` invalidates past/open occurrence caches. | Live | 2026-11-08 | — |
| D-CIE-043 | Paused hides occurrence actions on the Care item view | While an item is paused, per-occurrence Mark as done, Skip, Change date and bulk skip are not offered on the Care item view; acting on occurrences happens after Resume (care item menu, D-CSM-028). Per-occurrence controls live only on `CareItemNeedsAttentionSection` when the item is active with a server schedule (`as_of` on list reads). | Live | 2026-11-08 | — |
| D-CIE-044 | Care item view fallback is read-only, no occurrence rows | `CareItemDatesSection` renders only when `CareItemNeedsAttentionSection` cannot: the paused banner (D-CIE-043), or the read-only legacy summary when an active entry lacks `as_of`. No occurrence rows, no actions, no retry. The server emits `as_of` on every care-item read and command response (`careItemReadAdditions`), so active items always reach `CareItemNeedsAttentionSection`; the former zoned rows were dead UI. | Live | 2026-11-16 | — |
| D-CIE-045 | **Persistence names stay `health_*`; product says Care Item** | PostgreSQL tables `health_entries` and `health_occurrences` are the authoritative store for a Care Item and its scheduled occurrences. **Wire/API/GDPR names stay `health_*` indefinitely** (`/api/health-entries`, `health_entry_id`, export keys) unless a **separate** breaking-API programme is approved. Optional deferred work ([#2405](https://github.com/AgathaTrack/AgathaTrack/issues/2405)) is **physical table rename only** — it must not change HTTP paths, DTOs or export keys. DEBT-D-RENAME closed Option B ([#1542](https://github.com/AgathaTrack/AgathaTrack/issues/1542)); do not rename tables opportunistically in other PRs. | Superseded by D-CIE-048 | 2026-11-17 | D-CIE-048 |
| D-CIE-048 | **Physical `care_items` / `care_occurrences` (DEBT-D-RENAME)** | Deploy 1 ([#2405](https://github.com/AgathaTrack/AgathaTrack/issues/2405)): `107_care_items_table_rename.sql` renames physical tables to `care_items` and `care_occurrences` and exposes compatibility **views** `health_entries` / `health_occurrences` so legacy server SQL and rolling deploy coexist. Deploy 2 (pending): cut server SQL to physical names and drop views. HTTP paths, DTOs, and GDPR **export keys** remain `health_*`. Erasure map tracks **physical** table names. | Superseded by D-CIE-049 | 2026-11-25 | #2611 |
| D-CIE-049 | **DEBT-D-RENAME Deploy 2** | `108_drop_health_entry_compat_views.sql` drops compatibility views; all server SQL targets physical `care_items` / `care_occurrences`. Wire/API/GDPR export keys unchanged (`health_*`). Closes Deploy 2 ([#2405](https://github.com/AgathaTrack/AgathaTrack/issues/2405)). | Live | 2026-11-25 | #2630 |
| D-CIE-046 | Planned vet **completion** health-issue + re-plan prompt | **Not on `CareCompletionFlow`.** Unplanned vet **save** still prompts via the health entry form (§10.1). After marking a planned vet occurrence done on Care Item, no health-issue sheet runs until a future wire-up issue. Orphan health_tracking implementation removed ([#2335](https://github.com/AgathaTrack/AgathaTrack/issues/2335)). Product delivery for completion prompt: **Planned**. | Superseded by D-CIE-050 | 2026-11-17 | D-CIE-050 |
| D-CIE-047 | Planned vet completion prompt — delivery issue | Completion-path health-issue + re-plan prompt for planned vet is **not shipped**; delivery tracked in [#2419](https://github.com/AgathaTrack/AgathaTrack/issues/2419). | Superseded by D-CIE-050 | 2026-11-17 | D-CIE-050 |
| D-CIE-050 | Planned vet **completion** prompt on `CareCompletionFlow` | After server-confirmed **Done**, eligible items (`care_setting=vet`, `care_planning=planned`, no `health_issue_id`) show the §10.2 sheet (add, link, no, plan next visit). Unplanned vet save unchanged (§10.1). v1 gate: vet setting only ([#2419](https://github.com/AgathaTrack/AgathaTrack/issues/2419)). | Live | 2026-11-27 | #2419 |
| D-CIE-051 | Status tints use paired foreground tokens; Care nav badge is contextual | `status*OnTint` in `app_color_tokens.dart` for WCAG AA on `*Light` fills. Primary nav badge counts due-today plus overdue Today slots (`careActionsAttentionCountProvider`); plum-on-white badge with `careNavAttentionBadgeSemantics`, not error red, because the count is not overdue-only. Coverage: `test: flutter_app/test/core/theme/app_color_tokens_contrast_test.dart` | Live | 2026-12-01 | #2833 P2 |
| D-CIE-051 | **Today card** shows the last due date on its title line, and the missed status as text | Line 1: the name, then the date and time of the lead slot: the most recent started slot (overdue, not recorded, or due with its time reached), or the next slot later today when nothing has started. Red text, no pill, when the lead slot is overdue or not recorded. Line 2: the subtitle, then the missed text in red: overdue and not-recorded counts by live status, so a due-today slot is never counted as missed. Status is always text, not colour alone. The family icon is centred on the text block. Applies to Today cards on All care, the dashboard and the pet profile; agenda rows and the Care item view keep the Overdue pill (D-CIE-006) | Live | 2026-11-30 | — |
| D-CIE-052 | Care list rows: compliant missed text and gated Mark done (UI/UX §12) | Today missed date/time and line-2 counts use `statusDangerOnTint`. Trailing **Mark done** on Today and Upcoming list cards only when `careOccurrenceIsMarkDoneEligible` (overdue, not recorded, due-now) — not **Coming up**. Coverage: `test: flutter_app/test/features/pet_care/presentation/widgets/care_list/care_list_today_card_test.dart`, `test: flutter_app/test/features/pet_care/presentation/widgets/care_list/care_list_upcoming_card_test.dart`, `test: flutter_app/test/features/care_item/domain/care_list_ordering_test.dart` | Live | 2026-12-01 | #2834 P2 |
| D-CIE-053 | Care attention counts occurrences; a stack counts once | Attention on the Care nav badge, the All summary and the selected-pet summary is one unit per open **Today** occurrence: overdue and not-recorded slots fall in the overdue bucket, due and later-today slots in the due-today bucket, at every width. A Fixed-schedule stack (D-CIE-034) is one unit, overdue when any grouped slot is overdue or not recorded, otherwise due today. Future-day, completed and skipped occurrences do not count. Muted pets are omitted from All and the nav badge; each distinct muted pet with nonzero attention is counted once as omitted, and a zero total with omitted attention is not all-clear. The selected-pet summary is unfiltered by list filters and mute. This supersedes the per-item badge count described in D-CIE-051. The badge keeps its styling and semantics; rail, sidebar and legacy bottom nav show the same household total. Contract: `screens/pet_care/contracts/care_attention_contract.dart`, rules in `care_item/domain/care_attention_units.dart`. Coverage: `test: flutter_app/test/features/care_item/domain/care_attention_units_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_attention_contract_test.dart` | Live | 2026-12-11 | #2974 (01A) |
| D-CIE-055 | Care attention advances with the clock and refetches like the Care list | The attention snapshot (`contracts/care_attention_providers.dart`) reads a one-minute clock (`contracts/care_attention_clock.dart`). It refetches health entries after 15 minutes since the read, or when the pet-home day rolls over, using the same midnight rule as the Care list (`careReadCrossedPetHomeMidnight`, shared with `CareListCollection`). The clock is a `Notifier` driven by a one-minute `Timer`, cancelled on dispose. The attention providers are `autoDispose`, so the clock stops when nothing watches the badge or snapshot. The clock skips a due tick while a refresh is in flight, and the Care list timer joins the in-flight refresh (`HealthEntriesNotifier.refreshInFlight`), so the two never start overlapping fetches. Direct overlapping `refresh()` calls keep newest-wins. Care mutations refetch through the existing invalidation. Badge styling and semantics are unchanged. Passed-away pets are excluded from household attention. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_attention_clock_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_attention_refresh_test.dart` (refetch thresholds, autoDispose lifecycle), `test: flutter_app/test/features/health_tracking/presentation/providers/health_entries_refresh_in_flight_test.dart` (in-flight refresh is joined, not duplicated), `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_attention_snapshot_test.dart` (loading and unavailable inputs never resolve to clear; muted and passed-away pets) | Live | 2026-12-11 | #2974 (01A) |
| D-CIE-054 | Compact per-pet status precedence (contract; surfaces land later) | Per-pet status uses unfiltered care and ignores list filters and mute. Precedence: overdue (including open Not recorded), then due today, then up to date (an active plan with nothing due), then paused only (paused care and no active plan), then no care planned. Completed or historical care alone does not establish a plan. Loading and unavailable data read explicitly and are never shown as clear or empty. The compact selector (02A) and the pilot shell (03, #2982) consume it; no compact surface renders it in this change. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_attention_contract_test.dart` | Live | 2026-12-11 | #2974 (01A) |
| D-CIE-056 | Compact Care list composition and seams | `/pc/events` renders through `PetCareEventsScreen`, which owns the header and footer Add, the dock placement and `backPath`. Below 600 px with `careFirstCompactEnabledProvider` on, the body is `CareCompactList`; otherwise the existing `GlobalEventsList` renders unchanged, including `?pet=` as a list filter. Seams are published in `screens/pet_care/compact/care_compact_slots.dart` through `careCompactSlotsProvider`, all empty by default: **selector** (02B, #2978) at the top of the scrolling list; **contextual** (02F, #2983) at the Today/Upcoming boundary, outside the Upcoming disclosure (`CareListCollection.afterToday`), and after the state message when Today is replaced by a state; **dock** (02D, #2979) below the scrolling list in a bottom safe area, replacing the compact Add footer; **onAddPet** (02C, #2975) for **Add a pet** in the no-pets state only. The compact list reuses the agenda partitions, `CareListCollection` cards, completion and refresh, and the collapsed Paused and Closed sections with counts for the visible list. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_seams_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_flag_width_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_all_parity_test.dart` | Live | 2026-12-12 | #2976 (02A) |
| D-CIE-057 | Compact Care list filters | 02A owns list-filter state. **Pets shown in list** is the All scope's `listFilter` in `careScopeControllerProvider` (01A); the other dimensions (group, category, recurrence, cohort) live in `careCompactListFiltersProvider`, reset on sign-out and account switch, so 02C can capture both for a profile return. A single valid `?pet=` selects that pet; a multi-pet link opens All seeded with the eligible IDs as visible, removable selections; an invalid-only link keeps a valid scope or falls back to All. A link is applied once per session value (`careCompactConsumedLinkProvider`): a remount on the same URL, such as a resize across 600 px, keeps the held scope and later filter or selector changes; a different `?pet=` value, or none, is a new entry. When the loaded eligible pet set no longer contains the selected pet, including when it becomes empty, the scope falls back to All and drops inaccessible list-filter IDs. In selected-pet scope the pet-list and cohort dimensions are not offered or applied, and filters never change the selected pet, per-pet status or the attention count. Non-pet filters persist across scope changes. Clearing filters keeps the scope, clears a linked pet-list selection and removes `?pet=` so it is not reapplied. There is one Filter trigger: the list's own when no selector is mounted, otherwise the selector's, using `CareCompactFilterHandle` (open, clear, active count and labels). Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_filter_scope_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_logic_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_review_regressions_test.dart` | Superseded by D-CIE-059 | 2026-12-12 | #2976 (02A) |
| D-CIE-058 | Compact Care list states | Pet load and care load errors show retry before any empty-state classification; loading shows the skeleton. **No pets** only after the eligible (accessible, active) pet set resolves empty, with **Add a pet** when 02C supplies the callback. Otherwise, from the unfiltered selected scope and its per-pet status (D-CIE-054): **filtered empty** with **Reset filters** when active filters hide rows that would otherwise show; **no care planned** when no pet has an active or paused plan (Closed history stays reachable); **all care paused** when only paused plans exist; otherwise the rows, with an **all clear** line (and "Upcoming care is below" only when the visible list shows future care) when no pet in scope is overdue or due today. A muted pet with overdue care keeps all-clear off and its rows visible and recordable, even when the household aggregate is zero. Undo after a record runs its refresh even when the record changed the state and replaced the list. Strings are in English and French. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_states_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_logic_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_review_regressions_test.dart` | Live | 2026-12-12 | #2976 (02A) |
| D-CIE-061 | Compact selector registry clarity and keyboard traversal (02B) | **Registry:** with `careFirstCompactEnabledProvider` on, `careCompactSlotsProvider` mounts `CareCompactSelector`; contextual, dock and onAddPet stay empty until 02C/02D/02F (tests may override with `const CareCompactSlots()`). This aligns D-CIE-056 with 02B delivery without changing list behaviour. **Keyboard:** selector pet tiles handle arrow, Home and End (scroll into view, focus next tile, update scope); `PetHorizontalRail` accepts optional `cacheExtent` for focus traversal. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart` | Superseded by D-CIE-066 | 2026-12-13 | #2978 (02B) |
| D-CIE-060 | Compact Care pet selector and household summary (02B) | Below 600 px with `careFirstCompactEnabledProvider` on, `careCompactSlotsProvider` mounts `CareCompactSelector` at the top selector seam. Pinned **All** and **Filter** (02A handle) sit above a horizontal photo rail of eligible pets in 01A order; scope changes go through `careScopeControllerProvider` with source `selector`. Household and selected-pet summaries read `careAttentionSnapshotProvider` only (01A counts and muted-omitted qualifier); list filters do not alter summary or per-pet badges. Per-pet lines use 01A status via `careCompactPetStatusLabel` and tile styling in `CareCompactSelector`; **View profile** opens `/pet/:petId` with `returnTo` when one pet is selected. Rail layout is shared with the dashboard through `PetHorizontalRail` (`HorizontalCarouselControls` + `ListView`); chevrons stay off below 600 px. `UnifiedPetTile` accepts optional `selected` for scope chrome (dashboard unchanged). Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_pet_status_presentation_test.dart` (summary and status labels), `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_flag_width_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/pet_care_my_pets_section_test.dart` | Superseded by D-CIE-065 | 2026-12-13 | #2978 (02B) |
| D-CIE-065 | Compact Care pet rail layout and selection (02B refresh) | Below 600 px with `careFirstCompactEnabledProvider` on, `CareCompactSelector` leads with the eligible-pet rail (`CareCompactPinnedPetRail`: horizontal `UnifiedPetTile` cards in 01A order, plus a pinned trailing add slice ~⅓ card width on `petCarePrimary` that always stays visible and opens `/add`). The next row is overdue/due-today summary (D-CIE-053) left and the Filter trigger (02A handle) right; there is no **All** chip and household scope is implicit when no pet is selected. Tap selects a pet; tap again on the selected pet clears to `CareScope.all()`. Keyboard arrows still select without toggle. **View profile** when one pet is selected. Summary and per-pet badges still ignore list filters; scope via `careScopeControllerProvider` with source `selector`. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart` | Superseded by D-CIE-066 | 2026-12-20 | — |
| D-CIE-066 | Compact Care pet rail multi-select (02B) | Below 600 px with `careFirstCompactEnabledProvider` on, the pet rail supports **multi-select** on top of D-CIE-065 layout. Tap adds a pet to the selection without clearing others; tap again on a selected pet removes **only** that pet. No rail selection is implicit household (`CareScope.all()` with empty `listFilter`). Exactly one rail-selected pet uses `CareScope.pet` (summary, dock scope label unchanged); two or more use `CareScope.all(listFilter: {ids})` with the same list-filter semantics as D-CIE-059. **View profile** only when `CareScopeKind.pet` (not when All keeps a one-pet list filter from 02A). Selector and multi-pet filter sync `?pet=` as a sorted comma-separated list (R-025) via `syncCareCompactPetQuery`; All scope with a **singleton** `listFilter` omits `?pet=` so reload does not resolve as `CareScope.pet` (D-CIE-059). **Keyboard:** arrows, Home and End move focus without changing membership; Space and Enter toggle the focused pet. Summary and per-pet badges still ignore list filters; scope via `careScopeControllerProvider` with source `selector`. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_scope_contract_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_filter_scope_test.dart` | Live | 2026-12-22 | — |
| D-CIE-069 | Care details are edited where they are read | **Edit details** turns Name and Notes into fields inside the Details card. **Edit schedule** opens a sheet (dialog from 600 px) for the reminder. **More details** and **Change repeat, times or end date** open the full form until it is replaced. The pencil in the top bar is gone; **Edit** stays in the care item menu for now. One editor or draft is open at a time, and leaving a changed one asks **Keep editing** or **Discard changes**. Amends D-CIE-017 and D-CIE-027 | Live | 2026-12-27 | #3243 |
| D-CIE-070 | One **Change date** editor, with a preview | Used from Care date and from the leading date on Care details. Fixed schedule: **This date only** (default) or **This and following**; a date that was already moved or added on its own has no series choice. After it's done: one date, with a note that later dates depend on when care is done. The next dates, warnings and closing effect come from the server before Save (D-CSM-039). Amends D-CIE-029 and D-CIE-037 | Live | 2026-12-27 | #3243 |
| D-CIE-071 | The shared Edit form is retired | Each part of saved care has its own editor: **Edit details**, **More details** (category, dose or visit fields, provider, where, priority, health issue), **Edit schedule** (repeat, schedule type, times, end date, late care, reminder) and **Manage documents**. **Edit** leaves the care item menu and **Delete care** joins it. The form with **Advanced settings** remains for adding care. Old edit links open Care details. Amends D-CIE-017, D-CIE-027, D-CIE-041 and D-CIE-069 | Live | 2026-12-27 | #3243 |
| D-CIE-062 | Compact Care per-slot registry | Parallel programme slices (02B–02F) register through independent slot providers (`careCompactSelectorSlotProvider`, `careCompactContextualSlotProvider`, `careCompactDockSlotProvider`, `careCompactOnAddPetSlotProvider`); `careCompactSlotsProvider` assembles them so sibling slices are not clobbered. Production mounts 02B on the selector provider and 02F contextual when the flag is on. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_slots_composition_test.dart` | Live | 2026-12-13 | #2996 (02F) |
| D-CIE-063 | Compact Care actions dock (02D) | With `careFirstCompactEnabledProvider` on, `careCompactDockSlotProvider` supplies `CareActionsDock`: collapsed scope + **New care** + expand; expanded sheet with **New care**, **Record weight**, and report actions gated by `petDetailViewerContextProvider(petId).can(downloadReport)`. **New care** uses `/care/add` or `/pet/:id/care/add` with shell `returnTo`, query `careOrigin=1`, and path-bound `careOriginPendingProvider` so only that add route restores scope on save, cancel, or Back; abandoning the route clears pending without touching unrelated forms. Weight uses `launchWeightEntryFromCare` (multi-pet picker revalidates the pet after the sheet closes). Reports use `PetReportExportController` with a single in-flight guard, ticketed progress dialog, session rechecks through handoff, native share/print only when `Printing.info()` reports support (print cancel is silent; unsupported uses preview/download), and web **Open** / **Download** labels per `shouldOpenPdfInNewBrowserTab` with `petReportPreparedHandoffProvider` for explicit Open retries. Profile export keeps `DownloadReportController` and shares generation via `pet_report_generation.dart`. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_actions_dock_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_origin_navigation_test.dart` | Live | 2026-12-13 | #2979 |
| D-CIE-064 | Care dock report chooser and web handoff eligibility (02D fix) | All-scope report actions use `showPetPickerSheet`, which returns the chosen `Pet` from the modal route result so `PetReportExportController.runWithPetChooser` proceeds to section selection without a post-frame race. Web handoff disables **Open**/**Download** while `downloadReport` is denied or the session is invalid (`watchPetReportMayHandoff` in the dialog; `petReportMayHandoff` immediately before each handoff attempt). Coverage: `test: flutter_app/test/features/experience/presentation/pet_profile/controllers/pet_report_all_scope_chooser_test.dart`, `test: flutter_app/test/features/experience/presentation/pet_profile/controllers/pet_report_web_handoff_eligibility_test.dart` | Live | 2026-12-14 | #[REDACTED] |
| D-CIE-059 | Compact Care list filters; a `?pet=` link is consumed per route entry | 02A owns list-filter state. **Pets shown in list** is the All scope's `listFilter` in `careScopeControllerProvider` (01A); the other dimensions (group, category, recurrence, cohort) live in `careCompactListFiltersProvider`, reset on sign-out and account switch, so 02C can capture both for a profile return. A single valid `?pet=` selects that pet; a multi-pet link opens All seeded with the eligible IDs as visible, removable selections; an invalid-only link keeps a valid scope or falls back to All. A link is applied once per **route entry**, the Navigator route `/pc/events` was opened into (`careCompactLinkEntriesProvider`, keyed weakly by the Care page's `ModalRoute`). A remount inside the entry, such as a resize across 600 px, and a return from a profile opened with `context.push` (push-first rule) keep the held scope and later filter or selector changes. Opening Care again after leaving it is a new route entry and resolves its link afresh, even with a `?pet=` value consumed earlier in the session: a single-pet link selects that pet again, a multi-pet link seeds its list filter again, and no `?pet=` is a fresh launch on All (the held scope does not carry into a new entry). Within one entry a different `?pet=` value is a new link; the same value, including a `context.go` to the current URL (go_router keeps the page because its key ignores the query), is not. The record is cleared with the scope on sign-out and account switch. When the loaded eligible pet set no longer contains the selected pet, including when it becomes empty, the scope falls back to All and drops inaccessible list-filter IDs. In selected-pet scope the pet-list and cohort dimensions are not offered or applied, and filters never change the selected pet, per-pet status or the attention count. Non-pet filters persist across scope changes. Clearing filters keeps the scope, clears a linked pet-list selection and removes `?pet=` within the same route entry, so it is not reapplied during that entry. There is one Filter trigger: the list's own when no selector is mounted, otherwise the selector's, using `CareCompactFilterHandle` (open, clear, active count and labels). Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_filter_scope_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_logic_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_review_regressions_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_route_entry_test.dart` | Live | 2026-12-13 | #2976 (02A) |
| D-CIE-067 | Compact Care pet picker and portraits | Use a slate-blue picker above the existing rail. The picker shows All pets for household scope, the pet avatar and name for one selection, and a count for multiple selections. Its menu toggles individual pets and offers All pets to clear the selection. Both controls continue to sync selection to the existing Care route. Compact card photo fallbacks use a mist-blue panel with dog and cat face illustrations and retain the existing fallback artwork for other species. Available pet photos take precedence in both locations. Filter moves from beside the summary to the end of the picker's row (replaces that part of D-CIE-065), so the picker does not push the first overdue row under Add care; the summary takes the full width. | Superseded by D-CIE-072 | 2026-12-27 | — |
| D-CIE-072 | Compact Care rail selection without All pets picker | Remove the slate-blue All pets quick picker above the rail. The horizontal rail is the only pet scope control: household `CareScope.all()` shows every eligible card as selected. From there a tap selects only that pet, so one tap focuses a pet and **View profile** is reachable, also with a single pet. Later taps add or remove a pet; removing the last pet or adding the last missing one restores household all. This replaces the D-CIE-066 rule that household shows no selection. Scope encoding, `?pet=` sync (D-CIE-059, D-CIE-066) and keyboard focus-only traversal are unchanged. List Filter sits on the same row as the overdue · due today summary (D-CIE-065 placement), stacking on narrow viewports or large text. Compact card photo fallbacks (mist-blue dog/cat portraits) are unchanged. | Live | 2026-12-28 | — |
| D-CIE-068 | Care list headings sit on the page; only content is boxed | `CareSectionHeader` renders every section heading on `/pc/events`, compact and wide, on the page canvas above its content. Care rows use `CareCollectionInsetList`, including Paused and Closed; Agatha cards keep their teal surface at the same width. A collapsed section is a heading only. This replaces the single Today/Upcoming box and the extra side inset on the compact contextual slot, which misaligned titles, chevrons and card widths. Dashboard and pet profile keep their heading inside the group. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_section_alignment_test.dart`, `test: flutter_app/test/features/pet_care/presentation/widgets/care_surface/care_section_header_test.dart` | Live | 2026-12-27 | — |
| D-CIE-073 | Compact Care profile panel on every selected pet card | Amends the D-CIE-066 and D-CIE-072 **View profile** affordance. Below 600 px every card shown as selected on the rail carries a profile panel, however many are selected: all cards in household scope, each card in a multi-selection, and a single pet. The panel covers the right quarter of the **photo** (48dp minimum): `petCarePrimary` at 30% opacity with a prune eye on a light disc, so the eye stays legible on any photo and the pet name and status keep their contrast. It replaces the **View profile** text control under the rail. The whole panel, or Enter/Space while it has focus, opens `/pet/:petId` with `returnTo` and leaves the selection unchanged; the rest of the card still toggles scope. Semantics: `pet_tile_view_profile`, labelled with the pet name. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart`, `test: flutter_app/test/features/pet_profile/presentation/widgets/unified_pet_tile_test.dart` | Live | 2026-12-29 | #3266 |
| D-CIE-074 | Compact Care rail: re-tap when all pets explicitly selected | Amends D-CIE-072 collapse rule. Only implicit household (`listFilter` empty) treats a tap while every card looks selected as “focus one pet”. When the user builds or restores a full multi-select, scope keeps `CareScope.all(listFilter: {every eligible id})` so a re-tap on a selected card removes only that pet; adding the last missing pet uses the same explicit encoding. Clearing every explicit ID returns to implicit household. `?pet=` sync unchanged (comma-separated list when two or more IDs). Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/contracts/care_scope_contract_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail_scope_test.dart` | Live | 2026-12-29 | — |
| D-CIE-075 | Compact Care: pet-list vs removable filter chips | Amends D-CIE-059. **Pets shown in list** still drives scope and appears in the filter sheet and Filter trigger count, but it does not create removable chips or **Clear all filters** when it is the only active dimension; the rail shows that selection. **Clear all filters** (sheet header and list chips row) clears non-pet dimensions only and leaves pet-list selection unchanged. **Reset filters** on filtered-empty still clears every dimension including pet-list. Coverage: `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_logic_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_filter_scope_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_route_entry_test.dart`, `test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_review_regressions_test.dart` | Live | 2026-12-29 | — |

## Vet visit schema (API slice — PR-14)

Service: `server/lib/pets/vetVisits.js`. Routes: `server/routes/pets/vetVisitsRouter.js` (`HEALTH_VIEW` / `HEALTH_EDIT`). OpenAPI: `docs/architecture/openapi/pet-care-critical.json` (`PetVetVisit`, occurrence link request/response).

Coverage: `server/test/care/visitSchema.test.js` — ACJ-VV-01 / AC-VV-01 (link API contract), AC-FB-02 (complete visit does not mutate occurrences).

## Where we start

Much of the target behaviour exists. This table maps each area to what is live.

| Area | Today | Type |
|---|---|---|
| Care item and occurrence | Physical `care_items`, `care_occurrences`; `care_schedule_events` (CSM v1) | Preserve |
| Occurrence status | Stored `pending` / `completed` / `skipped`. The detail screen groups open ones as Missed, Due today and Coming up. The event list, away plan and notifications say Overdue | UX change (Overdue everywhere). Timed rule unchanged (D-CIE-003 **Preserve**). **Amends (timing):** Not recorded for Fixed-schedule stacks (D-CIE-024, D-CSM-023) |
| "Today" | Occurrence status uses the device's calendar. The away plan and notifications use the server's calendar day. No timezone is stored | New rule (D-CIE-005); the server supplies it (D-CIE-028) |
| Plain-language schedule | "Every year", "Every 30 days" (`formatRecurrenceSummary`). The schedule type isn't in the summary | UX change |
| Schedule type explained | Toggle with an info sheet and a worked example | Preserve, with a copy fix (Schedule section). Labels **Fixed schedule** / **After it's done**, under Advanced settings → **Schedule type** |
| Category defaults for the schedule type | Vaccination and parasite prevention default to fixed; everything else after completion (D-CSM-001) | **Amends (timing):** medication → Fixed schedule; every other category → After it's done (D-CSM-020) |
| One-off change vs schedule change | Change date moves one occurrence; changing the cadence is separate (D-CSM-006, D-ACP-007) | Preserve the separation. **Amends (timing):** Fixed schedule asks **This date only** / **This and following** (D-CSM-027) |
| Several overdue occurrences | Triage sheet, "Skip all missed", "skip earlier missed doses" when completing | **Amends (timing):** only Fixed schedule stacks; one row "3 doses not recorded" → **Record earlier doses** (Given / Not given); older than three days → recordable from History (D-CSM-023) |
| Completion | "Mark Completed" opens a sheet with a date and a note. Weight care opens the weight sheet. Unplanned vet **save** may offer a health-issue link; planned vet **completion** may offer §10.2 health-issue + re-plan prompt on `CareCompletionFlow` (D-CIE-050) | UX change (D-CIE-009) |
| Moves around an absence | "Suggested by Agatha", the change-date sheet with gap, preview and caution warnings, undo | Preserve |
| Flexibility | Worked out per item: fixed, earlier only, carer task, flexible, with a maximum shift (D-ACP-006) | Preserve |
| Absence notes | A note for the whole trip, and a note per pet per trip | Preserve. Per-item resolutions are new |
| Care setting | `care_setting`: home / vet / other, labelled "Where" | Preserve. Provider is new |
| Priority | `care_importance`: Essential / Recommended / Optional | Preserve |
| Treatment end, reason | "Repeats until" date; link to a health issue | Preserve |
| Weight | Completing a weigh-in writes one `weight_entries` row linked to the occurrence (`health_occurrence_id`). Standalone weights from the hub may count as a due weigh-in only through explicit server fulfilment (user confirms; never automatic). Display uses the guardian's `weight_unit`; storage is kg. Skip with reason when the pet can't be weighed | **Amends (WEIGHT):** see [weight-monitoring-model.md](../../weight_tracking/features/weight-monitoring-model.md). Body condition score remains new |
| Documents | Care item documents, occurrence notes. No occurrence documents | Occurrence documents are new |
| Lifecycle | Close and Reopen. Pause and resume exist in the API only, with no UI | UX change, Pause UI. **Amends (timing):** pause is Postpone until; resume asks the date (D-CSM-028) |
| Future occurrences | Created by T−1 / rollover only; a next date more than a day away had no stored occurrence, so it could not be acted on (D-CSM-004, D-CSM-018) | **Amends (timing):** every active planned item always has a real open occurrence, created in the same request as the action that needs it (D-CSM-019). Fixed schedule also stores the next series date's doses (D-CSM-023) |
| Irregular dates, boosters | Not supported (one series date at a time) | **New:** Plan another date; "+ Add a booster date" for vaccines (D-CSM-025) |
| Lists | Several grouping rules (dashboard, profile, All care, pet list) with a reminder window that could hide care | **New:** one agenda (D-CIE-025) |
| Reminders | One reminder N days before, plus one overdue notice. In-app only, created when the app checks, calendar days only | Separate track (D-CIE-021) |

Phase 0 (a regression baseline) mostly exists: the CSM projection corpus and integration gate (CSM-17), and the Away Care Planning tests. New tests are needed only where status, timezone and completion change.

## Domain model

```mermaid
flowchart LR
  Pet["Pet<br/>home timezone"]
  Item["Care item<br/>category · schedule · priority<br/>where · provider · instructions · notes"]
  Occ["Occurrence<br/>date and time · status<br/>performed by · recorded values"]
  Ledger["Schedule events<br/>moved · skipped · paused · resumed"]
  Contact["Contact<br/>(People)"]
  Absence["Absence<br/>dates · pets · carer per pet"]
  Res["Absence resolution<br/>decision · looked after by<br/>absence note"]
  Item --> Pet
  Occ --> Item
  Ledger --> Occ
  Item -- "provider" --> Contact
  Occ -- "provider used · performed by, kept as recorded" --> Contact
  Absence --> Pet
  Res --> Absence
  Res --> Item
  Res -- "looked after by" --> Contact
```

Each arrow points from a concept to the one it refers to. Recording an absence changes no care (Care Context's hard invariant). Only a person's explicit move changes a date.

## Occurrence status

### States

| Shown as | Date-only care | Timed care | Stored as |
|---|---|---|---|
| Coming up | Before the scheduled day | Before the scheduled time | `pending` |
| Due | On the scheduled day | From the scheduled time until that time has passed | `pending` |
| Overdue | From the next calendar day | From the scheduled time onward on the scheduled day | `pending` |
| Not recorded | Fixed schedule only: the next dose of the series is due. After three days it closes and stays recordable from History | same | `pending`, then `skipped` with `close_reason = not_recorded` |
| Done | — | — | `completed` |
| Skipped | — | — | `skipped` (`close_reason = user`) |
| Paused | The item is paused; its open occurrence is hidden from lists and reminders | same | item `status = paused` |

How long Overdue lasts depends on the schedule type (D-CSM-022, D-CSM-023):

- **After it's done:** Overdue until done, skipped or postponed. While overdue, the item shows "Estimated next: {today + interval}" — a display-only line, never a row, an action or a reminder.
- **Fixed schedule:** Overdue until the next dose of the series is due, then **Not recorded**. Several Not recorded doses are one **stack** row: "3 doses not recorded" (medication) or "3 not recorded" (other care), with **Review**.

| Word | Chip ([system.md](/docs/design/system.md) §6.8) |
|---|---|
| Coming up | Neutral text |
| Due | Warning tokens + text |
| Overdue | Error tokens + text + urgency icon, same at every priority (D-CIE-006) |
| Not recorded | Info tokens + text + icon (not error) |
| Done · Skipped · Paused | Success + check · neutral · neutral + pause icon |

### Rules

- **A person's action wins.** Care done late is Completed, not "Overdue and completed". History still shows both dates: "Done 15 Sep · due 11 Sep".
- **Several doses a day:** each dose has its own status. The 08:00 dose is Overdue from 08:01 until the 18:00 dose is due, then Not recorded; the 18:00 dose follows the same rule for its slot. Several times of day always use Fixed schedule (D-CSM-020).
- **List surfaces (profile, All Actions, All care):** when several open slots exist on one item, the row subtitle states the **worst** open slot (e.g. "Overdue · 08:00" or "Due · 18:00"), consistent with Needs attention's leading occurrence rule.
- **Not a safety statement (D-CIE-004).** Due and Overdue describe the schedule and what has been logged. They never say whether a late dose is safe. A future completion window, set by the pet parent or their vet, could replace these defaults for one item.
- **Reminders don't change status (D-CIE-007).**
- **Timezone (D-CIE-005, D-CIE-023):** every "today", status change, reminder and absence boundary uses the pet's home timezone (`pets.home_timezone`), not the device's. When the device is somewhere else, times show the zone: "18:00 · Paris time". Absence guest access windows stay on the creator account timezone (People D24), separate from pet home.
- **The server decides (D-CIE-028):** list and detail responses carry `as_of { date, time, timezone }` and a status for each open occurrence. The app may turn a timed Due into Overdue as minutes pass, and asks again on resume, every 15 minutes while care is on screen, and when the pet's day changes.

## Agenda (D-CIE-025, D-CIE-026)

The dashboard (all pets) and the pet profile (one pet) use the same agenda. All care uses the same groups.

1. **Today**
   - **Overdue** first, both schedule types. A Fixed-schedule stack is one row, "3 doses not recorded", with **Review**.
   - Then care due today, grouped **Morning** (before 12:00), **Afternoon** (12:00–17:59), **Evening** (from 18:00) and **Anytime** (no time). Group headings appear only when at least two groups have care; otherwise one heading, **Today's list**.
   - Care done today stays at the end, quiet (check and time), until the day ends.
2. **Due soon** — the next 7 days after today. When two or more rows share the same due calendar day, a **same-day date** sub-heading shows that day (formatted) before those rows. When those rows belong to **two or more pets** on the all-pets dashboard, a **coordination** line appears under that date with a link per pet (no merged agenda row).
3. **Upcoming** — later dates, collapsed, with a count. Expanded Upcoming uses the same same-day date sub-headings when two or more rows share a due day, and the same multi-pet coordination links when applicable.

- Care that repeats daily or more often appears only in Today.
- The reminder window never hides care. A yearly vaccine in 200 days is in Upcoming.
- Dashboard orientation line: "2 overdue · 3 due today"; when both are zero, "Nothing due today", then Due soon and Upcoming.
- Within each section, rows sort by the leading open occurrence: **overdue** rows use the latest due instant first; **due soon**, **upcoming**, and **today** time groups use the soonest instant first (D-CIE-038).
- States: a loading skeleton (no empty copy while loading); an error with Retry; no care at all → the illustrated empty state and "Add care".
- No progress bars, rings, "3 of 5" or praise (True North #4).
- Time groups use each pet's local time.

**Row (D-CIE-026):** one composition everywhere (`CareActionRow` inside `CareCollectionInsetList`): pet avatar on the dashboard only, name, status chip and date or time, and **one trailing action** — **Mark as done**, or **Review** for a stack. Tapping the row opens the Care Item view. An item with several open doses acts on the most urgent one. The row changes only after the server confirms, then "Done · Undo".

Accessibility: section and group headings are headers; Upcoming exposes expanded or collapsed; rows are at least 56 high and fully tappable, the trailing button at least 48; the row reads as one label, e.g. "Buddy, Flea treatment, Overdue, 5 June"; moves respect reduced motion. Stable ids: `care_agenda_today`, `care_agenda_due_soon`, `care_agenda_upcoming`, `care_agenda_group_<morning|afternoon|evening|anytime>`, `care_agenda_date_<YYYY-MM-DD>` (same-day sub-heading under Due soon / Upcoming), `care_coordination_banner_<YYYY-MM-DD>`, `care_coordination_pet_link_<petId>`, `care_agenda_stack_<entryId>`.

## Care item view

### Order on mobile

1. **Header (shipped 2026-10-06):** App bar **`careItemScreenTitle`** (CARE-ITEM-R-001). Body **context strip**: `CareItemPetContextTile` + care name + category icon + **one** status chip (**Finished** or **Paused** only until API `closed_reason`; D-CIH-013). Lifecycle **dates and actions** in **Needs attention**; client cannot yet separate Archived vs Finished on wire. `openPetDetail` with `returnTo`. Strip scrolls away; stacked layout when strip width ≤360 px or text scale ≥1.3× (D-CIH-014).
2. **Details** — identity and item-level fields (see §Details); full width on wide layouts, directly under the context strip.
3. **Needs attention:** see below.
4. **Agatha:** a suggestion or safeguard for this item, only when there is one.
5. **Absence:** placed here when it needs a decision. Otherwise it sits after Schedule.
6. **Schedule**
7. **Documents** — when attachments exist (or loading); see D-CIE-041
8. **History**
9. **Close care** (owner, Active or Paused) — after History, not pinned to the viewport; one-third width, end-aligned (room for further actions in this zone).

### Needs attention

The area at the top holds what needs doing now. For most items that's one occurrence.

| Situation | Shows | Actions |
|---|---|---|
| Coming up | "Coming up · 6 Oct · in 9 days" | Mark as done, Change date |
| Due | "Due today" or "Due · 08:00" | Mark as done, Change date |
| Overdue | "Overdue · 11 Sep 2026 · 16 days ago" | Mark as done, Change date |
| Several doses today | A **Today** list: "08:00 · Completed ✓", "18:00 · Due" | "Mark 18:00 as done" for the most recent open dose; each row has its own action |
| Doses not recorded (Fixed schedule) | "3 doses not recorded" | **Review** opens **Record earlier doses**: per dose **Given / Not given** (medication) or **Done / Not done** (other care); footer "All given" / "None given" |
| After it's done, overdue | "Overdue · 5 Jun · Estimated next: 7 Jul" | Mark as done (asks "When was this done?"), Change date |
| Looked after by someone | "Looked after by Jamie" on the occurrence | — |
| One-off record | "Recorded · 12 Sep 2026" | Add details |
| Finished | "Finished · 12 Sep 2026" | — |
| Paused | "Paused since 1 Sep" (or "Paused until 12 Oct") — no stack Review line on this view | Resume (care item menu, D-CSM-028) |
| Archived | "Archived", muted | Restore |

- The leading occurrence is the most recent open one that is Due or Overdue. Without one, it's the next occurrence coming up. This matches today's "mark latest" rule.
- The Overdue pill is small, red and the same for every priority (D-CIE-006). Coming up is always neutral.
- **Menus (D-CIE-017):**
  - Needs attention keeps one primary button (**Mark as done**, or **Review** for a stack). **Change date** sits under the leading date, for people who manage the item.
  - The occurrence menu (in this area) has Skip, **Postpone**, **Plan another date**, Add note, Looked after by and View details.
  - The care item menu (top right) has **Plan another date**, Pause or Resume (both through Postpone until), and **Delete care** for the owner (D-CIE-071). Closed care has no menu.
- **Verbs:** "Mark as done" replaces "Mark Completed". "Change date" stays, because it is frozen Away Care Planning copy.

**Bulk scope (In delivery, CARE-ITEM-R-009 … R-010):** Split **started** occurrences (Overdue, Not recorded open, Due once time passed) from **Coming up** (including later today before time). Started rows list latest scheduled instant first; Coming up lists earliest first (D-CIE-038). When not in **Select** mode, bulk **Mark {count} as done** / **Skip {count}** sit directly under the last started row when count ≥2 and apply to every visible started row. **Select** turns on row checkboxes on started rows only; with **one** row checked, row Mark done / Skip still apply to that row only (D-BULK-002). With **two or more** started rows checked, a sticky bar offers **Mark {count} as done** / **Skip {count}** for the selection only (subset `resolve-stack`). Coming up rows are never selectable and have no inline actions (cap 3 + show more). **Plan another date** lives in the care item ⋯ menu.

### Schedule

The app writes a summary from the schedule: **Repeat**, **Schedule type** (Fixed schedule or After it's done; left out for one-time care) and **Reminder**. The care category is in Details.

- **Rhythm:** "Every year · fixed schedule", "Every 30 days after it's done", "Twice a day · 08:00 and 18:00", "Once".
- **Next date,** using the away plan's date wording (D-ACP-002). There is always a real next date (D-CSM-019): "Next: 11 Sep 2027". While an After-it's-done item is overdue: "Estimated next: 7 Jul" (display only). Planned dates show as planned: "Booster · 1 Jul".
- **Reminder:** "Reminder 7 days before" or "No reminder".
- **Flexibility in words,** from the worked-out value: "Can move up to 3 days earlier", "Keep to the date" or "Can move up to 7 days either way". It is hidden for care more frequent than weekly.
- **Source,** when it isn't the pet parent: "Set by your vet".
- **End:** "Until 30 Sep" when there's an end date.
- **The Established marker,** once earned, as a quiet line.
- **Edit schedule** in the header (people who manage the item, care that is not closed or finished) opens the schedule editor (D-CIE-071):
  - Repeat, Schedule type and Reminder show first. Times, end date and late care sit behind one row. Dates themselves move with **Change date**.
  - A reminder on its own is saved alone, so dates, status and history stay as they are.
  - Any change to the dates shows the next two before Save. A new schedule type, or a change that closes the care, is confirmed on a second step that states every effect; going back keeps the draft.
  - Several times of day need a Fixed schedule; the unavailable choice says why. One-time care is planned as a whole day, unless it already has a time.
  - There is no Undo. The result is announced as **Schedule updated** or **Care closed**.

**Copy fix for the schedule type.** Moving one date of a fixed schedule asks **This date only** (the default; the other dates stay) or **This and following** (the schedule moves from that date) (D-CSM-027, amending D-ACP-007).

- **After it's done:** "The next date counts from the day you mark it done."
- **Fixed schedule:** "The next date counts from the due date, even if it's done early or late."

The Change date editor shows the next two dates for the chosen scope, and the dates before the change when they differ, before anything is saved (D-CIE-070).

### Details

Read view order (label : value rows unless noted):

1. **Identity** — `Details of {care category}: {care item name}` (semantics header).
2. **Dosage** — when set (structured product dose or legacy dosage field); one line only.
3. **Category fields** — product, form, strength, route, visit questions, weight target, etc. Only populated values (D-CIE-019); empty fields appear only in Edit.
4. **Provider** — contact or typed name when set.
5. **Where** — `At home`, `At the vet`, or `Somewhere else` when set (`careSetting`).
6. **Priority** — when the user overrode the family default in Advanced settings.
7. **Notes** — when non-empty (people who manage care items).
8. **Health issue** — "Related to …", linked to the issue when set.

**Editing (CARE-ITEM-R-034):** people who manage care that is not closed see **Edit details** and **More details**.

- **Edit details** shows Name (required) and Notes as fields in the card, with the latest saved values. Save with an empty Name goes to that field. The other rows stay readable. Emptying Notes removes the row.
- Save sends only the changed fields, both or neither. If someone else changed one of them, nothing is saved: the draft stays, the newer value is shown, and saving again replaces it. Other changes to the item don't block the save.
- Cancel, Escape and Back close the editor first. A changed draft asks before it is dropped, also when leaving the page or the browser tab.
- When access is lost, the draft and the Notes in it are dropped.
- When the session ends, nothing is saved. The person goes to sign-in without a question about the draft, and comes back to the same care.
- **More details** opens an editor for category, dosage or visit fields, provider, where, priority and health issue. It saves only what changed. A new category brings its own where and priority, and drops fields that don't apply to it. A provider from someone else's contacts shows as "Current provider (not in your contacts)" and can be kept or cleared (D-CIE-071).
- If the care changed elsewhere, nothing is saved: the draft stays on top of the newest values, for the person to check and save again.

Instructions are not yet on the wire; defer until the field exists.

### Documents (D-CIE-041)

- **Documents** is its own module on the Care item view, directly above **History** (same position on mobile and in the web main column).
- Without attachments, people who manage the item see a compact module with **Add document**; for everyone else, and on closed care, it is omitted. While the list is loading, the module is shown and uses the documents strip progress indicator.
- **Manage documents** in the header opens an editor to add or remove files. Each file is saved at once, so there is only **Close** (D-CIE-071). When adding care, files are attached under **Advanced settings**.
- On **Closed** care, document content uses the same muted treatment as other modules.

### History (D-CIE-010)

- Resolved past occurrences, newest first. Mobile shows 3, web shows 5 inline (**CARE-ITEM-R-023**).
- **See history** appears only when there are more past rows than the inline cap; it opens a scrollable pop-up titled **History** with the same one-line pills (no administration log lines).
- After Done, Skip, or Undo on the same item, **History** updates as soon as the server confirms (D-CIE-042); no navigation or full reload required.
- When no resolved past occurrences qualify, the module shows **No history yet** (no **See history**).
- **No inline shortcuts** (e.g. Unmark done) in the list; changes, including undoing Done, happen on the occurrence's screen (D-CIE-040).
- Each row is one pill: `{due dd MMM yy}` or `{due} at {HH:mm}` (completed weigh-ins append `· {weight}` in the user's unit) – **icon** `{close dd MMM yy when the close calendar day differs from the due day}` — ✓ (green) for Done, ⏭ (grey) for Skipped / Not given, ? (grey) with no close date for Not recorded. No status words on the row; screen readers still hear the close day when it matches the due day (CARE-ITEM-R-023).
- Attribution (**who recorded, when**) lives on the Care date screen footer (CARE-ITEM-R-022), not on History rows — narrows [#2056](https://github.com/AgathaTrack/AgathaTrack/issues/2056).
- A row opens that occurrence's record (inline or from the pop-up; pop-up closes first).
- An unresolved overdue occurrence never appears here.
- A **Not recorded** dose offers **Record as given** (D-CSM-023) from its occurrence screen; it becomes Done; nothing else changes.

### Access levels

People tiers decide what each person sees. Who can log, manage, close and delete care: [Managing care items](../../people/features/people-care-team.md#managing-care-items) (PEOPLE-CARE-TEAM-R-053).

| | Manages care items | Only logs care |
|---|---|---|
| Edit, care item menu, Change date | Shown | Hidden |
| Close care, Delete | Record owner only | Hidden |
| Undo, change the completion date | Shown on any record | Shown on their own record |
| Instructions, provider | Yes | Yes |
| Notes | Yes | No |
| Documents | Yes | Only those attached to the absence (People D7) |
| Absence resolution | Edit | Read, for care they're looking after |

### Web and desktop

- A breadcrumb shows the pet: "Pets › Buddy › Wellness review". The title is the care item's name, without "View".
- On wide screens **Details** is full width under the context strip, then two columns:
  - The main column holds Needs attention, Agatha and History, then **Close care** at the end when the owner may close an Active or Paused item (not pinned). Needs attention stays visible while the page scrolls.
  - The side column holds Schedule, Absence and observation modules.
- Text and fields keep a comfortable reading width.
- Below the breakpoint, the page becomes one column in the mobile order, with the same components and words.
- On wide screens, Edit is one form column with a live summary beside it: the schedule sentence and the next dates.

## Completing care

| Situation | Mark as done | Then |
|---|---|---|
| Coming up or Due | Done today, straight away | "Done · Add details · Undo" |
| Overdue | Asks **When was this done?** Today · On the scheduled date (11 Sep) · Choose another date | "Done · Add details · Undo" |
| Weight monitoring | Opens the occurrence screen weight field (required weight in the user's unit) or skip-with-reason sheet; completion links one weight entry to the occurrence | **Amends (WEIGHT):** hub record sheet and fulfilment are separate; see weight-monitoring-model |
| Well before its date (more than half an interval early) | Asks "Planned for 12 Mar. Mark it as done today?" (Cancel first) | "Done · Undo" (D-CSM-030) |
| Done after its due date while another date is already planned | Asks what to do with that date (below) | "Done · Undo" |

- **Why overdue care asks (D-CIE-009):** for "after completion" schedules, the done date sets every following date. One tap on 27 Sep for care done on 12 Sep would move the next date by 15 days. The question is asked for every overdue item, so the history stays accurate too.
- **The provider is kept whoever completes it (PEOPLE I12).** The occurrence records the provider of the contact attached to the care item, even when a co-parent or carer who can't see that contact completes it.
- **Add details** offers:
  - a note
  - who performed it (defaults to you)
  - the provider used (defaults to the item's provider)
  - photos and documents
  - the category's occurrence fields
- Vet visits still offer the link to a health issue afterwards (Preserve).
- **Same-day multi-dose (CARE-ITEM-R-012):** when several pending occurrences share a calendar day, the dose selector is intentional (including before scheduled times). A current-day row plus a future-day head uses completion-date confirmation instead — do not route all pending rows through missed-dose review.
- **Mobile due preview (CARE-ITEM-R-013):** below the mobile breakpoint, a completed row stays in its preview slot with inline Undo after the date sheet; cache only masks in-flight refresh — server remains source of truth.
- **Next date from the vet:** after completing, "Next: 11 Sep 2027 · Change".
  - A date within one interval is a normal Change date.
  - A longer one, such as a 3-year rabies booster, asks "Change the interval from now on?" and changes the cadence. A single move can't go past where the next one would have been (D-ACP-009).
- **The next date is shown straight away.** The response carries the item with its new open occurrence; the row moves to its section without a reload (D-CSM-019).
- **Undo** reverses the whole action, including a new next date the app created and any choice below (D-CSM-029).

### Completion requirements (D-CIE-031)

Required inputs appear only on the occurrence screen under **Mark as done**, before **Done**. The server returns `400` when generic `complete` is used for a family that needs another endpoint or payload. Code registry: `server/lib/care/completionRequirements.js` (guard on occurrence commands via `genericCompleteGuard`); Flutter: `completion_requirements.dart`.

| `care_family` | Required input | Endpoint |
|---|---|---|
| `medication` | — | `POST …/occurrences/:occId/complete` |
| `vaccination` | — | `POST …/occurrences/:occId/complete` |
| `parasite_prevention` | — | `POST …/occurrences/:occId/complete` |
| `wellness_review` | — | `POST …/occurrences/:occId/complete` |
| `dental` | — | `POST …/occurrences/:occId/complete` |
| `weight_monitoring` | Weight value > 0 (observation on wire) | `POST …/occurrences/:occId/complete-weight` |
| `grooming` | — | `POST …/occurrences/:occId/complete` |
| `nail_care` | — | `POST …/occurrences/:occId/complete` |
| `other` | — | `POST …/occurrences/:occId/complete` |

Coverage: `test: server/test/care/completionRequirements.test.js`, `test: flutter_app/test/features/care_item/domain/completion_requirements_test.dart`.

### Done after the due date, with another date waiting (D-CSM-026)

When care is done late, another planned or scheduled date is waiting, and the gap to it shrank by more than half, the app **does not ask** (revised 2026-10-01):

- The waiting date is **kept**, unless the care item remembers another choice in Advanced settings, **If done after the due date**: Keep · Skip the next date · Move this and following. A remembered choice that doesn't fit this completion falls back to Keep.
- The confirmation says so and offers a way to change it: "Apoquel done · Undo — Next stays 18:00 · Change". **Change** opens Change date on the waiting date (**This and following** moves the series).
- No wording about whether that is safe (D-CIE-004).

```mermaid
sequenceDiagram
  participant U as Pet parent
  participant A as App
  participant S as Server
  U->>A: Mark as done
  A->>S: complete {completed_on}
  Note over S: no choice sent: remembered choice if it fits, otherwise Keep
  S-->>A: 200 {entry with open_occurrences, next_choice_applied, undo_token}
  A->>U: Done · Undo, plus "Next stays … · Change" when a choice was applied
```

### Plan another date (D-CSM-025)

- **Change date** moves a date; **Plan another date** adds one (a booster, a booked visit, an extra dose).
- Planned dates come first: the schedule rule adds a date only when nothing is planned.
- A date within half an interval of another open date asks first: "Another date is already planned for 5 Jun. Add this one too?"
- Vaccines: "+ Add a booster date" under the first due date. First dose 1 Jun, booster 1 Jul, then yearly: the booster follows the first dose, and the yearly date counts from the booster.
- After it's done: when a later date is open together with an earlier one, the app opens the Care Item view so each date can be marked done, skipped or moved on its own. A completion request without `earlier_choice` keeps the earlier date open.

## Care date screen

Leaf route for one calendar date of care (`OccurrenceScreen`). Shell: `ExperienceShellScaffold` + `CareItemDetailCanvas` (D-OSM-001). App bar title **Care date** (D-OCC-001). No ⋯ menu on this screen (D-OCC-016). **Plan another date**, **Pause until**, and stub **Add note** stay on Care details only (D-OCC-OUT-1).

### Layout (v4 four blocks, CARE-ITEM-D-001)

Phone column order: **Context** → **Schedule** (includes Away when applicable) → **Complete** → **Neighbours** → **Recorded-by** footer when applicable (CARE-ITEM-R-022). No section labels **Status** or **Actions** (D-OSM-008).

**Wide (≥ `kCareItemTwoColumnBreakpoint`, 900px):** Blocks 1–2 full width; **Complete** and **Neighbours** share one row (flex 3:2) when neighbours render; otherwise **Complete** is full width.

1. **Context** (`OccurrenceCareContextCard`, CARE-ITEM-R-017, CARE-ITEM-D-002, CARE-ITEM-D-003) — pet avatar (tap → pet profile) + pet name; linked care name (`occurrence_care_name_link` → Care details); dose line; strength/form for medication families; care-family icon + category label. No recurring/planned icon on the leaf. No **View care details** link.
2. **Schedule** (`OccurrenceScheduleSection`, CARE-ITEM-R-018) — **Due** row with scheduled datetime and status pill; open rows: icon **Change date** (`occurrence_reschedule`) and text **Skip** (`occurrence_skip`); read-only carer when set; **Away** subsection when the date intersects an absence (D-OCC-014, D-OCC-015). Closed rows: **Reopen** / **Undo** when `canUndoHere` (CARE-ITEM-D-005; label from `lastAction.type`, never “Re-open”, D-OCC-011).
3. **Complete** (`OccurrenceCompleteCareModule`, CARE-ITEM-R-019, CARE-ITEM-D-006, CARE-ITEM-D-007) — open: inline **completion date** (`occurrence_field_completion_date`, default `min(due_date, as_of.date)`); **scheduled time** read-only (`occurrence_scheduled_time_read_only`); weight when required; full-width **Mark as done** (`occurrence_done`). After-it's-done overdue on the leaf uses the inline date — **no** DN-3 sheet (`onOccurrenceScreen`). Off-leaf shortcuts still use DN-3 when applicable. Done / skipped / closed–not-recorded use `OccurrenceClosedActions`.
4. **Neighbours** (`OccurrenceNeighborsModule`, CARE-ITEM-R-020, CARE-ITEM-D-004) — `GET …/occurrences/:occId` returns `previous_occurrence` / `next_occurrence` (chronological stored rows). Empty slots show neutral copy. Chevron opens the adjacent occurrence via **replace** route (`replaceOccurrenceScreen`); analytics `occurrence_neighbor_opened`. Narrow width (&lt;360px) or large text scale stacks previous/next vertically.

Pet avatar loads via `petByIdProvider` (skeleton until resolved).

**Post-command navigation (D-OSM-011):** Mark as done, Skip, and Reschedule call `onChanged` → reload; **do not** pop the Care date route on success.

### State and actions

| State | Change date | Primary actions |
|-------|-------------|-----------------|
| Open (due / overdue / upcoming) | Yes (schedule block) | **Mark as done** (Complete); **Skip** (schedule) |
| Open not recorded | Yes (forward-only) | **Mark as done**; **Skip** — not **Record as done** |
| Closed not recorded | No | **Record as done**; **Confirm not done** (D-OCC-017) |
| Done | No | Editable completion date; **Undo** when `canUndoHere` (D-OCC-011, D-OCC-012) |
| Skipped | No | Read-only; **Undo** when `canUndoHere` |

When the series is **finished** and `!canUndoHere`, show static copy only — no disabled Undo (D-OCC-013).

### Analytics and tests

| Kind | Names |
|------|--------|
| Analytics events | `occurrence_screen_opened`, `occurrence_neighbor_opened`, `care_completion_date_changed`, `care_stack_resolved` |
| Widget / E2E keys | `occurrence_screen`, `occurrence_care_context_card`, `occurrence_care_name_link`, `occurrence_schedule_section`, `occurrence_neighbors_section`, `occurrence_neighbor_previous`, `occurrence_neighbor_next`, `occurrence_field_completion_date`, `occurrence_reschedule`, `occurrence_done`, `occurrence_skip`, `occurrence_undo`, `occurrence_confirm_skip`, `occurrence_recorded_attribution` |

BDD: `flutter_app/test/bdd/features/care_date_screen.feature` · E2E: `e2e/playwright/tests/care.date.spec.ts` · Page object: `e2e/playwright/pages/occurrence.page.ts`.

### Care date decision log

| ID | Decision | Status |
|----|----------|--------|
| D-OCC-001 … D-OCC-017, D-OCC-OUT-1 | See rows below (2026-10-06 delivery) | Live |
| D-OSM-001 | `ExperienceShellScaffold` + `CareItemDetailCanvas`; app bar **Care date** | Live |
| D-OSM-007, D-OSM-008, D-OSM-009, D-OSM-011 | No `{n} open`; no Status/Actions labels; l10n; stay on route after commands | Live |
| D-OSM-002, D-OSM-003, D-OSM-006, D-OSM-010, D-OSM-012, D-OSM-013 … D-OSM-016 | b20d identity / next-open module layout | Superseded by CARE-ITEM-D-001 … D-004 (2026-10-14) |
| CARE-ITEM-D-001 | Four blocks 1→2→3→4 on phone and wide (2026-10-14, plan care-date-blocks-v4-e8f1) | Live |
| CARE-ITEM-D-002 | Pet avatar on Block 1 navigates to pet profile (2026-10-14) | Live |
| CARE-ITEM-D-003 | No recurring/planned icon on Care date leaf (2026-10-14) | Live |
| CARE-ITEM-D-004 | Previous/next chronological neighbours on wire; empty copy; replace navigation (2026-10-14) | Live |
| CARE-ITEM-D-005 | **Reopen** = undo when `canUndoHere`; completion-date change keeps `careUndoDateChange` (2026-10-14) | Live |
| CARE-ITEM-D-006 | Leaf completion uses inline date; DN-3 sheet only off-leaf (2026-10-14) | Live |
| CARE-ITEM-D-007 | Default completion date `min(due_date, as_of.date)`; scheduled time read-only; R-021 deferred (2026-10-14) | Live |
| CARE-ITEM-D-008 | Occurrence route builder keys `OccurrenceScreen` by `occurrenceId` so consecutive `replaceOccurrenceScreen` hops reload data (go_router page reuse) | Live |
| CARE-ITEM-D-009 | **Recorded-by** footer after neighbours: uses server `marked_at` (24h `HH:mm`, calendar `dd MMM yy`) and `marked_by_name`; ✓ for Done, ⏭ for Skipped; no footer for open or system-closed Not recorded; History attribution detail moves off list rows (#2056) | Live | 2026-11-08 | #2145 |
| CARE-ITEM-D-010 | **History pills:** one due line (plus linked weigh-in weight on completed rows) + status icon + close calendar date only when the close day differs from the due day; no status words; pop-up lists all `status=past` rows with lazy `ListView`; **See history** only when count exceeds inline cap; title **History** | Live | 2026-11-25 | #2056 |

Historical D-OCC / D-OSM detail (2026-10-06): D-OCC-001 App bar **Care date**; D-OCC-006 Reschedule this occurrence only; D-OCC-014 … D-OCC-015 Away; D-OCC-016 No ⋯ menu; D-OCC-OUT-1 series actions on Care details only. v1 acceptance: plan `occurrence-screen-context-6b05.md`.

## Absences

### Where the user sees conflicts

Absence conflicts attach to **dates**, not abstract care items:

| Surface | Shows |
|---------|--------|
| **Needs attention** (each open occurrence row) | Short line when that occurrence's date intersects an upcoming absence |
| **Absence module** (care item) | Trip summary + two actions (below) for the primary upcoming absence |

Tone is **neutral** (not red "plan needed"). Copy names the **concrete date** where possible.

### Care item — two actions

When affected and not yet resolved:

| Action | Behaviour |
|--------|-----------|
| **Keep with {carer}** (or **Keep during absence** when no carer) | Saves resolution **`keep_date`** (+ optional **`looked_after_by`** from the pet's carer on the trip) |
| **Review date** | Opens the date directly (it is always a real occurrence, D-ACP-011) with **Change date**, **Skip** and **Postpone** |

**Move before / move after** are not separate buttons. After **Change date**, the server stores **`move_before`** or **`move_after`** when the new date falls outside the absence window (inferred from dates). **Move after return** is **Postpone until** the day after return (`reason: absence`, D-CSM-028) — the same command as Pause. Accepting an away-plan planner suggestion uses the same reschedule path and syncs the resolution.

**Nothing needed** (trip deferral without skipping) remains in the resolution enum for edge cases; primary UX for "drop this instance" is **Skip** on the occurrence.

### When a care item is affected

A care item is affected when the away plan lists it (R-A1):

- its open occurrence is overdue
- its open occurrence is due before you leave
- it has a scheduled, planned or estimated date inside the absence

The Care Item and the away plan use the same calculation, so they never disagree.

### What is stored: the resolution (D-CIE-012, D-CIE-013)

A resolution is stored only when someone makes a decision for one care item and one absence. It covers every date of that item inside the absence. A week of daily medication is one resolution, not seven.

| Field | Meaning |
|---|---|
| Decision | **Keep the date** · **Move before** · **Move after** · **Nothing needed** |
| Looked after by | Optional. A contact or household member. The suggestion is the pet's carer on the absence (D-CIE-014) |
| Absence note | Optional note for this item on this trip, e.g. "The tablets for this trip are in labelled bags" |
| Documents | Optional. They join the absence's handover scope (People D7) |
| Dates decided for | The item's dates inside the absence when the decision was made. Used to notice changes |

- **Keep the date** covers both "Jamie will do it" and "the vet does it at the booked appointment".
- **Move before** and **Move after** are stored **after** a successful **Change date** or **Postpone until** when the new date is before leave or after return (R-C2–R-C4, R-C8). **Review date** opens the real occurrence directly (D-ACP-011); nothing needs creating first.
- A date **planned** inside the trip (Plan another date) is a real occurrence and can be looked after by the pet's carer.
- **Nothing needed** records deliberate trip-level deferral; **Skip** on the occurrence is the usual way to drop one in-window instance.

### What is worked out when read

| Shown | When | Example |
|---|---|---|
| Nothing due | The pet has an upcoming absence, but this item isn't affected | "Away 3–10 Oct · nothing due while you're away" |
| Not reviewed yet | Affected, with no resolution | "Due 6 Oct, while you're away · Not reviewed yet", with **Keep with Jamie** and **Review date** |
| Resolved | A resolution exists and still matches the facts | "Jamie will handle this on 6 Oct" · "Moved to 2 Oct, before you leave" · "Nothing needed this time" |
| Needs review | A resolution exists, but a fact changed | "Jamie can no longer see Buddy's plan. Choose someone else?" · "This moved to 8 Oct since you reviewed it." |

"Needs review" appears when:

- the named person is no longer available (People D18)
- the item's dates inside the absence differ from the dates decided for (a move, a schedule change, or the absence changing once editing ships)
- the decision was Move before or Move after, but a date is still inside the absence, for example because the move was undone

Rules:

- Nothing here is ever red, and there is no "Plan needed" badge. "Not reviewed yet" is neutral (True North #2 and #9, the D-AWAY-002 copy rule).
- Saving an absence never requires resolutions (D-AWAY-010 unchanged).
- Resolved items no longer count as "items to review" in the absence's care coverage. Care coverage stays a worked-out fact (D-AWAY-002).
- One occurrence can still name a different person (People D10). That overrides the resolution for that day only.

### Suggestions and moves

- Care Planner suggestions stay stateless. Accepting one moves the date and saves the resolution as Move before. "Not now" hides it for the session, as today.
- Suggestions follow flexibility strictly (D-ACP-006, R-D4). Manual moves are never blocked (True North #10).
- For clinical care, the copy stays cautious: "This falls during your absence. Review its timing or choose who gives it."

### The carer's view and the handover

- The person looking after it sees, per item:
  - the dates
  - who is doing it
  - the item's Instructions
  - the item's absence note
  - the provider to contact
  - the attached documents
- The handover PDF shows the same, extending the per-pet handover (AW-11).
- Nothing is copied. Instructions, the item's absence note, the per-pet trip note and the whole-trip note each appear once.
- People D21: when someone is named, only they get the reminder. Reaching a carer outside the app needs the reminder track.

### Amendments

| Decision | Change |
|---|---|
| D-AWAY-003 | Amended: per-item resolutions are in scope. The carer per pet stays, and is the suggested "who" |
| D-ACP-010 | Superseded by D-ACP-011: every active item has a real open occurrence, so later dates can be planned and assigned directly |
| D-AWAY-001, D-AWAY-002, D-AWAY-010 | Unchanged: no stored status, facts not verdicts, saving never needs a complete plan |
| People D10 | "Absence plan" now includes per-item resolutions |

## Providers

- A care item can have a default provider (People: "Provider · on the care item").
- **The normal path is a contact.** The picker lists contacts whose role fits the care: vet roles for care at the vet, groomers for grooming. It also offers "Show everyone" and "Add new". Adding a contact needs only a name.
- **A typed name is allowed for now (D-CIE-016).** A typed name:
  - displays like a contact
  - has no phone or email, doesn't appear in a contact's Related care, and can't be chosen as a carer
  - offers "Save as contact"
  - when People ships, is offered for linking to a contact, never merged automatically
- Before People ships, care at the vet can prefill the pet's vet from the Veterinary team.
- The provider used on an occurrence defaults to the item's provider, and is kept as recorded (D-CIE-020).
- The UI label stays **Where** (*Proposed*; see Still open).

## Instructions, notes and documents (D-CIE-011)

| Scope | Holds | Example | Who sees it |
|---|---|---|---|
| **Instructions** (care item) | What's needed to do the care | "Give with food. The blue tablets are in the kitchen cupboard." | Everyone who can do it, including carers |
| **Notes** (care item) | Background for the household | "Ask the vet about changing product next time." | People who manage care items |
| **Occurrence note** | What happened this time | "Ate it in cheese. Slightly sleepy after." | As the occurrence |
| **Absence note** (per item, per absence) | Only for this trip | "For this trip, the tablets are already in labelled bags." | Everyone involved in the absence |

- The per-pet trip note and the whole-trip note already exist and stay.
- Documents follow the same scopes: care item (exists), occurrence (new), absence (People D7).
- Existing `notes` values stay as Notes. Nothing is parsed or moved automatically. Existing `dosage` values become the dose in the Product and dose block. Where that block doesn't apply, they are kept as Instructions.

## Category fields (D-CIE-019)

Categories choose from five shared blocks. Every block field is optional, and completing care never requires one.

| Block | On the care item | On the occurrence |
|---|---|---|
| **Product and dose** | Product name, form, strength, dose (amount and unit), route or method (medication and parasite prevention only) | Amount given (defaults to the dose), product used if different |
| **Visit** | Questions to ask (optional) | Summary, recommendations, follow-up date |
| **Measurement** | — (target/reference weight stays on the pet profile) | Weight in the user's `weight_unit`, stored as kg in `weight_entries` and linked when completing a weigh-in; optional skip reasons (`could_not_weigh`, `pet_unsettled`, `vet_will_weigh`, `other`). Body condition score, 1–9 |
| **Services** | Usual services (multi-select), style notes | Services done |
| **Common** (all categories) | Instructions, notes, provider, documents | Performed by, provider used, note, photos and documents |

| Category | Blocks | Also |
|---|---|---|
| Medication | Product and dose | End date is the existing "repeats until". Reason is the existing health-issue link. Optional skip reason: Refused, Unwell, Vet advised, Other. Optional reaction note |
| Vaccination | Visit | Vaccine name on the item. Brand, batch number (optional) and certificate photo on the occurrence. Next date from the vet (see Completing care). No "expiry": the vial's expiry isn't stored, and "valid until" is the next due date |
| Parasite prevention | Product and dose | Targets: fleas, ticks, worms (multi-select). Optional reaction note |
| Wellness review | Visit, Measurement | — |
| Dental care | Product and dose (home care) or Visit (professional care) | Type: brushing, chew or product, professional check, professional clean |
| Weight monitoring | Measurement | Weigh-in fulfilment and undo follow the unified weight model; history shows linked weights on completed rows (WEIGHT C) |
| Grooming | Services | — |
| Nail care | Services, with fewer options | Method; issue noticed (optional) |
| Other care | Common only | — |

- The View shows only fields with a value.
- Changing category keeps the common fields. Block fields that no longer apply are removed on save, after a confirmation.
- Delivery order: Medication, Measurement and Vaccination first; then Parasite prevention, Wellness review and Dental care; then Grooming and Nail care.

## Lifecycle (D-CIE-018)

| State | Meaning | How it starts | Shown |
|---|---|---|---|
| Active | Normal scheduling | Default | — |
| Paused | No new dates or reminders; hidden from lists; history kept | **Postpone until** without a date (Pause), or with one (resumes by itself on that date) (D-CSM-028) | "Paused since 1 Sep" or "Paused until 12 Oct", and Resume |
| Finished | Nothing more is planned | Worked out: one-off care done, or the end date passed | "Finished · 12 Sep" |
| Archived | No longer tracked | Archive, which replaces "Close event" and closes open occurrences, as Close does today | Muted, with Restore |
| Deleted | Removed | Delete, after a confirmation that suggests Archive when history exists | — |

- Paused items leave Actions. The away plan shows them as "Paused" (R-A9).
- **Resume asks the date (Amends (timing), D-CSM-028):** pre-filled with the date the item would have had without the pause ("This is when it would have been"). After it's done: step from the open date by the interval until on or after today. Fixed schedule: the first series dose on or after now. Resuming never adds the dates that fell during the pause (D-CSM-005).
- **Resuming never closes care by itself (D-CSM-037):** if the pause ends after the end date, the item stays paused. The owner sees "Decide what happens next" with **Change end date** and **Close care**; everyone else sees it is paused. Postponing past the end date warns first. Resuming on a date past the end date asks the owner to confirm, and tells anyone else to choose another date or ask the owner.
- A paused Fixed-schedule item keeps its stack: doses older than three days still close as Not recorded and stay recordable from History.

## Add care

Saved care is edited on Care details, one part at a time (D-CIE-069, D-CIE-071). The form below adds care (D-CIE-027). The category sets defaults for where, priority and schedule type (taxonomy §4.3, D-CSM-020); the pet parent can change them. Changing category updates only the Advanced settings the user has not touched.

| Section | Holds |
|---|---|
| Main | Pet(s) · **Plan something / Record something** · category · name · **dosage (medication only)** · repeat (frequency, times of day) · **Plan → Due date only (required)** / **Record → Completed on only (required)** · vaccination: **+ Add a booster date** · reminder · notes · related health issue |
| **Advanced settings** (collapsed, one-line summary, e.g. "At home · Essential · After it's done · Ask me") | Where · Priority · **Schedule type** (Fixed schedule / After it's done, with the info sheet) · **If done after the due date** (Ask me / Keep the next date / Skip the next date / Move this and following) · Provider · Documents |

- **Plan / Record** is a segmented control; switching hides and clears the other date. The server rejects a planned create with `completed_on`, and a record without it (400).
- Advanced settings: header at least 48 high, the summary is its subtitle and part of its label; it opens and focuses the first error when validation fails.
- Several times of day: After it's done is not offered (D-CSM-020).
- Booster dates show as removable chips ("Remove booster date 1 Jul").
- Category blocks appear after the category is chosen. Empty optional blocks stay collapsed, e.g. "Add dose details".
- "Record what happened" keeps its shorter form (taxonomy §7.2).

- Category blocks appear after the category is chosen. Empty optional blocks stay collapsed, e.g. "Add dose details".
- "Record what happened" keeps its shorter form (taxonomy §7.2).

## Reminders (D-CIE-021)

Today reminders appear only inside the app, only when the app checks, and only by calendar day. The separate track covers, in order:

1. Delivery outside the app (push or email).
2. Reminders at the time of timed care.
3. A follow-up when care isn't done.
4. More than one reminder per item.

Reminders use the pet's home timezone (D-CIE-005). Who gets them follows People D21.

## Vocabulary (EN / FR)

New FR wording is proposed and needs the FR copy pass.

| Concept | EN | FR | Source |
|---|---|---|---|
| Overdue | Overdue | En retard | Existing |
| Due | Due today · Due | Aujourd'hui · À faire | Existing / new |
| Coming up | Coming up | À venir | Existing |
| Not recorded | Not recorded · 3 doses not recorded | Non noté · 3 doses non notées | New (D-CIE-024) |
| Done | Done | Fait | New, replaces "Completed" in status chips |
| Skipped | Skipped | Ignoré | Existing |
| Fixed schedule | Fixed schedule | Calendrier fixe | Existing ARB |
| After it's done | After it's done | Après l'avoir fait | New, replaces "From completion" |
| Schedule type | Schedule type | Type de calendrier | New |
| If done after the due date | If done after the due date | Si c'est fait après la date prévue | New |
| Today · Due soon · Upcoming | Today · Due soon · Upcoming | Aujourd'hui · Bientôt · À venir plus tard | New (D-CIE-025) |
| Today's list | Today's list | La liste du jour | New |
| Morning · Afternoon · Evening · Anytime | Morning · Afternoon · Evening · Anytime | Matin · Après-midi · Soir · À tout moment | New |
| Nothing due today | Nothing due today | Rien à faire aujourd'hui | New |
| Plan another date | Plan another date | Prévoir une autre date | New (D-CSM-025) |
| Add a booster date | + Add a booster date | + Ajouter une date de rappel | New |
| Postpone | Postpone until | Reporter au | New (D-CSM-028) |
| Record earlier doses | Record earlier doses · Given · Not given | Noter les doses précédentes · Donnée · Pas donnée | New |
| Record as given | Record as given | Noter comme donnée | New |
| Estimated next | Estimated next | Prochaine date estimée | New |
| Advanced settings | Advanced settings | Paramètres avancés | New |
| Mark as done | Mark as done | Marquer comme fait | New, replaces "Mark Completed" |
| Change date | Change date | Changer la date | Existing |
| Pause, Resume | Pause, Resume | Mettre en pause, Reprendre | New |
| Archive, Restore | Archive, Restore | Archiver, Restaurer | New, replaces "Close event" |
| Finished | Finished | Fini | New |
| Instructions | Instructions | Consignes | New |
| Not reviewed yet | Not reviewed yet | Pas encore vu | New |
| Keep the date | Keep during absence · Keep with {carer} | Garder pendant l'absence · Garder avec {carer} | New |
| Review date | Review date | Voir la date | New |
| Looked after by | Looked after by | See the People vocabulary | People |



## Out of scope

- Cost
- Vaccination courses (a primary series, then boosters)
- Stock, refills, product expiry
- Tooth charting
- Completion windows, until an owner or vet has a real need for one
- Custom fields (later, reusing the blocks)
- Checking a product's weight range against the pet's weight (a clinical inference, under CIM rules)
- A per-item flexibility override (deferred, per the Away Care Planning plan §8)

## Remediation — not recorded stale open (In delivery)

**Symptom:** User sees Not recorded rows but Mark done / Skip / bulk commands return `occurrence_not_open` while reads still list those rows as `pending`.

**Root causes (folded from former bug spec):**

1. **Read vs command:** list/read paths returned raw `pending` rows; commands run `syncOpenOccurrences` first and may close slots outside the three-day window before acting.
2. **Rollback trap:** failed commands roll back catch-up inside the transaction, so the UI never heals until care tick.
3. **Bulk all-or-nothing:** one stale id blocks the whole `resolve-stack` request.
4. **Host TZ on PostgreSQL `DATE`:** primary production cause on some hosts — calendar dates must not shift with server local timezone (see `server` DATE parsing / §8 fix in merged history).

**Remediation requirements (CARE-ITEM-R-011):** calendar-safe DATE reads; align open list with command pre-sync (or commit catch-up before rejecting); partial bulk success or pre-flight open set; Flutter maps 409 to reload; expose **Record as given** for closed Not recorded where server already supports it. Integration coverage: `server/test/db/careOccurrences.staleOpen.integration.test.js`. Ops: [care-tick.md](/docs/ops/care-tick.md).

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| CIH-1 — When strip shows Finished chip then `status == completed` maps to Finished (proxy for shipped header programme) | CARE-ITEM-R-001 | test: flutter_app/test/features/care_item/presentation/detail/care_item_context_strip_test.dart#Finished when status is completed |
| CIH-2 — When route is loading, error, or pet not found then App bar still shows `careItemScreenTitle` | CARE-ITEM-R-001 | test: flutter_app/test/features/care_item/presentation/detail/care_item_detail_screen_test.dart#CIH-2 shows Care details title while pets load; test: flutter_app/test/features/care_item/presentation/detail/care_item_detail_screen_test.dart#CIH-2 shows Care details title when pet is missing; test: flutter_app/test/features/care_item/presentation/detail/care_item_detail_screen_test.dart#CIH-2 shows Care details title while entry loads |
| CIH-3 — When item paused then Strip shows Paused chip | CARE-ITEM-R-002 | test: flutter_app/test/features/care_item/presentation/detail/care_item_context_strip_test.dart#Paused when status is paused |
| CIH-4 — When active then No strip status chip | CARE-ITEM-R-002 | test: flutter_app/test/features/care_item/presentation/detail/care_item_context_strip_test.dart#null when active |
| CIH-5 — When series closed or completed then Finished chip only; never Archived without `closed_reason` | CARE-ITEM-R-002 | test: flutter_app/test/features/care_item/presentation/detail/care_item_context_strip_test.dart#CIH-1 / CIH-5 Finished when status is completed; test: flutter_app/test/features/care_item/presentation/detail/care_item_context_strip_test.dart#CIH-5 closed labels use Ended or Closed by you, never Archived |
| AG-3 — When Overdue items in agenda then Listed first in Today | CARE-ITEM-R-003 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#AG overdue first, then today by time group, due soon, upcoming |
| AG-7 — When Fixed-schedule stack then One row with count + Review | CARE-ITEM-R-005 | test: flutter_app/test/features/care_item/domain/care_agenda_test.dart#a stack is one overdue row with its count (DN-1b) |
| STACK-1 — When overdue and not recorded then `startedOccurrences` includes them; coming up does not | CARE-ITEM-R-008 | test: flutter_app/test/features/care_item/domain/stack_rule_test.dart#overdue and not recorded have started; coming up has not |
| STALE-1 — When care item read runs catch-up then Stale Sep 30 slots drop on Oct 4 (NR-1) | CARE-ITEM-R-011 | test: server/test/db/careOccurrences.staleOpen.integration.test.js#NR-1 care item read commits catch-up and drops Sep 30 slots on Oct 4 |
| DOSE-1 — When two pending doses same calendar day then Selector opens; future-day head uses date confirmation not missed stack | CARE-ITEM-R-012 | manual — occurrence_stack_sheet widget test removed on main; stack selector coverage deferred |
| MOB-1 — When mobile row marked done then Item stays in preview with Undo until server refresh completes | CARE-ITEM-R-013 | manual — optimistic mobile-row Undo preview has no stable widget harness |
| NBR-1 — When Care date neighbour replace hops A→B→C then Each screen loads that occurrence; Previous returns to B | CARE-ITEM-R-020 | test: flutter_app/test/features/experience/presentation/care_item/occurrence/occurrence_neighbor_go_router_test.dart#replace neighbour hops reload occurrence data through two next and one previous |
| PAUSE-1 — When item is paused with open occurrences on Care item view then Paused banner only; no per-occurrence or bulk action keys | CARE-ITEM-R-026 | test: flutter_app/test/features/care_item/presentation/detail/care_item_detail_body_paused_test.dart#paused scheduled item routes to the banner with no actions; test: flutter_app/test/features/care_item/presentation/detail/care_item_dates_section_test.dart#paused item with open occurrences shows only the paused banner |
| Given household scope on compact Care, when the screen loads with eligible pets, then every rail card appears selected and no All pets picker is shown. | CARE-ITEM-R-030 | test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail_scope_test.dart#household All shows every rail card selected with no pet query |
| Given compact Care with eligible pets, when a pet is tapped from household scope, then only that pet is selected; later taps add or remove pets, scope and `?pet=` stay aligned, and removing the last pet restores household all. | CARE-ITEM-R-030 | test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail_scope_test.dart#first tap selects one pet, later taps add and remove |
| Given compact Care with one or more selected cards, when the rail is shown, then each selected card has a profile panel that opens that pet's profile by tap, Enter or Space without changing the selection. | CARE-ITEM-R-030 | test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_selector_test.dart#profile panels name their pet and leave the status uncovered |
| Given compact Care pet cards, when a photo is available, then it takes precedence on the card. A missing or failed photo uses the species fallback. | CARE-ITEM-R-030 | test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail_scope_test.dart#Care portraits preserve photos and handle unavailable images |
| Given compact Care below 600 px, when the summary row is shown, then the Filter control shares the overdue · due today row (or stacks below on narrow or large text). | CARE-ITEM-R-030 | test: flutter_app/test/features/experience/presentation/screens/pet_care/compact/care_compact_pet_rail_scope_test.dart#Filter sits on the summary row beside overdue copy |
| EDIT-1 — When Name or Notes are edited in Details then Only changed fields are saved; a conflict, failure or slow save keeps the draft | CARE-ITEM-R-034 | test: flutter_app/test/features/experience/presentation/care_item/edit/care_details_editor_test.dart |
| EDIT-2 — When the reminder is edited then It is saved alone, without Undo, and a newer reminder is explained before it is replaced | CARE-ITEM-R-033 | test: flutter_app/test/features/experience/presentation/care_item/edit/edit_schedule_editor_test.dart |
| EDIT-3 — When More details is saved then Only the changed fields are sent; a provider the person can't see is kept unless cleared | CARE-ITEM-R-033 | test: flutter_app/test/features/experience/presentation/care_item/edit/more_details_editor_test.dart |
| EDIT-4 — When documents are managed then Files are added or removed at once; people who only log see files without the action, and no empty section | CARE-ITEM-R-033 | test: flutter_app/test/features/experience/presentation/care_item/edit/care_documents_editor_test.dart |
| EDIT-5 — When an old edit link is opened then Care details open for that care | CARE-ITEM-R-033 | test: flutter_app/test/features/health_tracking/health_event_routes_test.dart |
| EDIT-6 — When the session ends during an edit then Nothing is saved, and the person goes to sign-in without a question about the draft and comes back to the same care | CARE-ITEM-R-034 | test: e2e/playwright/tests/care.detail-editing.spec.ts#Signing in again after the session ends during an edit |
| EDIT-7 — When any care editor or the delete question is open then Text contrast, 48 px targets, names, keyboard focus and large French text on a 320 px phone meet the accessibility rules (shared checks, used by each editor test) | CARE-ITEM-R-033 | test: flutter_app/test/features/experience/presentation/care_item/edit/care_editor_test_support.dart |
| EDIT-8 — When the care editors open in the web app then axe finds no serious problem | CARE-ITEM-R-033 | test: e2e/playwright/tests/care.a11y.spec.ts |
| EDIT-9 — When the next dates appear and the dialog grows then Screen readers still reach Cancel and Save | CARE-ITEM-R-033 | test: flutter_app/test/features/experience/presentation/care_item/edit/edit_schedule_editor_test.dart |
| DEL-1a — When the owner deletes care then It is named and confirmed first, and they return to where they came from; a refusal keeps it open | CARE-ITEM-R-032 | test: flutter_app/test/features/experience/presentation/care_item/edit/delete_care_test.dart |
| DEL-1b — When anyone else deletes care, or the care is closed, then The server refuses and nothing changes | CARE-ITEM-R-032 | test: server/test/db/careItemAccess.integration.test.js |


## Still open

- [x] **1. Resume on a date.** Resolved 2026-09-29 (D-CSM-028): Resume asks the date, pre-filled with the date it would have had without the pause.
- [ ] **2. A shortcut on the away plan.** A single, confirmed action: "Jamie handles the rest as scheduled". It would record Keep the date · Jamie for every **affected** item not yet reviewed for that pet (never auto-move).
- [ ] **3. No upcoming absence.** Hide the Absence section (*proposed* in mockups), or show one quiet line?
- [ ] **4. The "Where" label.** Keep "Where" (*proposed*), or rename to "Care setting"?

## Related

| Kind | Link |
|---|---|
| Scheduling (CSM) | [care-schedule-management.md](/docs/domains/pet_care/features/care-schedule-management.md) |
| CSM timing + case matrix | [care-schedule-management.md](./care-schedule-management.md) |
| UI spec for the Care Item view and agenda | [care-item-view-ui.md](/docs/design/care-item-view-ui.md) |
| Away Planning decisions (D-AWAY) | [away-planning-decisions.md](/docs/domains/pet_care/changes/away-planning-decisions.md) |
| Away Care Planning decisions (D-ACP) | [away-care-planning-decisions.md](/docs/domains/pet_care/changes/away-care-planning-decisions.md) |
| Away Care Planning requirements (R-A, R-C, R-D) | [away-care-planning-delivery-plan.md](/docs/domains/pet_care/changes/away-care-planning-delivery-plan.md) |
| Carer model and handover | [away-planning-carer-model.md](/docs/domains/pet_care/features/away-planning-carer-model.md), [away-planning-per-pet-handover-spec.md](/docs/domains/pet_care/changes/away-planning-per-pet-handover-spec.md) |
| Care Context | [care-context.md](/docs/domains/pet_care/features/care-context.md) |
| Categories, where, priority | [care-classification-taxonomy-spec.md](/docs/domains/pet_care/changes/care-classification-taxonomy-spec.md) |
| Weight | [weight tracking specs](/docs/domains/weight_tracking/features/specs.md) |
| Dates on the wire | [calendar-dates.md](/docs/architecture/calendar-dates.md) |
| Values, tone, terms | [true-north.md](/docs/design/true-north.md), [copy-tone.md](/docs/design/copy-tone.md), [terminology.md](/docs/design/terminology.md) |
| People & Care Team | [people-care-team.md](/docs/domains/people/features/people-care-team.md) |
| Historical profile refactor (2026-09-13) | [archive/care-item-model-delivery-plan-2026-09-13.md](../changes/archive/care-item-model-delivery-plan-2026-09-13.md) |

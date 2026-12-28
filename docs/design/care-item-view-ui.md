---
title: Care Item view — UI modules
owner: Design Team
audience: both
status: active
last_updated: 2026-11-08
tags: [design, pet-care, care-item]
---

# Care Item view — UI modules

Canonical **visual** spec for the Care Item detail route (`/pet/:petId/events/:entryId`), the **care agenda** (dashboard, pet profile, All care), its row, the care sheets, the focused editors and the Add care form's Advanced settings. Product copy and field rules remain in [care-item-evolution.md](../domains/pet_care/features/care-item-evolution.md).

## Intent

Operational **care desk** segmentation: warm page canvas, white module cards, clear action hierarchy. Calm — no decorative rainbow; severity uses shared semantic tokens + text.

## Decisions (2026-09-27)

| Topic | Decision |
|-------|----------|
| Relief | **Border-first** white modules on warm canvas; optional subtle shadow on web only (default off in v1) |
| Pet context | **Context strip** on warm canvas (compact pet tile + care name + category icon); scrolls away; wide: full-width strip **above** two columns — see [care-item-evolution.md](../domains/pet_care/features/care-item-evolution.md) (CARE-ITEM-R-001) |
| Icons | **Section headers + stat cells** only; not every metadata row |
| Absence | **`CareAttentionCallout`** tier when slice needs attention; hide section when no upcoming absence (spec open item) |
| Copy | No “View …” title; no “Current occurrence” (D-CIE-001) |

## Tokens (semantic)

| Role | Implementation |
|------|----------------|
| Page canvas | `AppColorTokens.petCareCollection` / `CareSurfaceTokens.collectionBackground()` |
| Module surface | `CareSurfaceTokens.moduleBackground()` (`neutral-50`) |
| Module border | `CareSurfaceTokens.moduleBorder()` |
| Module radius | `CareSurfaceTokens.collectionRadius` (16) |
| Hero inner radius | `CareSurfaceTokens.actionRadius` (12) |

Document hex values only in [`tokens.md`](./tokens.md) when promoted globally; Care Item v1 uses existing care-surface tokens.

## Module map (mobile order)

1. **Pet context** — context strip on canvas (not a module): **`CareItemPetContextTile`** (dashboard `UnifiedPetTile` unchanged) + care name (typography per spec D-CIH-014, 600 px shell breakpoint) + decorative `CareFamilyIcon` + optional chip (**Finished** or **Paused**; no Archived chip until API). Stacked layout per spec §5.2.1. `openPetDetail`. Canonical: [care-item-evolution.md](../domains/pet_care/features/care-item-evolution.md).
2. **Details** — definition-list rows; **no duplicate recurrence** (schedule owns rhythm). Header action **Edit details**; **More details** at the end of the card, both opening from labelled buttons. Editing: Name and Notes fields at the top of the card, then Cancel and Save.
3. **Needs attention (hero)** — lists every **open occurrence** as a line (date · status · trailing Done). **Stack** (≥2 started open dates on Fixed schedule): all lines + **Mark all as done** / **Skip all** (one `resolve-stack`, one Undo). The **leading** date has a **Change date** text button under it, end-aligned. Occurrence line tap opens the **Care date** screen; Done follows `decideDone` (one tap unless weight/date/early dialog). Paused: "Paused since …" / "Paused until …" + Resume.
4. **Absence** — module or callout; resolution actions inside module body. Above Schedule when it needs a decision, otherwise below.
5. **Schedule** — header action **Edit schedule**; body = stat grid (Repeat · Schedule type · Reminder) + next date. One-time care has no Schedule type cell.
6. **Documents** — header action **Manage documents**, or **Add document** alone when empty; horizontal read-only strip; hidden when empty for people who can't add files (D-CIE-071); loading shows strip progress in module.
7. **History** — inset one-line pills for past occurrences when any qualify; **No history yet** otherwise; **See history** only when more rows exist than the inline cap (opens pop-up with full list).

## Web (≥ `kCareItemTwoColumnBreakpoint`)

| Main column | Side column |
|-------------|-------------|
| Needs attention, Agatha (when present), Documents (when shown), History | Schedule, Absence, Observation |

Pet context and Details: full width above the two-column row, in that order (not in the side column). Canonical: [care-item-evolution.md](../domains/pet_care/features/care-item-evolution.md).

## Care date screen (leaf)

Route `/pet/:petId/events/:entryId/occurrences/:occurrenceId` — one occurrence, one confirmation surface (D-CIE-037). **Care Item** Needs attention rows, stack bulk actions, and trailing **Done** are **shortcuts** to the same per-date APIs; they do not replace the leaf screen for review, Away, weight, or off-leaf DN-3 completion-date prompts.

| Surface | Role |
|---------|------|
| Care date | v4 leaf: **Context** → **Schedule** (Due, icon reschedule/skip, carer, absence) → **Complete** → **Neighbours** (chronological previous/next) |
| Care Item Needs attention | Shortcut rows + **Change date** under the leading date; line tap opens Care date |
| Agenda list rows | Open **Care details** only (D-CIE-035) |

Visual tokens match Care Item modules (`CareItemModule`, warm canvas). Semantics keys include `occurrence_care_context_card`, `occurrence_schedule_section`, `occurrence_neighbors_section`, `occurrence_neighbor_previous`, `occurrence_neighbor_next`, `occurrence_reschedule`, `occurrence_skip`, `occurrence_done` — see [care-item-evolution.md § Care date screen](../domains/pet_care/features/care-item-evolution.md#care-date-screen).

## Focused editors

`CareEditorFrame` holds every focused care editor (Change date, Edit schedule, More details, Manage documents): a bottom sheet below 600 px, a dialog of at most 520 px from there. Title, then the care and pet names, the fields, and Cancel / Save fixed at the bottom so they stay reachable with the keyboard open or large text. A changed draft asks before Cancel, Escape, Back, an outside tap or a swipe on the handle closes it. Focus moves into the editor and returns to the button that opened it. Previews and errors are announced.

- **Review step** (Edit schedule): same frame, title **Review the change**; the secondary button reads **Keep editing** and Back does the same.
- **Manage documents** saves each file at once, so its only button is **Close**.

## Components (Flutter)

| Widget | Path |
|--------|------|
| `CareItemModule` | `pet_care/.../care_surface/care_item_module.dart` |
| `CareItemSectionHeader` | `care_item_section_header.dart` |
| `CareItemStatCell` / `CareItemStatRow` | `care_item_stat_row.dart` |
| `CareItemDetailRow` | `care_item_detail_row.dart` |
| `CareItemStatusPill` | `care_item_status_pill.dart` |
| `CareItemDetailCanvas` | `care_item_detail_canvas.dart` |

## Acceptance (implementation)

- [ ] Modules use tokens; no ad-hoc `surfaceContainer*` on section roots
- [ ] Needs attention visually dominant; single primary CTA
- [ ] Overdue pill + text (D-CIE-006)
- [ ] Details omit repeated `formatRecurrenceSummary`
- [ ] Semantics headers preserved; actions ≥48dp
- [ ] Widget tests for new primitives

## Care agenda (D-CIE-025, D-CIE-026)

Same component on the dashboard (all pets) and the pet profile (one pet); All care uses the same groups.

| Part | Visual rule |
|------|-------------|
| Sections | **Today** · **Due soon** · **Upcoming** as `Semantics(header: true)` headings; Upcoming collapsed with a count and an expanded/collapsed state |
| Today | Overdue rows first; then **Morning / Afternoon / Evening / Anytime** sub-headings only when ≥ 2 groups have rows, otherwise one **Today's list** heading; done-today rows last, quiet (check + time) |
| Row (R3) | `CareActionRow` in `CareCollectionInsetList`: pet avatar (dashboard only) · name · status + date/time · **one** trailing Done. Row tap opens the **Care Item** view (`care_agenda_row_<entryId>` or `care_agenda_stack_<entryId>` for stacks). Semantics ids stable for E2E |
| Status pill | Tones: coming up (neutral text) · due (warning) · overdue (error + urgency icon) · **notRecorded** (info + icon — new tone) · done (success + check) · skipped (neutral) · paused (neutral + pause icon). Colour never alone |
| Feedback | Button shows progress; the row changes only after the server responds; snackbar "Done · Undo" from the server result (5 s auto-dismiss, close control, middle-grey `snackBarSurface` — bulk stack included). No optimistic completion |
| Orientation | Dashboard line "2 overdue · 3 due today"; zero → "Nothing due today" |
| States | Skeleton while loading (no empty copy); error + Retry; no care → illustrated empty state + Add care |
| Motion | Row moves respect reduced motion |
| Not allowed | Progress bars, rings, "3 of 5", praise |
| Wide | Agenda in the main column, Today first; no side-by-side split of Today |
| Ids | `care_agenda_today`, `care_agenda_due_soon`, `care_agenda_upcoming`, `care_agenda_group_<morning\|afternoon\|evening\|anytime>`, `care_agenda_stack_<entryId>` |

## Care sheets

| Sheet | Layout |
|-------|--------|
| **When was this done?** (overdue) | Today · On the scheduled date · Choose another date; step 1 of the completion sheet |
| **Next date choice** | Retired from the completion sheet — server applies remembered **If done after the due date** (Advanced settings) or keeps the waiting date (D-CSM-026) |
| **Record earlier doses** | Retired — stacks resolve on the Care Item view (`Mark all as done` / `Skip all`) |
| **Early completion** | Dialog "Planned for 12 Mar. Mark it as done today?" · **Cancel** first · Mark as done |
| **Change date** | Date picker + radio **This date only** (default) / **This and following** (Fixed schedule) + preview of the next two dates + existing warnings |
| **Postpone until** | Date field + "No end date (pause)" switch + one-line consequence per schedule type |
| **Resume** | Date pre-filled with the default + "This is when it would have been" |
| **Plan another date** | Date (+ time for timed care); warning when within half an interval of another open date |

All strings in `app_en.arb` + `app_fr.arb`; focus visible; touch ≥ 48dp; `@smoke-a11y` axe scan on the agenda and every sheet.

## Add care form — Advanced settings (D-CIE-027)

- **Main:** pet(s) · Plan something / Record something (segmented; switching hides and clears the other date) · category · name · dosage (medication) · repeat · Due date **or** Completed on (required) · vaccination "+ Add a booster date" (removable chips ≥ 48dp, "Remove booster date 1 Jul") · reminder · notes · health issue.
- **Advanced settings:** expandable header ≥ 48dp; one-line summary as subtitle and in the semantics label ("At home · Essential · After it's done · Ask me"); holds Where, Priority, **Schedule type** (Fixed schedule / After it's done + info sheet), **If done after the due date**, Provider, Documents. Auto-expands and focuses the first error on validation failure.

## Phased delivery

Care occurrences programme (`care-next-occurrence-c1a7`): agenda, row and sheets in child C; form and Care Item view actions in child D.


Execute-plan `care-item-view-ui`: design → primitives → needs-attention → schedule-absence → details-history → web-layout → header-wayfinding → integration-main.

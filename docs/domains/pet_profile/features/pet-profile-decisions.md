---
title: Pet profile decisions
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [pet_profile, decisions]
domain: pet_profile
feature_id: pet-profile-decisions
---

# Pet profile — locked decisions

Product decisions for Pet Care dashboard, pet timeline, events, and vet UX (D17–D24, D34–D38). Other docs reference these IDs instead of restating rationale.

---

## D — "Event" and pet timeline redefinition

| ID | Decision | Status | Phase |
|----|----------|--------|-------|
| **D17** | "Event" (Pet Care dashboard "Upcoming Pet Events", `/pc/events`) means **health events only**: due/overdue health entries, weight entries, and "other" entries. It is a computed/filtered view over existing domain data — **not** a new domain entity. "Add an event" = quick-add sheet routing to the existing health/weight/other-entry forms. | locked | Phase 2 |
| **D18** | The legacy "family events" concept (`family_events` table, `familyEventsRouter.js`, `organisation_pet_timeline.feature`) is **superseded** by a per-pet **Timeline** composed of: (a) human-guardian custody segments (start/end/note/guardian name — name visible only with permission) derived from `custody_transfers` history; (b) fostering-session cards (existing J3 read model, reused as-is); (c) a manual fallback entry (title/description/start/end) fillable by the guardian (human or org) when no system-derived segment exists ("No data" placeholder). Timeline lives on the **pet detail screen**, not the Pet Care dashboard — it is a different feature from D17's Upcoming Pet Events. | locked | Phase 2 |
| **D19** | Remaining `family_events` rows not already migrated by migration `016` are one-time migrated into the new manual-timeline-entries table (preserving notes/dates), then `family_events` table + router are retired. | locked | Phase 2 |

## F — Pet Care-side small features

| ID | Decision | Status | Phase |
|----|----------|--------|-------|
| **D23** | Bulk share = thin Flutter-only multi-select wrapper around the existing single-pet share endpoint (loop per selected pet). No new backend bulk endpoint. | locked | Phase 2 |
| **D24** | Vet detail becomes **display-first** (Call/Email actions visible immediately); a separate edit mode/screen replaces today's edit-first `VetFormScreen` default. | locked | Phase 2 |

## Pet Care Today dashboard contract

| ID | Decision | Status | Phase |
|----|----------|--------|-------|
| **D34** | Pet Care `/pc/home` has exactly three management sections: **My Pets**, **Care Actions** (legacy Due and Overdue), and **Veterinary team** (user-facing label; vet routes unchanged). **Away planning** is a fourth dashboard element — a compact entry tile above those sections (not a management screen or new route). **Today** orientation/prioritisation, when shown, remains separate from both. | locked | Phase 2 |
| **D35** | The dashboard preview is capped at **4 pets** and **5 care items**. Pet previews use bounded rectangular cards with an approximately **96–112 px** photo region, accessible placeholders, and ownership/status text or icon support. **Veterinary team** uses uncapped warm clinic cards with initials avatars and optional linked-pet previews. | locked | Phase 2 |
| **D36** | Pet Care Today is presentation-only over existing providers and helpers. Ownership/relationship semantics, due ordering, server-authoritative completion/undo, retryable error states, existing routes, and global notifications remain unchanged. "Events" continues to mean computed health/weight/other care entries under D17, never a new generic event entity. | locked | Phase 2 |
| **D37** | A five-tab bottom bar, universal Add action, and new Today route are deferred from this branch. They require a separate decision covering shared Pet Care/Shelter shell semantics, root/back/deep-link behavior, Add scope and permissions, accessibility, and native portability. | deferred | Future navigation decision |
| **D38** | **Pet Care** is the canonical product name for the individual-carer workspace (peer to **Shelter**). **My Pets** names only the dashboard pet-rail section (owned/fostered/shared preview), not the workspace. Dashboard due-items block: eyebrow **CARE ACTIONS** (FR **SOINS**), link **All Actions** (FR **Tous les soins**). Bottom nav tab **Actions** (FR **Soins**). Workspace routes migrate `/pc/*` → `/pc/*`; wire `pet_care` replaces `guardian` for experience scope. Custody **guardianship** legal terms in [org-custody-model.md](/docs/domains/shelter/features/org-custody-model.md) are unchanged. Full map: [Pet Care domain README — Wire and code map](/docs/domains/pet_care/README.md#wire-and-code-map). | locked | Pet Care rename |

**D34 note:** Section titles in D34 used "Due and Overdue" for the care block; **D38** supersedes that label with **Care Actions** / **Actions** nav. **My Pets** and **Veterinary team** unchanged (D-AWAY-012).

**D34 / D38 amendment (2026-12-29, [NAV-L-1](/docs/domains/navigation/features/navigation-decisions.md)):** the due-items block is now titled **Care due today** (FR **Soins à faire aujourd'hui**), its link is **Open Care** (FR **Ouvrir Soins**), and the nav tab is **Care** (FR **Soins**).

## User journeys

User-facing flows for pet carers managing pets in AgathaTrack.

### Pet Care dashboard (landing)

The Pet Care dashboard (`/pc/home`) is a section landing page with three symmetric previews: **My Pets**, **Care due today**, and **Care team**. Each section shows a compact subset and links to the full management screen. Locked brief: [guardian-dashboard-brief.md](guardian-dashboard-brief.md).

### Create and edit pet

Pet carers add pets from the pet list or dashboard, enter profile fields (name, species, breed, photo, vet link), and save. Edits update the pet record; weight edits may create a same-day weight entry (see [weight_tracking](/docs/domains/weight_tracking/README.md)).

### Pet timeline

Pet timeline cards replace legacy family-events terminology (D18). Timeline shows foster placements, health milestones, and profile events on the pet detail view.

### Bulk share

Pet carers select multiple owned pets and open the bulk-share flow from the pets list (D23).

### View pet list and detail

All Pets screen lists owned and foster pets with visual distinction (Pet Care vs Shelter theme on status bar). Pet detail surfaces health, weight, sharing, and timeline sections.

## Implementation reference

### Pet activity model (org sort / preview)

Organisation v2 **last-activity sorting** for the 12-pet profile preview uses a product-layer model distinct from compliance audit (`audit_events`) and guardian timeline (`pet_timeline_entries`). Full specification: [pet-activity-model.md](pet-activity-model.md). Architecture stub (superseded): [/docs/architecture/pet-activity-model.md](/docs/architecture/pet-activity-model.md).

### Pet CRUD validation

- Pets belong to a guardian account; foster pets appear via organisation custody (see organization / fostering domains).
- Calendar dates on the wire use `YYYY-MM-DD` ([calendar-dates.md](/docs/architecture/calendar-dates.md)).

### Pet write API (POST / PUT)

| ID | Decision | Status |
|----|----------|--------|
| **D39** | `POST /api/pets` with a client-supplied `id` that already exists on another user's pet returns **409** `{ error: "Pet id already in use" }` and performs **no** weight side-effect. Same-user id re-post remains an upsert (offline sync). | locked |
| **D40** | `PUT /api/pets/:id` is **partial-safe**: omitted JSON keys retain stored values; explicit `null` clears nullable fields (`organization_id`, `chipId`, and other nullable profile fields). OpenAPI documents **PUT only** (no PATCH). The Flutter client sends the full `Pet` map on save; partial bodies are supported for integrators and scripts. Organisation membership is still enforced when `organization_id` changes. | locked |

| Requirement | Coverage |
|-------------|----------|
| D39 — foreign id conflict | `test: server/test/pets/petCoreCommand.test.js#returns 409 when client id is already owned by another user and does not write weight` |
| D40 — partial PUT preserves fields | `test: server/test/pets/petCoreCommand.test.js#preserves passedAway, chipId, and organization_id when only name is sent` |
| D40 — explicit null clears | `test: server/test/pets/petCoreCommand.test.js#clears organization_id and chipId when explicit null is sent` |

### Sharing section on pet detail

Role-specific sharing UI lives under `flutter_app/lib/features/pet_profile/widgets/sharing/` — see [sharing](/docs/domains/sharing/README.md) for share-link semantics.

### Guardian mobile completion

Due-events preview supports reversible mobile completion with transient cache during refresh (same rules as care-item mobile completion UX).

### Pet Care Today — authority boundaries

Locked decisions **D34–D36** define product boundaries. Implementation must derive presentation from existing authorities only (no new API, schema, or ownership heuristics):

| Dashboard concern | Stable source/authority | Constraint |
|---|---|---|
| Owned, fostered, and shared pets | `PetListController` and `guardian_dashboard_helpers.dart` | Do not infer ownership or eligibility from visual state. |
| Pet card relationship/status | Existing `Pet` fields and `ownership_accent.dart` conventions | Plum/Pet Care and green/foster accents require text or icon support; never colour alone. |
| Due/overdue care items | `healthEntriesNotifierProvider`, `guardianDueEntries`, and existing health entry entities | “Events” means computed health, weight, and other care entries per D17; no generic event entity. |
| Completion and undo | Existing `HealthEntriesNotifier.markTaken` / `undoComplete` flow | The server remains authoritative; preserve optimistic preview and rollback/error semantics. |
| Veterinary contacts | `vetListProvider` and existing vet entities | Keep compact rows and existing display/detail destinations. |
| Global updates | Existing unified notification provider and header bell | Notifications remain global and outside the dashboard section list. |
| Section shell/navigation | `ExperienceShellScaffold` and drawer configuration | Keep Pet Care, Shelter, and Account as the top-level shell model. |

### Pet Care Today presentation foundation

Pure, local adapter for existing owned pets and health entries — no requests, permission inference, or provider-owned collection changes.

- **Inputs:** eligible pets via `PetListController.guardianShellPets`; `HealthEntry` values and an explicit clock for care priorities; explicit screen state for loading/error.
- **Outputs:** `GuardianTodayCarePriorities` (overdue, due-today, reminder-window upcoming; dashboard preview capped at five); `GuardianTodayPetPreview` (attention-first four-pet preview + overflow count); relationship/care-status/screen-state enums for UI consumers.
- **Ordering:** overdue → due-today → reminder-window upcoming; date order and source order break ties. Pet selection follows the same urgency groups, then stable guardian-shell order. Passed-away pets are not presented.
- **States:** `firstUse`, `allClear`, `attention`, `loading`, `partial`, and `error` are distinct; errors must not present as an empty care list.

### Pet Care Today orientation widget

`GuardianTodayOrientation` is the compact, provider-free orientation layer above the three management sections — not a dashboard section, route, or care list.

```dart
GuardianTodayOrientation(
  state: GuardianTodayScreenState,
  summary: GuardianTodayCareSummary?,
  onRetry: VoidCallback?,
)
```

- Pass state and summary from the presentation foundation; do not watch providers inside the widget.
- `summary` is required for `attention` and `allClear`; missing data resolves to `partial`.
- Compose once above My Pets, Care due today, and Veterinary team; no individual care rows; grouped semantic summary for screen readers; retry is the only interactive control (48dp target).

### Dashboard desk framing (D-desk)

Shell and section chrome on `/pc/home` (medium+ viewports) without redesigning row components. Control issue #928; supersedes bottom “All …” links with header-row actions per **D-desk-3**.

| ID | Decision | Status |
|----|----------|--------|
| **D-desk-1** | Nav rail/sidebar uses semantic `surface`; main column uses `background`. No vertical dividers or card-wrapped sidebar. | locked |
| **D-desk-2** | Mobile unchanged: plum app bar + bottom nav; no desktop sidebar framing on &lt;600px. | locked |
| **D-desk-3** | Section chrome: eyebrow title (left) + optional “All …” (right) when a real destination exists. | locked |
| **D-desk-4** | No phantom “All …” links — same gating as today. | locked |
| **D-desk-5** | Open canvas default; no tinted `GuardianDeskSectionCard` shells except Care preview `petCareLight` and optional Fostering org tint. | locked |
| **D-desk-6** | Pets hero rail may omit PETS eyebrow when the rail is the anchor. | locked |
| **D-desk-7** | Dashboard max width **1120px**, floated to the start edge (left in LTR) beside the navigation, not centred; horizontal padding 16 / 24 / 32 by breakpoint is the gap to the navigation. Applies to the Pet Care dashboard and the desk preview. | locked |
| **D-desk-8** | Sidebar active state: one primary channel (colour + optional slim left bar). | locked |
| **D-desk-9** | Out of scope: row component redesign; shell-wide max width on every route; create actions in section headers. | locked |
| **D-desk-10** | Optional non-interactive sketch overlays on wide web only (`assets/dashboard/dashboard-deco-*.png`); `ExcludeSemantics` + `IgnorePointer`. | locked |
| **D-desk-11** | Dashboard sections stack in one column at every viewport width, all inside the D-desk-7 box (the two-column desk is removed; the top contextual section is inside the box too). | locked |
| **D-desk-12** | Contacts (vet team and trusted carers) is removed from the Pet Care dashboard only. Contacts stays available from navigation (`/pc/people`). | locked |

| Width | Nav surface | Canvas | Section chrome |
|-------|-------------|--------|----------------|
| &lt;600px | Plum app bar + bottom nav | `background` full width | Header row; 16px padding |
| 600–839px | Rail `surface` | Column `background` | Header row; 24px padding |
| ≥840px | Sidebar `surface` | Column `background`, max 1120px centered | Header row; 24–32px padding |

### Pet Care Today — action destinations

| User action | Existing destination/behavior |
|---|---|
| Open a pet card | `/pet/:id` |
| Open the full pet collection | `/pc/pets` |
| Open **Manage pets** from Account (compact Care-first, rollout flag on, viewport &lt;600 logical px) | Account → **Manage pets** → `/pc/pets` (same screen as the full collection) |
| Open a care item | Existing health-entry detail/workflow |
| Open all care items | `/pc/events` |
| Complete or undo a care item | Existing `markTaken` / `undoComplete` flow |
| Open a vet row | `/pc/vets/:id` |
| Open all vets | `/pc/vets` |
| Review global updates | Header notification bell/panel |
| Switch top-level experience | Pet Care / Shelter / Account drawer |

### Pet Care Today — characterization tests

Preserve behavior while preview caps change: `guardian_shell_home_content_test.dart`, `guardian_my_pets_section_test.dart`, `guardian_upcoming_events_section_test.dart`, `experience_shell_scaffold_test.dart`, `guardian_dashboard.feature` / Playwright (pending-banner absence). Four-pet preview and Today orientation are implementation requirements in downstream UI slices.

### Tests

- BDD: `pet_profiles.feature`
- Playwright: `pet.profiles.spec.ts`

## Pet tags v1

Private per-user labels for organizing and filtering pets on `/pc/pets`. No sharing integration.

| Layer | Detail |
|-------|--------|
| Data | `pet_tags` (user-owned definitions); `pet_tag_assignments` (many-to-many). Assignments are not cleaned up when `pet_access` is revoked (lazy ignore). CASCADE on user, pet, or tag delete. |
| API | `GET/POST/PATCH/DELETE /api/pet-tags`; `POST/DELETE /api/pets/:petId/tags` (assign/unassign). Client uses `GET /api/pet-tags` with `pet_ids[]` for filter, profile, and manage UI. |
| UI | Account → Preferences → Pet tags (catalog CRUD); Account → **Manage pets** when compact Care-first is active (see action table above); pet profile → tag chips at end of scroll (no section title); `/pc/pets` → tag filter (Match any / Match all). Profiles open with `openPetDetail` / `returnTo` so Back restores the tag filter on Manage pets and compact Care scope and list filters on `/pc/events`. |

| ID | Decision | Status |
|----|----------|--------|
| **PP-D-CF-02C** | Below 600 logical pixels with `careFirstCompactEnabledProvider` on, Account shows **Manage pets** to `/pc/pets`. With the flag off or width ≥600, Account is unchanged. Compact Care no-pets **Add a pet** pushes `/add` with `returnTo` to the current `/pc/events` location; after save, navigation pops or `go`s back to that list. Opening a pet profile from compact Care captures scope, list filters, `?pet=` and scroll offset bound to that origin location; stack pop clears the snapshot; `handleShellBack` fallback restores only when the `returnTo` destination matches the capture. Link priming after restore is single-use and destination-specific (flag, viewport, matching query). | locked |

## Profile facts (server — PR-01)

| ID | Requirement | Status |
|----|-------------|--------|
| **ACJ-PF-001** | `identification_status` / `neuter_status` enum `yes \| no \| unknown` on `pets` (migration `100_pet_profile_facts`) | Live |
| **ACJ-PF-003** | PUT merge: status + dismiss fields + `chip_id` kept when omitted; normalise chip ↔ status per programme | Live |
| **ACJ-PF-004** | Provenance columns `*_status_source`, `*_status_updated_at` on wire + DB | Live |
| **ACJ-PF-005** | View-only PUT → 403; invalid enum → 400 | Live |
| **ACJ-PF-005b** | Org shadow snapshot excludes new status fields (unchanged shadow shape) | Live |

## Profile facts — inline capture (Flutter — PR-03)

| ID | Requirement | Status |
|----|-------------|--------|
| **ACJ-IC-001** | Profile fact capture sheet from **Record** on completeness UI (inset PR-03; Agatha card PR-04+) | Live |
| **ACJ-IC-002** | View-only pet detail (`editProfile` absent) disables Record; no sheet | Live |
| **ACJ-IC-003** | Sheet saves `neuterStatus` / `identificationStatus` (+ optional date or chip id) via pet PUT | Live |

## Profile facts — Agatha completeness cards (Flutter — PR-04)

| ID | Requirement | Status |
|----|-------------|--------|
| **ACJ-AC-001** | Agatha completeness card for chip/neuter; card hidden when status known | Live |
| **ACJ-AC-002** | Agatha message shell + Profile category line | Live |
| **ACJ-AC-003** | Dismiss / Not for my pet → `*_dismissed` only (no `HealthEntry`) | Live |
| **ACJ-AC-004** | Minimal slot policy: no completeness when safeguard or guidance card visible | Live |

## Profile facts (Flutter — PR-02)

| ID | Requirement | Status |
|----|-------------|--------|
| **ACJ-PF-PL-001** | `identificationStatus` / `neuterStatus` on `Pet` + `PetModel` wire (`yes \| no \| unknown`; default `unknown`) | Live |
| **ACJ-PF-PL-003** | Pet form edit PUT preserves status fields when the profile form does not change them | Live |
| **ACJ-PF-PL-004** | Optional `*_status_source` on wire parsed on read; included in `toJson` when set | Live |

## Profile facts — dismiss vs status (PR-04)

| ID | Decision | Status |
|----|----------|--------|
| **ACJ-PF-PL-002** | “Not for my pet” uses `chip_dismissed` / `neuter_dismissed`, not status enums | Live |

## Profile facts — sharing and org views (PR-01)

| ID | Decision | Status | Notes |
|----|----------|--------|-------|
| **ACJ-PF-PL-005** | New identification/neuter status fields excluded from org shadow copy and share preview by default | Live | `orgPetShadow.js` explicit field list; `sharePreview.js` excludes status fields. Authorized `GET /pets/:id` still returns status to users with access; org **redacted** member views were not re-audited in programme closeout. |

Agatha care journey delivery record: [care-intelligence.md](../../pet_care/features/care-intelligence.md) § Agatha care journey — delivery record.

## Pet detail — section titles

Today the pet detail screen (`pet_detail_scroll_body.dart`) renders each block title with a different style. This spec
gives the screen two title levels only, matching the dashboard pattern in
[guardian-dashboard-brief.md](guardian-dashboard-brief.md) § Structural pattern.

| Block | Role | Today | Target |
|-------|------|-------|--------|
| `{Pet}'s care` | Section | Dashboard eyebrow (`PetCareDashboardSectionHeader`) | Unchanged |
| `People around {Pet}` | Section | Hand-built `titleMedium` weight 700 row with **Manage** | Section title + **Manage** as trailing action |
| `Health & history` | Section | `titleSmall` weight 600, muted colour | Section title |
| `Away plans` (when the viewer can plan absences) | Section | Hand-built `titleMedium` weight 700 row with **All absences** | Section title + **All absences** as trailing action |
| `Agatha recommends` | Card title | Agatha card eyebrow | Unchanged |
| `Weight Tracking` | Card title | Insight card title, floating between two sections | Card title, inside **Health & history** |

### Requirements

| ID | Requirement | Status |
|----|-------------|--------|
| **PET-PROFILE-DECISIONS-R-001** | Pet detail has exactly two title levels: **section title** (outside any card) and **card title** (inside a card). No third style. | Live |
| **PET-PROFILE-DECISIONS-R-002** | Every section title on pet detail (`{Pet}'s care`, `People around {Pet}`, `Away plans`, `Health & history`) renders through the shared `PetCareDashboardSectionChrome` in `core/widgets/` — same type style, colour and spacing as dashboard sections. No per-section `Text` styling. | Live |
| **PET-PROFILE-DECISIONS-R-003** | A section-level action sits on the title row as the chrome's trailing link. **Manage** on `People around {Pet}` keeps its key (`pet_emergency_manage_button`), visibility rule (`canManage` and full scope) and 48px touch target; **All absences** on `Away plans` keeps `pet_page_all_absences_link` and its `hasMore` rule. | Live |
| **PET-PROFILE-DECISIONS-R-004** | Every section title is exposed to assistive technology as a heading (`Semantics(header: true)`), provided by the shared widget rather than by each caller. | Live |
| **PET-PROFILE-DECISIONS-R-005** | The weight insight card moves inside **Health & history**: directly under the section title, above the **Health issues** and **Timeline** rows. Card content, tap target (`/pet/{id}/weight`) and empty state are unchanged. | Live |
| **PET-PROFILE-DECISIONS-R-006** | Card titles use sentence case: English `weightTracking` becomes `Weight tracking` everywhere the key is used (card, weight hub screen title, report options). French is unchanged. | Live |
| **PET-PROFILE-DECISIONS-R-007** | `Agatha recommends` keeps the Agatha card eyebrow (`AgathaRecommendationEyebrow`); it is a card title, never restyled as a section title. | Live |
| **PET-PROFILE-DECISIONS-R-008** | `docs/design/system.md` documents the section title (eyebrow) as its own type role, with **system.md** §2.3 token values (weight 700, xs scale, uppercase letter-spacing only when the string is uppercase), and limits `font-size-xl` to card and page-level titles. Ships in the same PR as R-002. | Live |
| **PET-PROFILE-DECISIONS-R-009** | Section titles on pet detail may wrap to two lines instead of truncating, so a long pet name and 200% text scaling stay readable (system.md §2.3). The shared widget's `maxLines: 1` ellipsis is lifted for this use; the trailing action keeps its 48px target and never overlaps the title. | Live |
| **PET-PROFILE-DECISIONS-R-010** | Sections on pet detail use one vertical rhythm: **16px** inset above each section title and **10px** between title and content (`kPetDetailSectionInsetTop` / `kPetDetailSectionTitleGap` in `pet_care_dashboard_section_header.dart`). | Live |

### Acceptance criteria

| Requirement | Given / When / Then | Coverage |
|-------------|---------------------|----------|
| R-002, R-004 | Given a pet with care, people and health data, when pet detail renders, then every section title shares one text style and each is a semantic heading. | test: flutter_app/test/core/widgets/pet_care_dashboard_section_header_test.dart#section title exposes header semantics |
| R-003 | Given a user who can manage the pet's people, when pet detail renders, then **Manage** is on the `People around {Pet}` title row and opens the manage flow; given a user who cannot, then no action is shown. | test: flutter_app/test/features/people/presentation/pet/pet_people_section_test.dart |
| R-005 | Given any pet, when pet detail renders, then the weight card is below the **Health & history** title and above **Health issues**; tapping it opens the weight hub. | test: flutter_app/test/features/pet_profile/presentation/widgets/pet_detail/pet_profile_health_history_section_test.dart#weight insight precedes health destination rows |
| R-009 | Given a pet with a 30-character name and text scale 200%, when pet detail renders, then `People around {Pet}` wraps and **Manage** stays tappable without overlap. | test: flutter_app/test/features/people/presentation/pet/pet_people_section_test.dart#long pet name wraps section title at 200% text scale |
| R-006 | Given the app in English, when the weight card or weight hub is shown, then the title reads `Weight tracking`. | test: flutter_app/test/features/weight_tracking/presentation/weight_hub_screen_test.dart; bdd: weight_tracking.feature |

### Decision log (section titles)

| ID | Decision | Status |
|----|----------|--------|
| **PET-PROFILE-DECISIONS-D-001** | Pet detail section titles adopt the dashboard eyebrow rather than the `font-size-xl` title in `docs/design/system.md`. The eyebrow is already the written dashboard standard and has a shared widget with a trailing action; the design system doc is corrected to match, not the other way round. | Live |
| **PET-PROFILE-DECISIONS-D-002** | Weight is part of **Health & history** on pet detail, not a standalone block between sections. | Live |
| **PET-PROFILE-DECISIONS-D-003** | Titles inside cards (`Agatha recommends`, `Weight tracking`) are a separate, quieter level and are not unified with section titles. | Live |
| **PET-PROFILE-DECISIONS-D-004** | Section title typography follows **system.md** §2.3 (weight 700), not the legacy widget values (w800 / 1.2px tracking on `labelLarge`). | Live |
| **PET-PROFILE-DECISIONS-D-005** | **Unified pet tile** identity and care status (UI/UX §13 #2834 P3): without a photo, show species icon on a neutral surface — not the stock dog-and-cat JPEG; semantics name the pet and species. **Every production pet-photo slot** (tiles, profile header and add/edit preview, Home *Agatha recommends* / Away-plan avatars, care-item and occurrence context, health strips) forwards species and pet name to the shared placeholder: a known species shows its illustration, a null, blank or unrecognised species shows a neutral image icon (never a guessed species, never the JPEG); the artwork scales to the slot (30 px avatar to profile header) with padding; the fallback carries its own localized *No photo for …* label, not *Photo of …*; decorative avatars stay excluded from semantics. The bundled JPEG asset is removed. Line 2 uses actionable copy (`{n} overdue`, **Due today**, **No care planned**, **Up to date**, **Care coming up**) from `PetTileCareSnapshot`, sentence case, up to two lines with ellipsis. Coverage: `test: flutter_app/test/features/pet_profile/presentation/widgets/pet_photo_placeholder_test.dart`, `test: flutter_app/test/features/health_tracking/presentation/widgets/care_event_row_pet_avatar_test.dart`, `test: flutter_app/test/features/experience/presentation/widgets/pet_care_shell_home_content_test.dart`, `test: flutter_app/test/features/pet_profile/presentation/widgets/pet_tile_status_line_test.dart` | Live | 2026-12-01 | #2834 P3 |
| **PET-PROFILE-DECISIONS-D-007** | Per-pet PDF export: sections dialog title names the pet (`careDockReportSectionsTitle`); generation is shared via `pet_report_generation.dart`. Compact Care dock share/print uses `Printing.info()` capability gates (no unsupported share retries; print cancel is not an error), `petReportPreparedHandoffProvider` for web Open retries, honest **Open** / **Download** labels per browser UA, one in-flight export guard with ticketed progress dismissal, and eligibility rechecks through handoff; profile **Download report** keeps download/share behaviour. | Live | 2026-12-13 | #2979 |
| **PET-PROFILE-DECISIONS-D-006** | **Honest async and empty states** (UI/UX §14 #2834 P4): no tracked care → **Start their care routine** (not **All caught up**); caught-up chrome uses **Nothing needs care today** with one navigation affordance (dashboard **All care** header link only — no second button in empty illustration). Weight surfaces (profile insight, care-item observation slot) use tracked entries only; load failures use `AsyncErrorState` + retry, not empty-weight copy; loading uses `LabelledProgress`. My-pets rail omits tile status until care data resolves. **All care** (`PetCareDueEventsScreen`) and pet **Closed care** list use the same load/error chrome (not a bare spinner or raw exception text). Coverage: `pet_care_section_test.dart`, `pet_profile_weight_insight_section_test.dart`, `weight_care_item_section_semantics_test.dart`, `pet_care_upcoming_events_section_test.dart`, `pet_care_due_events_screen_test.dart`, `all_care_list_test.dart`, `closed_care_list_body_test.dart` | Live | 2026-12-01 | #2834 P4 |

**Decision log note:** **Live** on a decision row means product-agreed, not necessarily shipped in the app until linked requirements are **Live**.

## How to use

- Activity model detail: [pet-activity-model.md](pet-activity-model.md)
- Delivery plans: [plans.md](../changes/plans.md)
- Pet Care Today implementation: sections above (D34–D36, presentation foundation, orientation, D-desk)
- Wave 2 issue briefs (historical AC archive, in-delivery): [guardian-ui-wave2-issue-briefs.md](../changes/guardian-ui-wave2-issue-briefs.md)
- Locked dashboard brief: [guardian-dashboard-brief.md](guardian-dashboard-brief.md)
- Guardian journey delivery: [phase-2-guardian-journey.md](../changes/phase-2-guardian-journey.md)

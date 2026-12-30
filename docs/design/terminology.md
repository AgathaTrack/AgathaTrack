---
title: AgathaTrack terminology
owner: Documentation Team
audience: product, design, engineering, content
status: active
last_updated: 2026-12-30
tags: [design, brand, copy, l10n]
---

# AgathaTrack terminology

Canonical relationship and role language for the **active Pet Care product**. Voice and register patterns are in [`copy-tone.md`](./copy-tone.md); product values are in [`true-north.md`](./true-north.md).

Shelter, Fostering, organisation-workspace, and related terms are **not active product vocabulary** after the November 2026 code removal. They may appear in historical docs, legal rows, or retained API fields only. See the [removal record](../engineering/frozen-domains/README.md) and [`mvp-pivot-decisions.md`](../engineering/frozen-domains/mvp-pivot-decisions.md). Do not use frozen-domain words in new Pet Care UI or copy.

## Pet parent (preferred English relationship term)

**Pet parent** is AgathaTrack's preferred English term for the primary person caring for their own pet.

It reflects responsibility, attachment, mental load, and the human–animal bond. It does **not** mean treating pets as human children or adopting a cute “fur baby” brand.

### When to use it

> **In English, prefer “pet parent” in brand, marketing, onboarding, and supportive relationship copy. In operational UI, prefer “you” unless naming the relationship adds clarity.**

| Context | Prefer |
|---------|--------|
| Brand, marketing, onboarding, empty states, supportive copy | pet parent (when a relationship label helps) |
| Forms, schedules, deletes, errors, status labels | **you** |
| Multiple carers involved | precise role terms (below) |

## Role and relationship terms

Use **you** in UI whenever a role label is unnecessary.

When multiple people are involved, use precise care-role language:

| Term | Use when |
|------|----------|
| **care team** | Collective carers for one pet (Away Planning carer concept) |
| **carer** / **caregiver** | General non-owner helper |
| **sitter** | Temporary care arrangement |
| **temporary carer** | Person given app access for one absence. Never "guest" in product copy |
| **carer** | Someone with care-only shared access (`pet_access.role = carer`) — not the pet parent |
| **co-parent** | Shared access with profile/vet/sharing admin (`pet_access.role = co_parent`) — owner minus transfer |
| **Veterinary team** | Pet Care dashboard section and vet detail surfaces — the guardian's veterinary clinics (EN label; FR: *Équipe vétérinaire*). Not the same as **care team** (carers). |
| **veterinary professional** / **vet** | Clinical context |

### People directory (Contacts) — shipped 2026-10-05

EN/FR labels for the People hub, pet profile grouping, and Today desk (see [`people-client-integration-7f3b`](/.agents/plans/people-client-integration-7f3b.md)). **Carer** remains a relationship word; access levels use **Full access** and **Can log care**. Away Planning keeps **care team** / *équipe de soins* for absence carers only.

| Concept | English | French | Notes |
| --- | --- | --- | --- |
| Page title and nav label | Contacts | Autour de vos animaux | EN label; not "care team" (absence carers) |
| Carers section (hub) | Trusted carers | Proches & pet-sitters | |
| Professionals section (hub) | Pet professionals | Leurs pros | |
| Today desk — vet sub-block | Vet team | Équipe véto | Hub list keeps **Pet professionals** |
| Filters | All · Household · Carers · Professionals | Tous · Foyer · Proches · Pros | |
| Pet profile section title | People around {pet} | Autour de {pet} | |
| Pet profile — household group | At home | À la maison | One household per pet on profile |
| Pet profile — carers group | Trusted carers | Proches & pet-sitters | |
| Pet profile — professionals group | Pet professionals | Ses pros | |

### Customer support vs directory contacts

| Concept | English | Notes |
| --- | --- | --- |
| Directory contact | Contact (People hub) | A person or organisation in the user's care network — vets, sitters, etc. API: `/api/people/contacts`. |
| Support request / ticket | Support request · ticket | A customer message to AgathaTrack staff about the product — bugs, billing, privacy. Domain: [customer_support](/docs/domains/customer_support/README.md). |
| Contact (Account menu) | Contact | Account utility that will route to the **support contact hub** (not the People directory). Today: `mailto:contact@agathatrack.com`. |

Do not use "contact" alone in engineering docs without specifying **directory** vs **support**.

Additional rows (add flow, access labels, danger zone) remain in [`vocabulary.md`](../domains/people/features/vocabulary.md) until a follow-up terminology pass.

## Legal, technical, and permission terms

Keep these where required — do not rename technical entities purely for branding:

| Term | Use when |
|------|----------|
| **owner** | Ownership transfer, legal control, FAQ accuracy |
| **custody** | Custody segments, org/legal docs |
| **account holder** | Auth, billing, account management |
| **legal guardian** | Legal guardianship (distinct from Pet Care workspace) |
| **permission role** | API, authorization, sharing ACLs (`carer`, `co_parent`, `foster`) |
| **PetViewerRole.guardian** | Flutter viewer enum for owner viewing own pet — **not** `pet_access.role`; rename to `petParent` deferred |

Legal or technical **guardianship** is separate from Pet Care relationship language. See [pet_care README](../domains/pet_care/README.md).

## Localization

- Do **not** force a literal translation of “pet parent” into other languages.
- Translate the **relationship intent** naturally for the target language and culture.
- All user-facing strings belong in ARB/l10n.
- Localize enum `.label` when touched — `.agents/memory/localization-enum-labels.md`.

## Product naming

| Term | Rule |
|------|------|
| **AgathaTrack** | Current product name — use in all new UI and design work |
| **AgathaCheck** | Legacy repository/product name before the 2026-11-14 move to org **AgathaTrack/AgathaTrack** — do not introduce in new copy |
| **Agatha** | Product voice for explainable suggestions — not a chat persona, simulated person, or veterinarian |

## Workspace shells (Pet Care vs Shelter)

| Surface | EN | FR | Notes |
|---------|----|----|-------|
| Individual-carer workspace | **Pet Care** | **Suivi** | Plum shell at `/pc/*` — not Guardian / My Pets as workspace labels (D38) |
| Operational org workspace | **Shelter** | **Refuges** (drawer) | Teal experience; fostering orgs recognise themselves here — “Organisation” in old copy is legacy UI wording, not the workspace name |
| Global personal area | **Account** | (l10n) | Bottom-pinned drawer destination — not global “Settings” |

Custody **guardianship** in legal docs is separate from Pet Care relationship language ([pet_care README](../domains/pet_care/README.md)).

## Recurring care: routine (UI) vs rhythm (internal)

| Layer | Word | Examples |
|-------|------|----------|
| User-facing EN/FR copy | **routine** / *routine* | `careSuggestionAccept` (“Add routine”), `careSuggestionRhythmAdded`, Agatha “Why?” copy |
| Internal code, API, docs | **rhythm** | `/api/pets/:petId/care-rhythms/…`, `weight_monitoring_rhythm`, `CareSource` provenance, domain docs |

“Rhythm” was never explained to pet parents and competed with the already-shipped **routine care** wording in
[`copy-tone.md`](./copy-tone.md). Keep it in code and on the wire — renaming persisted keys or endpoints for copy
reasons is explicitly out of scope ([pet-care-architecture](../../.cursor/rules/pet-care-architecture.mdc)).
ARB **keys** may keep `Rhythm` in their name; only the values are user-facing.

## Experience program delivery vocabulary

Terms from the [Experience program contract](/docs/domains/cross-domain/features/program-contract.md) §2. Product copy rules in later sections take precedence for Pet Care surfaces.

| Term | Definition |
|------|------------|
| **Journey** | User-facing roadmap area (Pet Care navigation, Shelter management, and similar) |
| **Feature** | Implementable slice with acceptance criteria, UI rules, permissions, and BDD |
| **Sprint** | Vertically sliced increment for one feature (or safe sub-slice) with tests and release gate |
| **Notification kind** | `care` \| `administrative` — content-type axis (orthogonal to scope) |
| **Notification scope** | `pet_care` \| `organization` — list/badge grouping (wire migrating from legacy `guardian`) |
| **Event** (Experience program) | Health/weight/other-entry due item only — not legacy “family event” |
| **Pet timeline** | Per-pet history: custody segments + fostering sessions + manual entries |
| **Role** | Coarse org membership: `associate` \| `foster` \| `admin` \| `super_admin` |
| **Permission key** | Atomic capability (G0 catalog + program additions) |
| **Bundle preset** | UI grouping of permission keys on `admin` members — not a wire role |
| **Permission override** | Individual grant/revoke on a member, audited |

**Forbidden synonyms (new work):** “Family event” → pet timeline entry; global “Settings” → Account vs org edit vs self-card; generic “Home” → Pet Care home or Shelter entry; workspace “Guardian” / “My Pets” → Pet Care / Suivi (D38); Foster/Pet/Team Admin as wire roles → bundle presets.

## Pet Care workspace labels (D38)

Keep these EN/FR labels distinct in copy and l10n:

| Surface | EN | FR | ARB key |
|---------|----|----|---------|
| Workspace | Pet Care | Suivi | `drawerPetCare`, `experiencePetCareView`, … |
| Dashboard pet rail | My Pets | Mes animaux | `myPets` — **do not repurpose for workspace** |
| Due-items block | Care due today | Soins à faire aujourd'hui | `careEyebrow` |
| Away-planning block | Away planning | Planifier une absence | `awayPlanningEyebrow` |
| Away-planning hub link | All absences | Toutes les absences | `allAbsences` |
| Trip screen (no custom title) | Absence | Absence | `careContextAbsenceDefaultTitle` |
| Per-pet plan screen | {Pet}'s away plan | Plan d'absence de {Pet} | `careContextSeePetAwayPlan`, pet away plan app bar keys |
| Hub — own trips | Your absences | Vos absences | `careContextHubYourAbsences` |
| Hub — co-visible trips | Other people's absences | Absences des autres | `careContextHubOtherPeoplesAbsences` |
| Full due list link | All care | Tous les soins | `allCare` |
| Global queue screen (`/pc/events`) | All care | Tous les soins | `allCare` |
| Bottom nav | Care | Soins | `careNavLabel` |
| Profile operational section | {Pet}'s care | Soins pour {petName} | `careForPet` |
| Profile preview trailing link | View all care | Voir tous les soins | `viewAllCare` |
| Pet-scoped All care list | All care | Tous les soins de {petName} | `allCareTitle` |
| Care Item detail app bar | Care details | Détail du soin | `careItemScreenTitle` — not `careItemDetailsTitle` (Details module); [care-item-evolution.md](../domains/pet_care/features/care-item-evolution.md) CARE-ITEM-R-001 |
| Passed-away pets section | Rainbow bridge | Au-delà des nuages | `rainbowBridge` — collapsed expansion on full pets list |

Pet-scoped care surfaces use `viewAllCare` / `allCareTitle`; global surfaces keep `allCare` and
`careNavLabel`. Do not reuse global keys on pet-scoped UI.

## Care timing vocabulary (care occurrences, 2026-09-29)

Canonical in [care-item-evolution.md](../domains/pet_care/features/care-item-evolution.md) (D-CIE-024 … D-CIE-027) and [care-schedule-management.md](../domains/pet_care/features/care-schedule-management.md) (D-CSM-019 … D-CSM-035). "Occurrence" is an internal word and never appears in UI (D-CIE-001).

| Term (EN) | FR (proposed) | Meaning | Do not say |
|-----------|---------------|---------|-----------|
| **Overdue** | En retard | Past its day or time and not done. The same at every priority | Late, Missed |
| **Not recorded** / **3 not recorded** | Non enregistré / 3 non enregistrés | Fixed schedule: the next date is already due and this one has no record. Assumes the care was probably given | Missed, Forgotten, dose(s) |
| **Done** | Fait | Recorded as done | Completed (in chips) |
| **Fixed schedule** | Calendrier fixe | Dates follow the calendar, whatever happens to each date | Fixed dates, From due date |
| **After it's done** | Après l'avoir fait | The next date counts from the day it is done | From completion, Counts from when it's done |
| **Schedule type** | Type de calendrier | Setting that holds the two values above | Next due date (title) |
| **If done after the due date** | Si c'est fait après la date prévue | Remembered choice: Keep the next date / Skip the next date / Move this and following (no Ask me, D-CSM-026 v4) | Late behaviour, Late leeway |
| **Plan another date** | Prévoir une autre date | Add a date (booster, booked visit, an extra one). **Change date** moves one | Add occurrence |
| **Postpone until** | Reporter au | Move care to a later date; without a date it is **Pause** | Snooze |
| **Mark {count} as done** · **Skip {count}** | Marquer {count} comme faits · Ignorer {count} | Care Item bulk actions (scoped count; CARE-ITEM-R-009) | Record earlier care, Review |
| **Later today** | Plus tard aujourd'hui | Upcoming-group pill when due later the same day | — |
| **Show {count} more** / **Show less** | Afficher {count} de plus / Afficher moins | Expand collapsed upcoming rows on Care Item | — |
| **Record as done** | Enregistrer comme fait | On a date closed as Not recorded | Reopen, Record as given |
| **Estimated next** | Prochaine date estimée | Display-only line on overdue After-it's-done care | Next due (it is not actionable) |
| **Today** · **Due soon** · **Upcoming** · **Today's list** | Aujourd'hui · Bientôt · À venir plus tard · La liste du jour | Agenda sections (D-CIE-025) | Due and Overdue, Coming soon |
| **Nothing due today** | Rien à faire aujourd'hui | Empty Today, followed by Due soon / Upcoming | All caught up! (no praise) |
| **Done** (button) · **Mark {name} as done** · **{name} done** | Fait · Marquer {name} comme fait · {name} · fait | The tick, its label, and the confirmation (D-CIE-032). "Dose" is retired in every family | Mark as taken, dose |

## Known terminology debt (active code)

Preserve production strings until a deliberate copy migration. Do **not** fix these ad hoc in unrelated PRs.

| Location | Current | Notes |
|----------|---------|-------|
| `landingPetCarePathSummary` | “For pet parents and foster carers” | Foster is frozen-domain vocabulary — schedule a Pet Care landing pass |
| `aboutIntro` | “pet guardians and shelters” | Mixes legacy guardian + frozen Shelter audience |
| `petResponsibilityGuardian` | “You are the pet guardian” | Prefer pet-parent framing when migrated |
| `guardian` | “Guardian” | Enum/label — map to terminology rules on touch |
| `petTimelineCustodySegment` | “Guardian: {name}” | Legal/custody context — review on custody copy pass |

Track intentional migrations in a dedicated copy/terminology issue or PR — not drive-by string edits.

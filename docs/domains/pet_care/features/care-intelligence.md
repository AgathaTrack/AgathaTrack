---
title: Care Intelligence
owner: Product / Documentation
audience: both
domain: pet_care
feature_id: care_intelligence
status: active
last_updated: 2026-12-15
related_prs: [1875, 1888, 1889]
---

# Care Intelligence

**Internal working name:** CIM — Care Intelligence Model  
**User-facing name:** Agatha / “Suggested by Agatha”

Care Intelligence helps guardians **understand** longitudinal pet-care data and occasionally surfaces **review-relevant** observations. It is not a symptom checker, diagnostic engine, or autonomous care planner.

## Summary / scope

- **Owns:** Quiet rhythm suggestions (Phase C); internal review-relevance evaluation (Phase D); conservative guardian safeguards when evidence supports (Phase E); provenance axes for weight context (`measurementSource`, `referenceAuthority`, `managementContext`); explainable evidence traces; suppression and resurface policy; single-signal guardian copy rules.
- **Does not own:** Care Status or overdue semantics ([care-schedule-management.md](./care-schedule-management.md)); establishment and milestones ([care-progression.md](./care-progression.md)); occurrence commands ([care-item-evolution.md](./care-item-evolution.md)); weight storage wire rules ([weight-monitoring-model.md](../../weight_tracking/features/weight-monitoring-model.md)).
- **Depends on:** Recurring care and `CareSource` on `health_entries`; weight observations; CSM `explainGap` for schedule facts ([care-schedule-management.md](./care-schedule-management.md) CSM-13); presentation slot ordering with progression and milestones ([care-progression.md](./care-progression.md) CARE-PROGRESSION-R-024).

**Programme sequencing (pointers only):** [care-foundation-roadmap.md](../changes/care-foundation-roadmap.md) Phases A–E · Phase D mechanics [phase-d-review-relevance-plan.md](../changes/phase-d-review-relevance-plan.md) · Execute-plan `care-foundation-c7a1` control [#1082](https://github.com/KanopeeKa/AgathaCheck/issues/1082).

```text
care_planning / care_observations
        ↓
   care_intelligence  (suggestions, review relevance, safeguards)
        ↓
   care_presentation  (collision, copy shaping)
```

## Purpose

| In scope | Out of scope |
|----------|--------------|
| Quiet rhythm suggestions (Phase C) | Diagnosis, disease naming, emergency classification |
| Internal review-relevance evaluation (Phase D) | LLM clinical reasoning in production |
| Conservative guardian safeguards when evidence supports (Phase E) | Symptom checker or “AI vet” UX |
| Explainable evidence traces for engineering and clinical review | Confidence percentages shown to guardians |
| Suppression when context explains the change | Overriding explicit veterinary cadence |

AgathaTrack must **not** feel like an AI application. Unaccepted suggestions must **never** appear in Actions or change Care Status.

## Review relevance

**Review relevance** means: given available structured data and guardian/vet context, is there a **material, persistent change** that a reasonable guardian might want to **mention to their vet**, after ordinary explanations are ruled out?

Review relevance is **not** a diagnosis, an emergency triage decision, or a substitute for scheduled care overdue status (Care Status handles committed rhythms).

## Authority hierarchy

When signals conflict, higher authority wins for **suppression** and **explanation**:

1. Explicit **vet instruction** or documented treatment schedule
2. Active **care plan** or accepted Agatha rhythm the guardian is following
3. Guardian-declared **reference** or management context
4. Statistical / trend inference from measurements

CIM cannot override explicit veterinary cadence. `NOT_RELEVANT` and dismiss suppress resurfacing unless context changes materially.

## Change semantics

| Term | Meaning |
|------|---------|
| **Ordinary change** | Expected variation (life stage, single measurement noise, known plan in progress) |
| **Explained change** | Trend or deviation accounted for by recorded context (target weight plan, vet-managed treatment, etc.) |
| **Unexplained change** | Material, persistent deviation with no adequate recorded explanation |

Only **unexplained** material changes are candidates for internal review-relevance flags or Phase E safeguards.

## Silence principle

**Default is silence.** Absence of a suggestion or safeguard is often correct.

Do not surface when: data quality is inadequate; sample size or spacing is insufficient; life-stage norms explain the pattern; intentional weight/management context is recorded; an existing rhythm or prior dismissal applies; species is outside supported suggestion scope (cats and dogs for Phase C suggestions).

## Suggestions vs safeguards

| Surface | Phase | Guardian-visible | Changes Care Status |
|---------|-------|------------------|---------------------|
| **Suggested by Agatha** (rhythm proposals) | C (shipped) | Yes | No — until accept/adjust |
| **Review-relevance evaluation** | D (internal) | No | No |
| **Safeguards** (“worth mentioning to your vet”) | E | Yes, when gated | No |

A suggestion alone **cannot** change Care Status. Safeguards are **informational**, not alarms.

### Presentation (Flutter)

| Surface | Chrome |
|---------|--------|
| `CareSuggestionCard` (profile, dashboard) | `agathaTeal` eyebrow (“Agatha” italic + “recommends”) on `agathaMessageSurface` with `agathaMessageBorder` (`AgathaMessageCard`) |
| `NotificationSuggestionCard` (For you) | Same Agatha message chrome as profile/dashboard (care-family suggestions; wave-1 S1/S2 stay compact) |
| `CareSafeguardCard` | `info` title on `infoLight` fill — distinct from suggestions |

**Suggestion card actions (Phase C):** primary **Add routine** opens the health-entry add form prefilled for review; submit calls `accept` with optional `adjust.name`. **Later** maps to `dismiss`; **No thanks** maps to `not_relevant`. **Why this matters** opens the existing why sheet (not a fourth decision). Display titles and benefit copy are localized; server `suggested_name` matches accept for new catalog rows.

Accept and secondary actions on suggestion cards use **agathaTealAction** (darker teal) via `AgathaMessageCard` action theming — not `petCarePrimary` plum. Warm accent (`accent` / `lightAccent`) is not used for CIM suggestion or safeguard cards.

### Safeguard resurface policy

A dismissed weight safeguard resurfaces only when the trend **materially** worsens, not on every new measurement. Magnitude is bucketed into 5% bands; a dismissed safeguard reactivates only when the trend crosses **two** bucket boundaries (≈10pp worsening) past the dismissed magnitude. `delta_pct` is rounded to 0.1pp before bucketing so floating-point jitter cannot shift a bucket alone.

## Provenance model (frozen concepts)

Three concepts are **distinct**. Do not overload `CareSource` (rhythm provenance on `health_entries`) to represent all three. Never infer one axis from another; capture each at the moment it becomes relevant (progressive contextual capture).

### measurementSource (per weight entry)

Who or what produced **this measurement**? Values: `guardian`, `clinic`, `device`, `imported`. Storage: `weight_entries.measurement_source`. Wire: GET includes default `guardian` for legacy rows; POST/PUT accept optional `measurement_source` / `measurementSource`; invalid → 400.

### referenceAuthority (pet weight reference)

What is the **reference or target** being compared against, and who established it? Values: `vet_target`, `guardian_reference`, `historical_baseline`. Storage: `pets.weight_reference_authority` + `pets.weight_reference_value`. **Capture UI:** Weight tracking **Weight settings** card (partial profile PUT). Edit pet no longer captures these fields. Persist **provenance**, not only the numeric reference.

### managementContext (active weight management)

Is an **intentional management plan** already active for this concern? Values: `none`, `vet_managed`, `care_plan`, `treatment_related`. Storage: `pets.weight_management_context`. **Capture UI:** same Weight tracking settings card as reference authority (rules unchanged).

**D0.5 gate:** Before research using production user data — product/governance sign-off on the provenance contract; execute-plan halt `governance_approval_required`. Progressive capture UI ships in parallel micro-PRs; D0 establishes persistence and wire contract only. Code artifacts: [d0-provenance-contract.md](../changes/d0-provenance-contract.md).

## Data-quality gating

Before review-relevance or safeguard logic runs: sufficient measurement **count** and **spacing**; **unit** consistency; documented outlier handling; personal baseline confidence thresholds met. Poor or sparse longitudinal data must not produce high-confidence guardian messaging.

**Weight-only minimum bar (Phase E handoff):** quality classifier `adequate: true`; `WeightChangeSpec` `unexplained_material` with persistent trend; no active `management_context` and no matching `vet_target` reference; ≥3 measurements over ≥14 days (`QUALITY_THRESHOLDS`).

## Evidence and explainability

Internal evaluation and guardian safeguards must be **traceable**: which measurements contributed; which rules fired; which suppression context applied; engine/knowledge version identifiers.

Design-approved persistence types (not all shipped): `CareSignalEvidence`, `CareSafeguard`, ephemeral `PhaseDEvidenceTrace` for research runs. D6 benchmark preserves per-reviewer fields (`reviewerDecision`, `reviewerConfidence`, `reviewerRationale`) and case-level disagreement (`uncertain/reviewer_disagreement` — adjudicated label is one view, not training truth).

**D5a summary (in-repo harness):** Reference vectors cover quality, suppression, unexplained decline, puppy growth; crisp rules sufficient for weight-only Phase D; inadequate data → silence; no diagnosis strings in traces. Harness: `server/routes/careIntelligence/evaluationHarness.js`; run `cd server && npx jest test/careIntelligence/reviewRelevance.test.js`.

All evaluation artifacts that inform production behaviour must live **in-repo** (harness, classifier, specs, tests). Notebooks may explore; they do not define production thresholds without committed code and tests.

## Single-signal guardian copy

When only **one evidence family** (e.g. weight) supports a safeguard:

- Copy must **name that family** explicitly.
- Do **not** use plural language (“several health patterns”, “multiple signals”) unless independent signal families genuinely contributed.

Template (weight-only, when gated):

> "{petName}'s weight has been trending {direction} across several measurements. There isn't a known weight plan recorded, so it may be worth mentioning this to your vet."

## Weight-only safeguards (Phase E)

Permitted without a second longitudinal signal family, subject to a **high bar**: measurement quality adequate; change material and persistent; life-stage explanation does not account for it; no known intentional weight plan; no vet instruction already covers it; **structured context** for the safeguard class exists in production (reference provenance, management context).

**Internal API today:** `GET /api/pets/:id/review-relevance/evaluate` returns `internal_only: true` evaluation + trace. Phase E may promote to guardian-facing safeguard card when D5b gates pass.

## Second signal family (design only)

Candidate ranked families: activity/exercise, appetite, BCS — none have reliable structured longitudinal data today. Multi-signal safeguards require **both** families to pass quality and materiality gates; defer implementation until weight-only Phase E path is evaluated. Activity is the likely first second family if capture UX is validated. See [d4a-second-signal-design.md](../changes/d4a-second-signal-design.md).

## Species scope

- **Suggestions (Phase C):** cats and dogs only; unsupported species must not crash Care Status or rhythms.
- **Safeguards and wave-1 suggestions (S1/S2):** cats and dogs only; do not generalise weight benchmarks to other species.
- **Welfare:** species support is **per subject** — microchip welfare has no species limit; neuter and vaccination use existing species helpers; see `server/lib/careIntelligence/eligibility.js`.
- **Lifecycle:** memorialised pets (`passed_away`) produce **no** intelligence from any evaluator; pending rows are withdrawn using internal markers (`withdrawn_ineligible` / welfare outcome `withdrawn_ineligible`), never exposed on the public API or accepted from client feedback. Restoration only reopens rows withdrawn by that marker when eligibility returns.

## Regulatory and privacy

Benchmark curation, evidence traces, and production safeguard persistence must align with [DATA_MAP.md](/regulatory/DATA_MAP.md) and [INTERNAL_GDPR.md](/regulatory/INTERNAL_GDPR.md). Phase D internal evaluation defaults to **no production user data** until human gates approve otherwise. Update DATA_MAP before persisting `CareSafeguard` or traces beyond ephemeral evaluation.

**Security prerequisite (planned):** Pet Care P0 hardening (private health files, share minimization, capability auth) must land before confident live test with real health data alongside safeguards — see [hardening-discovery.md](../changes/hardening-discovery.md).

## Requirements

| ID | Rule | Status |
|----|------|--------|
| CARE-INTELLIGENCE-R-001 | CIM is not a symptom checker, diagnostic engine, or autonomous care planner | Live |
| CARE-INTELLIGENCE-R-002 | Default is silence; absence of suggestion or safeguard is often correct | Live |
| CARE-INTELLIGENCE-R-003 | Unaccepted suggestions never appear in Actions and never change Care Status | Live |
| CARE-INTELLIGENCE-R-004 | `measurementSource`, `referenceAuthority`, and `managementContext` are orthogonal — never infer one from another | Live |
| CARE-INTELLIGENCE-R-005 | `CareSource` on recurring `health_entries` is rhythm provenance only — not a substitute for weight provenance axes | Live |
| CARE-INTELLIGENCE-R-006 | Review relevance is material persistent change worth mentioning to a vet after ordinary explanations ruled out — not diagnosis or emergency triage | Live |
| CARE-INTELLIGENCE-R-007 | Authority hierarchy: vet instruction beats care plan beats guardian reference beats statistical inference for suppression | Live |
| CARE-INTELLIGENCE-R-008 | Only unexplained material changes are candidates for review-relevance flags or Phase E safeguards | Live |
| CARE-INTELLIGENCE-R-009 | Phase C rhythm suggestions: cats and dogs only; unsupported species must not break Care Status or rhythms | Live |
| CARE-INTELLIGENCE-R-010 | Safeguards are informational — not alarms; suggestions alone cannot change Care Status | Live |
| CARE-INTELLIGENCE-R-011 | Single-signal safeguard copy names the evidence family; no plural patterns/signals unless multiple independent families contributed | Live |
| CARE-INTELLIGENCE-R-012 | Weight-only safeguard allowed only with high bar plus structured weight context fields in production API | Live |
| CARE-INTELLIGENCE-R-013 | Multi-signal production safeguards deferred until a second validated longitudinal signal family exists | Planned |
| CARE-INTELLIGENCE-R-014 | Run data-quality gating before review-relevance or safeguard logic; sparse or poor data yields no high-confidence messaging | Live |
| CARE-INTELLIGENCE-R-015 | CIM cannot override explicit veterinary cadence; `NOT_RELEVANT` and dismiss suppress until context changes materially | Live |
| CARE-INTELLIGENCE-R-016 | Dismissed weight safeguard resurfaces only after ≈10pp worsening (two 5% magnitude buckets) from dismissed magnitude | Live |
| CARE-INTELLIGENCE-R-017 | Phase D review-relevance is internal-only — no production guardian safeguard UI until Phase E gates | Live |
| CARE-INTELLIGENCE-R-018 | Production evaluation thresholds and harness live in-repo with tests — not notebook-only | Live |
| CARE-INTELLIGENCE-R-019 | Phase D research on production user data requires D0.5 governance approval (`governance_approval_required`) | Live |
| CARE-INTELLIGENCE-R-020 | D0 wire: weight entries expose `measurement_source`; pets expose weight reference and management context with partial PUT | Live |
| CARE-INTELLIGENCE-R-021 | Schedule pause/reschedule/skip facts beyond raw occurrences: read `explainGap` from CSM — explained/unexplained vocabulary stays in CIM | Live |
| CARE-INTELLIGENCE-R-022 | Map new safeguard or trace persistence in DATA_MAP before ship | Live |
| CARE-INTELLIGENCE-R-023 | Weight-only Phase E minimum: adequate quality classifier, unexplained_material persistent trend, suppression rules, ≥3 measurements over ≥14 days | Live |
| CARE-INTELLIGENCE-R-024 | Progressive contextual capture at moment of relevance — no standalone clinical configuration screen | Live |
| CARE-INTELLIGENCE-R-025 | No LLM clinical reasoning in production CIM surfaces | Live |
| CARE-INTELLIGENCE-R-026 | Phase E scope lock requires D5b approval (`model_selection_approval_required`) on control issue #1082 | Live |
| CARE-INTELLIGENCE-R-027 | D6 benchmark preserves reviewer disagreement; do not force consensus labels for training | Live |
| CARE-INTELLIGENCE-R-028 | Pet Care P0 security hardening complete before live test with real health data alongside safeguards | Planned |
| CARE-INTELLIGENCE-R-029 | Every intelligence evaluator applies shared per-rule eligibility (memorialised pet or unsupported species → no candidate) | Live |
| CARE-INTELLIGENCE-R-030 | Ineligible pets withdraw pending recommendations, welfare and safeguards and archive active suggestion inbox rows; eligibility-only internal markers are not client-facing | Live |

## Acceptance criteria

| Given / When / Then | Requirement | Coverage |
|---------------------|-------------|----------|
| CIM-1 — When weight series below count threshold then Quality classifier marks inadequate | CARE-INTELLIGENCE-R-014 | test: server/test/careIntelligence/reviewRelevance.test.js |
| CIM-2 — When persistent unexplained decline with adequate series then Review relevance true | CARE-INTELLIGENCE-R-006 | test: server/test/careIntelligence/reviewRelevance.test.js |
| CIM-3 — When evaluation harness runs then Reference vectors and safety regression pass | CARE-INTELLIGENCE-R-018 | test: server/test/careIntelligence/reviewRelevance.test.js |
| CIM-4 — When WeightChangeSpec fixtures run then Materiality and classification match golden cases | CARE-INTELLIGENCE-R-008 | test: server/test/careIntelligence/weightChangeSpec.test.js |
| CIM-5 — When provenance validators run then Orthogonal axes accepted and invalid enums rejected | CARE-INTELLIGENCE-R-004 | test: server/test/careIntelligence/provenance.test.js |
| CIM-6 — When weight safeguard evaluator runs then High bar and suppression respected | CARE-INTELLIGENCE-R-012 | test: server/test/careIntelligence/safeguards.test.js |
| CIM-7 — When rule engine recommendation fixtures run then Suggestions do not alter Care Status | CARE-INTELLIGENCE-R-003 | test: server/test/careIntelligence/recommendations.test.js |
| CIM-8 — When care schedule integration gate runs then CIM rule engine baseline unchanged | CARE-INTELLIGENCE-R-003 | test: server/test/careSchedule/integrationGate.test.js |
| CIM-9 — When suggestion card renders then Copy follows Agatha suggestion patterns | CARE-INTELLIGENCE-R-009 | test: flutter_app/test/features/care_intelligence/presentation/widgets/care_suggestion_card_test.dart |
| CIM-10 — When safeguard card renders then Single-signal copy names weight family | CARE-INTELLIGENCE-R-011 | test: flutter_app/test/features/care_intelligence/presentation/widgets/care_safeguard_card_test.dart |
| CIM-11 — When weight provenance enums parsed then Flutter aligns with server contract | CARE-INTELLIGENCE-R-020 | test: flutter_app/test/features/care_intelligence/weight_provenance_test.dart |
| CIM-12 — When pet profile suggestion section loads then Provider surfaces suggestion state | CARE-INTELLIGENCE-R-009 | test: flutter_app/test/features/care_intelligence/presentation/providers/care_recommendations_provider_test.dart |
| CIM-13 — When guardian sees production safeguard then Presentation respects safeguard-first slot order | CARE-INTELLIGENCE-R-010 | test: flutter_app/test/features/pet_care/presentation/pet_care_presentation_policy_test.dart#CIM-13 / CP-6 profileSuggestion suppressed when safeguard active |
| CIM-14 — When pet is memorialised or rule-ineligible then every evaluator returns no candidate | CARE-INTELLIGENCE-R-029 | test: server/test/careIntelligence/eligibility.test.js |
| CIM-15 — When pet is memorialised with stale recommendation then accept returns 409 and no care item is created | CARE-INTELLIGENCE-R-030 | test: server/test/db/careIntelligenceEligibility.integration.test.js |

## Still open

- Complete D3 progressive capture widgets in pet profile weight flow before full Phase E persistence.
- `CareSafeguard` table + guardian-facing promotion from internal evaluate endpoint after D5b.
- Second signal family implementation (activity-first candidate) after weight-only evaluation.

## Agatha care journey — delivery record

Execute-plan **`agatha-care-journey`** (control [#1835](https://github.com/KanopeeKa/AgathaCheck/issues/1835), **completed** 2026-10-14): PR-01…PR-14 via integration branch, release [#1875](https://github.com/KanopeeKa/AgathaCheck/pull/1875) → `main`.

| Milestone | Detail |
|-----------|--------|
| **Pre-UAT on release** | Workflow run **704** on merge commit `7a6ea79` **failed** (shard 1/9) — `expectLinkedVet` locator after profile reorder (PR-04). |
| **Remedial fix** | Playwright locator update in [#1888](https://github.com/KanopeeKa/AgathaCheck/pull/1888) (dependency batch; not a standalone `/e2e-debug` PR). |
| **First green pre-UAT on `main`** | Run **705** on `895977c` (ACJ + deps + E2E fix). |

Pet-profile fact model and PUT semantics: [pet-profile-decisions.md](../../pet_profile/features/pet-profile-decisions.md) (ACJ-PF-*). Plan artifacts: [`.agents/plans/agatha-care-journey.md`](../../../.agents/plans/agatha-care-journey.md).

### Pet profile slot order (canonical)

1. Identity card  
2. **Safeguard** (info chrome) — if active  
3. **`{Pet}'s care`** — operational centre; never outranked  
4. **At most one guidance card:** rhythm **or** welfare (tiebreak: rhythm **>** welfare, then higher severity, then oldest `created_at`)  
5. **Completeness** — only if policy allows; not mandatory when slot budget exhausted  
6. Insights (weight, health history)

Completeness nag budget: **30d** suppress per card kind after dismiss (align welfare with FR-FB-1). UI-Q-01..03: Agatha eyebrow on completeness; max **two** cards (chip + neuter); completeness not in For you until welfare inbox union (PR-06+).

### QA traceability (Agatha care journey)

| Layer | Location |
|-------|----------|
| BDD | `e2e/bdd/features/pet_care/agatha_care_journey.feature` |
| `@smoke-ci` boundaries | ACJ-SP-01, ACJ-IC-02, ACJ-WF-08, ACJ-GUARD-01 (no rhythm / no HealthEntry on completeness actions) |
| Priority map | `scripts/bdd-priority-tag-map.json` |

## Agatha profile completeness presentation (PR-04)

| ID | Requirement | Status |
|----|-------------|--------|
| **ACJ-CIM-AC-001** | `PetCarePresentationPolicy.profileCompletenessSlotAvailable` — safeguard + rhythm/milestone block completeness | Live |
| **ACJ-CIM-AC-002** | `ProfileCompletenessCard` uses shared Agatha shell; Record opens PR-03 capture sheet | Live |
| **ACJ-GUARD-01** | Completeness dismiss / not-for-my-pet updates pet row only (no rhythm accept path) | Live |

## Agatha surface policy (PR-05)

Presentation rules live in `AgathaSurfacePolicy` and are applied via `PetCarePresentationPolicy` on **profile and dashboard** rhythm slots. Compact Care (Care-first flag, width &lt;600px) mounts **independent** collapsed entries for pending rhythm suggestions and active safeguards in the 02A post-attention slot (`CareCompactContextualSection`); they do not share the dashboard single-card precedence and per-pet fetches omit cached data on load error (#2983). Suggestion **Later / No thanks** and safeguard dismiss invalidate per-pet providers through `ProviderScope.containerOf` after the API returns so collapsed sections that dispose the card still refresh both compact and profile slots.

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-SP-01** | Guidance tiebreak: rhythm **>** welfare, then higher `severity`, then oldest `created_at` / `respondedAt` | Live |
| **AC-SP-02** | Completeness nag budget: **30d** suppress per card kind after dismiss; server `*_dismissed` without local timestamp stays hidden until status changes | Live |

Local dismiss timestamps are stored in `ProfileCompletenessDismissalStore` (SharedPreferences) and recorded in `ProfileCompletenessActions.hidePrompt` before the pet row PUT.

## Welfare suggestions persistence (PR-06)

Welfare guidance uses table **`welfare_suggestions`** — **`care_recommendations` is unchanged** (rhythm / Phase C only).

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-WF-01** | Persist welfare rows; GET `/api/pets/:id/welfare-suggestions` lists pending (`HEALTH_VIEW`) | Live |
| **AC-WF-02** | Upsert by `(pet_id, dedupe_key)` refreshes copy instead of duplicating | Live |
| **AC-WF-03** | Dismiss sets `dismissed_until` (+30d); upsert does not reopen inside window | Live |

Service: `server/routes/careIntelligence/welfareSuggestionsService.js` (`upsertWelfareSuggestionCandidate` for evaluators in PR-07+). Respond: `POST …/respond` with `{ action: dismiss \| complete, primary_outcome? }` — **no** `health_entry` create (`HEALTH_EDIT`).

Coverage: `test: server/test/careIntelligence/welfareSuggestions.test.js`

## Welfare microchip evaluator (PR-07)

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-WF-10** | When `identification_status=no` (and not `chip_dismissed`), sync on GET upserts `microchip_welfare` with `careWelfareMicrochipWhy` copy (check local rules — no compliance absolutes) | Live |

Evaluator: `server/routes/careIntelligence/welfare/microchipWelfareEvaluator.js`; sync: `welfare/syncPetWelfareSuggestions.js` (runs inside `listPendingWelfareSuggestions`). Flutter: `WelfareSuggestionCard` on profile when welfare wins tiebreak.

Coverage: `server/test/careIntelligence/welfare/microchipWelfareEvaluator.test.js` (fixtures in `welfare/fixtures/microchip.json`)

## Welfare neuter evaluator (PR-08)

| ID | Requirement | Status |
|----|-------------|--------|
| **PR-08** | When `neuter_status=unknown` on a neutering-applicable species, sync upserts `neuter_welfare`; neuter completeness card removed (chip completeness unchanged) | Live |

Evaluator: `server/routes/careIntelligence/welfare/neuterWelfareEvaluator.js`. Species gate: `server/lib/pets/speciesNeutering.js` (aligned with Flutter `AppConstants.speciesWithoutNeutering`). Removed unused persuasive `AppConstants.identificationMessage` / `identificationTitle` helpers (O1).

Coverage: `server/test/careIntelligence/welfare/neuterWelfareEvaluator.test.js`

## Pet vaccination records (PR-09)

Structured vaccination history lives in **`pet_vaccination_records`** — not on the `pets` row (programme B3). Summaries are **computed** on read.

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-VX-01** | `POST /api/pets/:id/vaccination-records` persists `vaccine_name` + `administered_on`; `GET` returns `records` + computed `summary` | Live |

Service: `server/lib/pets/vaccinationRecords.js`. Routes: `server/routes/pets/vaccinationRecordsRouter.js` (`HEALTH_VIEW` / `HEALTH_EDIT`).

Coverage: `server/test/pets/vaccinationRecord.test.js`

## Welfare vaccination evaluator (PR-10)

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-WF-11** | When dog/cat has zero `pet_vaccination_records`, sync upserts `vaccination_welfare`; **silence** when records exist, species unsupported, summary missing, or pet passed away | Live |

Evaluator: `server/routes/careIntelligence/welfare/vaccinationWelfareEvaluator.js`; vaccination summary loaded in `syncPetWelfareSuggestions`. Flutter: `WelfareSuggestionCard` routes Record to care add (`family=vaccination`).

Coverage: `server/test/careIntelligence/welfare/vaccinationWelfareEvaluator.test.js` (fixtures `welfare/fixtures/vaccination.json`)

**Copy review (O5):** PR checklist — vet-aligned ARB keys `careWelfareVaccination*`; no compliance absolutes.

## Welfare feedback on profile save (PR-11)

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-FB-01** | After a successful pet profile PUT, `syncPetWelfareSuggestions` runs so resolving profile facts (e.g. chip id) withdraws pending welfare rows without waiting for GET welfare | Live |

Hook: `server/routes/pets/coreWriteRouter.js` (after successful `updatePet` PUT). Withdraw semantics unchanged (`primary_outcome = withdrawn` when evaluators return null).

Coverage: `server/test/careIntelligence/welfare/welfareCompletion.test.js` · BDD `ACJ-FB-01` (`@smoke-uat`)

## Actions agenda — same-day grouping (PR-12)

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-CO-01** | Same-day care items grouped on the actions agenda per CSM contract | Live |

Coverage: server agenda tests · BDD `ACJ-CO-01` (`@smoke-uat`)

## Coordination copy (PR-13)

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-CO-02** | Coordination messaging when grouped items need guardian attention | Live |

Coverage: coordination jest · BDD `ACJ-CO-02`

## Vet visit schema (PR-14)

| ID | Requirement | Status |
|----|-------------|--------|
| **AC-VV-01** | `vet_visits` + occurrence link table; visit UI deferred | Live |
| **AC-FB-02** | Visit `complete` updates `vet_visits` only; linked occurrences stay pending until CSM completion | Live |

See [care-item-evolution.md](./care-item-evolution.md). DATA_MAP updated in release.

## Decision log

| ID | Decision | Rationale | Status | Date | PR |
|----|----------|-----------|--------|------|-----|
| CARE-INTELLIGENCE-D-001 | Freeze three non-inferable provenance axes in D0 | Separate rhythm `CareSource` from weight context | Live | 2026-09-08 | D0 |
| CARE-INTELLIGENCE-D-002 | Phase D internal-only until Phase E | No guardian safeguard UI during research | Live | 2026-09-08 | Phase D |
| CARE-INTELLIGENCE-D-003 | Human gate D0.5 before prod user data research | Governance `governance_approval_required` | Live | 2026-09-08 | #1082 |
| CARE-INTELLIGENCE-D-004 | Crisp weight rules sufficient for Phase D scope | D5a harness; defer fuzzy inference | Live | 2026-09-08 | D5a |
| CARE-INTELLIGENCE-D-005 | Proceed to weight-only Phase E when D5a + D6.1 + D0 fields in prod | D5b standing grant per D7 handoff | Live | 2026-09-08 | D7 |
| CARE-INTELLIGENCE-D-006 | Defer multi-signal safeguards | No reliable second longitudinal family | Live | 2026-09-08 | D4a |
| CARE-INTELLIGENCE-D-007 | Single-signal copy must name evidence family | Avoid vague “health pattern” messaging | Live | 2026-09-08 | Phase E |
| CARE-INTELLIGENCE-D-008 | Safeguard resurface uses two 5% bucket crossings | Prevent jitter and nag on minor wobble | Live | 2026-09-08 | Phase E |
| CARE-INTELLIGENCE-D-009 | Benchmark disagreement is first-class | `uncertain/reviewer_disagreement` not erased by adjudication | Live | 2026-09-08 | D6 |
| CARE-INTELLIGENCE-D-010 | Evaluation artifacts in-repo only for production thresholds | Engineering vs notebook rule | Live | 2026-09-08 | Phase D |
| CARE-INTELLIGENCE-D-011 | `PhaseDEvidenceTrace` ephemeral by default | Regulatory minimization until DATA_MAP approval | Live | 2026-09-08 | D0 |
| CARE-INTELLIGENCE-D-012 | CSM supplies schedule facts via `explainGap` only | Avoid overloading CIM with scheduling commands | Live | 2026-09-09 | CSM-13 |
| CARE-INTELLIGENCE-D-013 | Progression does not consume review-relevance output | Domain boundary with care_progression | Live | 2026-09-09 | CP prog |
| CARE-INTELLIGENCE-D-014 | Welfare guidance in `welfare_suggestions`; rhythm table untouched | ACJ programme B4 (ACJ-D-005) | Live | 2026-10-13 | PR-06 |
| CARE-INTELLIGENCE-D-015 | Agatha completeness chrome, not Phase C rhythm engine (was ACJ-D-001) | Programme boundary | Live | 2026-10-14 | PR-04, #1875 |
| CARE-INTELLIGENCE-D-016 | Welfare + rhythm: shared presentation + dedupe namespace; separate storage (was ACJ-D-002) | FR-SG-6 direction | Live | 2026-10-14 | PR-06–08, #1875 |
| CARE-INTELLIGENCE-D-017 | PR-12–13 require CSM-stable gate before start (was ACJ-D-003) | Enforced via D-018 waiver | Live | 2026-10-14 | PR-12 merged |
| CARE-INTELLIGENCE-D-018 | CSM-stable gate — **waiver** (was ACJ-D-006) | **Waiver (2026-10-13):** human `resume-plan agatha-care-journey` on [#1835](https://github.com/KanopeeKa/AgathaCheck/issues/1835) authorized PR-12 before formal checklist evidence was recorded. **Criteria (verify post-ship):** CSM on `main`; agenda contract in `pet-care-critical.json`; no open P1 on agenda grouping. | Live | 2026-10-13 | PR-12 |
| CARE-INTELLIGENCE-D-019 | Visit **UI** deferred; schema/API only (was ACJ-D-004) | PR-14 scope | Live | 2026-10-14 | PR-14 |
| CARE-INTELLIGENCE-D-020 | `welfare_suggestions` table; `care_recommendations` unchanged (was ACJ-D-005) | B4 | Live | 2026-10-14 | PR-06 |
| CARE-INTELLIGENCE-D-021 | Vet visit complete does not bulk-complete linked occurrences (was ACJ-D-007) | AC-FB-02 | Live | 2026-10-13 | PR-14 |
| CARE-INTELLIGENCE-D-022 | Release pre-UAT failure remediated via #1888 (was ACJ-D-008) | Pre-UAT run #704 red on `7a6ea79`; first green pre-UAT #705 on `895977c` | Live | 2026-10-14 | #1888 |
| CARE-INTELLIGENCE-D-023 | Compact contextual card actions invalidate via `ProviderContainer` | Collapsed sections dispose cards while async respond/dismiss runs; container invalidation keeps lists fresh | Live | 2026-12-13 | #2996 |
| CARE-INTELLIGENCE-D-024 | V2 shared decision authority (OD-1) | Owner, co-parent, household full access (per authority contract), and active foster when foster authority permits may record **shared** intelligence decisions; care logging alone does not. Personal hide/dismiss for anyone who may legitimately see the intelligence. Owner approval [#3022 (comment)](https://github.com/AgathaTrack/AgathaTrack/issues/3022#issuecomment-7718153239). | Live | 2026-12-15 | #3037 |
| CARE-INTELLIGENCE-D-025 | V2 legacy feedback migration (OD-2) | Adopt planned `intelligence_feedback` personal store and §13.3 migration (`legacy_shared_suppression`); keep ambiguous historical shared suppression conservative. Owner approval [#3022 (comment)](https://github.com/AgathaTrack/AgathaTrack/issues/3022#issuecomment-7718153239). | Live | 2026-12-15 | #3037 |
| CARE-INTELLIGENCE-D-026 | V2 HF-1 inbox authority fast-track (OD-3) | Enforce current-access on suggestion evidence and actions (NFR-6); deliver via #3020. Owner approval [#3022 (comment)](https://github.com/AgathaTrack/AgathaTrack/issues/3022#issuecomment-7718153239). | Live | 2026-12-15 | #3037 |

## Care Intelligence V2 Phase 1 (planned — #3022 / #3019)

**Status:** architecture and inventory in delivery on #3022; **no runtime behaviour change** until later child issues. Programme plan of record: [care-intelligence-v2-phase-1-plan.md](../changes/care-intelligence-v2-phase-1-plan.md) (imported on `main` in 01A).

### Rule inventory (code, not yet wired)

Nine existing evaluator families are registered in `server/lib/careIntelligence/ruleRegistry.js` with stable `ruleId` values (`routine.*`, `observation.weight_trend`, `safeguard.weight_decline`, `welfare.*`). Schema tests live in `server/test/careIntelligence/ruleRegistry.test.js`. **01A does not import the registry from production routers.**

### Contracts (decision text — implementation in 01B–01J)

| Concept | Outcome / keys |
|---------|----------------|
| Candidate | Pet-scoped actionable proposal with `candidate_key` |
| Evidence | Source rows + freshness; `unavailable` ≠ empty |
| Outcome enum | `applicable`, `not_applicable`, `insufficient_evidence`, `unsupported`, `explained`, `suppressed`, `unavailable` |
| Episode / revision | FR-02: actions carry `expected_episode_key` + `expected_revision`; legacy inbox/`respond` **fail closed** (409) when episode/revision cannot be established |
| Locks | FR-01: `ci:<pet>` then sorted family keys |
| Rollback | FR-03: evaluator/projection flag-controlled; contract semantics monotonic once activated |

### Owner decisions (recorded — 01A)

OD-1, OD-2, OD-3 approved by owner on [#3022](https://github.com/AgathaTrack/AgathaTrack/issues/3022#issuecomment-7718153239) (plan §13.5). Canonical rows: **CARE-INTELLIGENCE-D-024** (authority), **D-025** (migration), **D-026** (HF-1 fast-track).

### Planned requirements (child ownership)

| Issue | Planned theme |
|-------|----------------|
| #3020 | Inbox authority / stale feedback |
| #3021 | Eligibility silence |
| #3023–#3031 | Context, reconcile, auth, acceptance, observations, welfare, projection, triggers, consistency |

Full `CARE-INTELLIGENCE-R-*` **Planned** rows with Given/When/Then land in follow-up commits on the 01A PR (or a stacked doc PR) before merge; this section records themes only until that map is posted on #3022.

## Related

| Kind | Link |
|------|------|
| Pet Care domain index | [README.md](../README.md) |
| Programme roadmap | [care-foundation-roadmap.md](../changes/care-foundation-roadmap.md) |
| Phase D delivery | [phase-d-review-relevance-plan.md](../changes/phase-d-review-relevance-plan.md) |
| Provenance contract detail | [d0-provenance-contract.md](../changes/d0-provenance-contract.md) |
| Evaluation report | [d5a-evaluation-report.md](../changes/d5a-evaluation-report.md) |
| Phase E handoff | [d7-phase-e-handoff.md](../changes/d7-phase-e-handoff.md) |
| Second signal design | [d4a-second-signal-design.md](../changes/d4a-second-signal-design.md) |
| Security discovery | [hardening-discovery.md](../changes/hardening-discovery.md) |
| Progression | [care-progression.md](./care-progression.md) |
| Scheduling | [care-schedule-management.md](./care-schedule-management.md) |

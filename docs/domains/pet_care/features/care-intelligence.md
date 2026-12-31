---
title: Care Intelligence
owner: Product / Documentation
audience: both
domain: pet_care
feature_id: care_intelligence
status: active
last_updated: 2026-12-30
related_prs: [1875, 1888, 1889, 3141]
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
| `NotificationSuggestionCard` (Suggestions) | Same Agatha message chrome as profile/dashboard (care-family suggestions; wave-1 S1/S2 stay compact) |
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
| CARE-INTELLIGENCE-R-031 | Suggestion inbox list, unread and active counts, and feedback require current pet access; shared recommendation changes from the inbox require current recipient eligibility and are conditional on `pending` (never overwrite `accepted`/`adjusted`), on both the `recommendation_id` and dedupe-key paths (HF-1, #3020) | Planned |
| CARE-INTELLIGENCE-R-032 | Revoking access archives a user's suggestion rows for that pet only when no other valid grant remains, recomputed after the revocation (HF-1, #3020) | Planned |
| CARE-INTELLIGENCE-R-033 | Every registry rule has a freshness TTL (§ Freshness guarantees); for the GET families (rhythm, safeguard, welfare), stored intelligence read through `ensureFresh` is never older than its TTL; S1/S2 meet theirs through the daily job, and never older than its newest registry source write until that family's 01I triggers are live (#3024, #3030) | Live |
| CARE-INTELLIGENCE-R-034 | Intelligence actions follow the § Role × action matrix (D-024): personal feedback for anyone with current access, shared decisions for owner, co-parent and household full access only; fosters get none until per-decision foster permissions exist (D-028) (#3020, #3025) | Planned |
| CARE-INTELLIGENCE-R-035 | One `IntelligenceContext` per evaluation with a single injected clock used by every shipped evaluator (rhythm route, S1/S2 scheduler, weight safeguard, microchip/neuter/vaccination welfare); ages are calendar months that respect the day of month; profile facts are `known`, `unknown` or `explicitly_negative`, distinct from a failed required read (#3023) | Live |
| CARE-INTELLIGENCE-R-036 | `careStateFor(family)` reports active, paused, ended and `stopped_by_user` separately; ended routines and one-off items do not count as current care, and a vet instruction suppresses rhythm only while it is active and recurring (#3023) | Live |
| CARE-INTELLIGENCE-R-037 | Evaluators are pure and return one typed outcome; the reconciler alone writes system-derived state (candidates, evidence, withdrawal, reopen, projection); an `unavailable` outcome never withdraws state and never advances an episode gap (#3024) | Live |
| CARE-INTELLIGENCE-R-038 | A GET never writes as the caller: stale state is reconciled by `ensureFresh` as a system actor within a time budget, and never for a caller without current access (#3024) | Live |
| CARE-INTELLIGENCE-R-039 | `authorizeIntelligence(userId, petId, action)` is the only authority check for intelligence endpoints and implements R-034 (#3025) | Planned |
| CARE-INTELLIGENCE-R-040 | Later, hide and Not relevant for me are stored per user in `intelligence_feedback` and honoured on every surface; one carer's personal feedback never hides intelligence from another; legacy state migrates per D-025 (#3025) | Planned |
| CARE-INTELLIGENCE-R-041 | Acceptance runs in one transaction under the FR-01 locks and carries `expected_episode_key` and `expected_revision` (FR-02); a mismatched episode or revision returns `409 stale_presentation` and changes nothing; if care of the family already exists it returns `409 stale_recommendation` and resolves the recommendation; legacy paths that cannot establish episode and revision fail closed with 409 (#3026) | Planned |
| CARE-INTELLIGENCE-R-042 | Rhythm lifecycle: Later suppresses for 30 days, Not relevant for me for 90 days, Not relevant for this pet until a registry material-change trigger; a non-pending row can be reopened as a new episode; vet cadence still wins. Supersedes R-015's wording when Live (#3026) | Planned |
| CARE-INTELLIGENCE-R-043 | Accepting from the review form persists every field in the §7.6 contract through the validated care-item command; provenance is `agatha_suggested` unless the guardian changed a suggested value; `adjust` values are validated server-side; a non-pending or ineligible recommendation cannot be accepted (#3026) | Planned |
| CARE-INTELLIGENCE-R-044 | S2 and the weight safeguard read one deduplicated, windowed observation series judged as of the evaluation date; a series with only stale measurements yields neither (#3027) | Planned |
| CARE-INTELLIGENCE-R-045 | Weight safeguard dismissal is bound to its episode; a new episode after the approved gap is judged afresh; any vector or benchmark change cites a decision-log row with a named clinical reviewer (§13.4 gate) (#3027) | Planned |
| CARE-INTELLIGENCE-R-046 | Welfare completion outcome is a server enum; system withdrawal is distinct from guardian completion and cannot be written by a client; welfare evidence uses the standard evidence shape (#3028) | Planned |
| CARE-INTELLIGENCE-R-047 | Inbox projection runs from the reconciler only, to current eligible recipients, honouring preferences, mutes, per-user suppression and FR-RL budgets ordered by confidence × type priority (#3029) | Planned |
| CARE-INTELLIGENCE-R-048 | Every rule withdraws its projected suggestions within one generation cycle once the candidate no longer applies (FR-RL-4); expiry is a backstop only; a shared decision archives every recipient's inbox copy (#3029) | Planned |
| CARE-INTELLIGENCE-R-049 | Post-commit, idempotent, retried triggers exist for every registry source, and a daily catch-up covers every family; a care write never fails because reconciliation failed (#3030) | Planned |
| CARE-INTELLIGENCE-R-050 | Read-time reconciliation retires per family behind a flag shipped off; activation needs the FR-04 coverage gate (7 days in UAT, then production) and is tracked on #3019 (#3030) | Planned |
| CARE-INTELLIGENCE-R-051 | Profile, wide dashboard, compact Care and Suggestions show the same intelligence state to the same user; compact Care loads all pets in one request; pending priority orders by `created_at` (#3031) | Planned |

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
| CIM-16 — Given a user whose access to a pet was removed, when they list the inbox, then that pet's suggestions are absent from the list and from unread and active counts | CARE-INTELLIGENCE-R-031 | none — #3020 |
| CIM-17 — Given a recommendation accepted on the profile, when a stale inbox Dismiss arrives, then the recommendation stays accepted | CARE-INTELLIGENCE-R-031 | none — #3020 |
| CIM-18 — Given a carer with current access who is not a recipient, when they give inbox feedback, then only their own inbox row changes | CARE-INTELLIGENCE-R-031 | none — #3020 |
| CIM-19 — Given a co-parent who is also a household full-access member, when the co-parent grant is revoked, then their suggestion rows stay active | CARE-INTELLIGENCE-R-032 | none — #3020 |
| CIM-20 — Given the registry, when its schema test runs, then every rule declares an ISO 8601 freshness TTL | CARE-INTELLIGENCE-R-033 | test: server/test/careIntelligence/ruleRegistry.test.js#every rule has an approved freshness TTL (R-033) |
| CIM-21 — Given rhythm, safeguard or welfare state older than the family TTL, when a user with access reads it, then it is reconciled before the response | CARE-INTELLIGENCE-R-033 | test: server/test/careIntelligence/recommendations.test.js#GET reconciles rhythm via ensureFresh before response (CIM-21) |
| CIM-22 — Given each role in the matrix, when it calls every intelligence action, then the result matches the matrix (real PostgreSQL) | CARE-INTELLIGENCE-R-034 | none — #3025 |
| CIM-23 — Given a pet born on 31 January, when evaluated on 1 February, then its age is 0 months | CARE-INTELLIGENCE-R-035 | test: server/test/careIntelligence/calendarAge.test.js#born 31 January is 0 months on 1 February (CIM-23) |
| CIM-24 — Given the daily job clock, when S2 runs, then it judges the series as of the job clock, not the wall clock | CARE-INTELLIGENCE-R-035 | test: server/test/db/s2JobClockScheduler.integration.test.js#creates S2 when weight entries qualify only at the injected job clock |
| CIM-25 — Given a closed one-off dental vet instruction, when dental rhythm is evaluated, then it is not suppressed | CARE-INTELLIGENCE-R-036 | test: server/test/careIntelligence/ruleEngineCareFacts.test.js#closed one-off dental vet instruction does not suppress (CIM-25) |
| CIM-42 — Given profile yes, no and unknown, when fact kinds are derived, then each maps to known, explicitly_negative or unknown | CARE-INTELLIGENCE-R-035 | test: server/test/careIntelligence/profileFactSemantics.test.js |
| CIM-43 — Given the weight safeguard and welfare golden matrix (pre-#3150 baseline `2cc2d0f3`), when evaluators run through `buildIntelligenceContext`, then full safeguard and welfare candidates match committed golden expectations | CARE-INTELLIGENCE-R-035 | test: server/test/careIntelligence/intelligenceContextWelfareSafeguard.test.js#golden comparison vs pre-#3150 direct evaluators |
| CIM-44 — Given a required weight or vaccination read that throws, when safeguard or welfare sync runs, then the build rejects and no safeguard DELETE/INSERT or welfare upsert/withdraw executes | CARE-INTELLIGENCE-R-035 | test: server/test/careIntelligence/intelligenceContextWelfareSafeguard.test.js#sync-level failed required reads (CIM-44) |
| CIM-26 — Given a source query that fails, when the reconciler runs, then existing state is unchanged and the outcome is `unavailable` | CARE-INTELLIGENCE-R-037 | test: server/test/careIntelligence/intelligenceContextWelfareSafeguard.test.js#syncPetSafeguardsOnLockedPet rejects before DELETE when weight read fails; test: server/test/db/careIntelligenceSystemWriter.integration.test.js#01C system writer paths (real PG) |
| CIM-27 — Given a view-only reader, when they GET recommendations, then no row is written as that user and no other user's inbox changes | CARE-INTELLIGENCE-R-038 | test: server/test/db/careIntelligenceSystemWriter.integration.test.js#HEALTH_VIEW org viewer may read recommendations without system evaluation writes; test: stranger without access receives 403 and triggers no evaluation writes |
| CIM-28 — Given an absence guest or can-log-care member, when they accept or mark Not relevant for this pet, then the server returns 403 | CARE-INTELLIGENCE-R-039 | none — #3025 |
| CIM-29 — Given two co-parents, when one chooses Later, then the other still sees the suggestion on every surface | CARE-INTELLIGENCE-R-040 | none — #3025 |
| CIM-30 — Given a manual routine of the same family committed first, when acceptance runs concurrently, then accept returns 409 and the recommendation is resolved (real PostgreSQL) | CARE-INTELLIGENCE-R-041 | none — #3026 |
| CIM-31 — Given a presentation with an old revision, when the guardian accepts, then the server returns `409 stale_presentation` and changes nothing | CARE-INTELLIGENCE-R-041 | none — #3026 |
| CIM-32 — Given a rhythm suggestion put off with Later, when 30 days pass and it still applies, then it is shown again | CARE-INTELLIGENCE-R-042 | none — #3026 |
| CIM-33 — Given the review form with a changed start date, reminders and notes, when accepted, then the care item has those values and `care_source = agatha_adjusted` | CARE-INTELLIGENCE-R-043 | none — #3026 |
| CIM-34 — Given only measurements older than the observation window, when weight intelligence runs, then there is no S2 suggestion and no safeguard | CARE-INTELLIGENCE-R-044 | none — #3027 |
| CIM-35 — Given a dismissed safeguard whose episode ended, when a new decline episode starts after the gap, then it is judged without the old dismissal bucket | CARE-INTELLIGENCE-R-045 | none — #3027 |
| CIM-36 — Given a client sending `primary_outcome = withdrawn`, when completing welfare, then the server returns 400 | CARE-INTELLIGENCE-R-046 | none — #3028 |
| CIM-37 — Given a recipient who muted the pet, when projection runs, then no suggestion is delivered to them | CARE-INTELLIGENCE-R-047 | none — #3029 |
| CIM-38 — Given an S2 suggestion in the inbox, when the trend no longer applies, then it is withdrawn within one generation cycle | CARE-INTELLIGENCE-R-048 | none — #3029 |
| CIM-39 — Given a weight entry write, when it commits, then the safeguard is re-evaluated without a read | CARE-INTELLIGENCE-R-049 | none — #3030 |
| CIM-40 — Given a family's retirement flag off, when a GET arrives, then read-time reconciliation still runs | CARE-INTELLIGENCE-R-050 | none — #3030 |
| CIM-41 — Given one suggestion, when the same user views profile, compact Care and Suggestions, then each shows the same state | CARE-INTELLIGENCE-R-051 | none — #3031 |

## Still open

- Complete D3 progressive capture widgets in pet profile weight flow before full Phase E persistence.
- Second signal family implementation (activity-first candidate) after weight-only evaluation.
- Care Intelligence V2 Phase 1 (#3019): child issues 01B–01J are in delivery. The planned requirements are listed in § Requirements; the plan of record is in § Care Intelligence V2 Phase 1.

## Agatha care journey — delivery record

Execute-plan **`agatha-care-journey`** (control [#1835](https://github.com/KanopeeKa/AgathaCheck/issues/1835), **completed** 2026-10-14): PR-01…PR-14 via integration branch, release [#1875](https://github.com/KanopeeKa/AgathaCheck/pull/1875) → `main`.

| Milestone | Detail |
|-----------|--------|
| **Pre-UAT on release** | Workflow run **704** on merge commit `7a6ea79` **failed** (shard 1/9) — `expectLinkedVet` locator after profile reorder (PR-04). |
| **Remedial fix** | Playwright locator update in [#1888](https://github.com/KanopeeKa/AgathaCheck/pull/1888) (dependency batch; not a standalone `/e2e-debug` PR). |
| **First green pre-UAT on `main`** | Run **705** on `895977c` (ACJ + deps + E2E fix). |

Pet-profile fact model and PUT semantics: [pet-profile-decisions.md](../../pet_profile/features/pet-profile-decisions.md) (ACJ-PF-*). Plan artifacts: [`.agents/plans/agatha-care-journey.md`](../../../../.agents/plans/agatha-care-journey.md).

### Pet profile slot order (canonical)

1. Identity card  
2. **Safeguard** (info chrome) — if active  
3. **`{Pet}'s care`** — operational centre; never outranked  
4. **At most one guidance card:** rhythm **or** welfare (tiebreak: rhythm **>** welfare, then higher severity, then oldest `created_at`)  
5. **Completeness** — only if policy allows; not mandatory when slot budget exhausted  
6. Insights (weight, health history)

Completeness nag budget: **30d** suppress per card kind after dismiss (align welfare with FR-FB-1). UI-Q-01..03: Agatha eyebrow on completeness; max **two** cards (chip + neuter); completeness not in Suggestions until welfare inbox union (PR-06+).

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
| CARE-INTELLIGENCE-D-027 | V2 per-family freshness TTLs (R-033) | `P1D` rhythm, scheduled (S1/S2) and welfare; `PT6H` weight safeguard; no regression before 01I triggers (source written after `evaluated_at` = stale). Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719224528). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-028 | V2 foster intelligence authority (D-024 interpretation) | Fosters, with or without an active placement, get personal feedback only and no shared intelligence decisions until per-decision foster permissions exist. Widening later is safe under FR-03; narrowing is not. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719335621). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-029 | V2 date-of-birth policy | A missing, invalid or future date of birth stays unknown: no age-based rule fires and age-independent rules still evaluate. Applies from 01B (#3023). Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719452101). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-030 | V2 `legacy_shared_suppression` expiry (§13.3) | Migrated ambiguous shared suppression expires 90 days after the 01D migration, staggered so suggestions do not return in one wave, or earlier on a registry material-change trigger. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719452101). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-031 | V2 rhythm lifecycle (§9) | Later = 30 days, personal, per episode. Not relevant for me = 90 days, personal, per episode. Not relevant for this pet (shared authority) lasts until a registry material-change trigger. A suggestion returns through the reopen path as a new episode. Supersedes R-015's wording when R-042 goes Live (#3026). Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-032 | V2 dismissal and acceptance ownership (§9) | Dismissal is individual (changes today's pet-level behaviour, NF-3; call out in release notes). Acceptance is pet-level and needs shared decision authority (D-024, D-028). Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-033 | V2 safeguard hiding (§9) | Safeguards are not treated like suggestions: hiding is personal, and resurfacing evidence stays pet-level, per episode. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-034 | V2 Agatha suggestions off (§9) | The preference hides proactive suggestions on every surface, the profile included. Safeguards and welfare stay on the profile. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-035 | V2 `stopped_by_user` closure (§9) | A routine closed with `stopped_by_user` counts as Not relevant for this pet until a material change (#3023 reports it, #3026 applies it). Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-036 | V2 accepted vs adjusted (§9) | `agatha_adjusted` is derived from whether the guardian changed a schedule-defining field (§7.6), not from the presence of `adjust`. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-037 | V2 multi-pet acceptance and attachments (§9) | One pet per acceptance, then offer "add for other pets". Attachments are supported as a post-commit step. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-038 | V2 completeness dismissals (§9) | Profile-completeness dismissals move from the device to server personal feedback, with a one-shot upload of existing device state. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-039 | V2 new tables and confidence (§9) | Add `intelligence_feedback` (§7.5) and `intelligence_evaluations` (§7.3) only. Confidence stays internal as `priority` and is never shown to users. Owner approval [#3054 (comment)](https://github.com/AgathaTrack/AgathaTrack/pull/3054#issuecomment-7719504747). | Live | 2026-12-15 | #3054 |
| CARE-INTELLIGENCE-D-040 | V2 closed recurring care and S1 (01B) | A closed recurring parasite prevention (`ended` or `stopped_by_user`) no longer suppresses S1 and no longer completes its suggestion. Active and paused recurring care still do. One-off items never count as current care (R-036). Owner decision: Fred's answer on the 01B decision card, recorded on [#3023](https://github.com/AgathaTrack/AgathaTrack/issues/3023#issuecomment-7747648280). Supersedes the closed-care wording the S1 test carried. | Live | 2026-12-15 | #3097 |
| CARE-INTELLIGENCE-D-041 | V2 GET budget cancel must not crash the API (01C) | Budget expiry uses `pg_cancel_backend` on the writer pid only; never `stream.destroy` on the writer connection. Full-pet system writers acquire all three family advisory keys after `ci:<pet>`. | Live | 2026-12-27 | 01C budget-cancel PR |

## Care Intelligence V2 Phase 1 (planned — #3022 / #3019)

**Status:** in delivery. The 01A rule registry, contracts and decisions are in place and change no runtime behaviour; the child issues under #3019 are in delivery. Plan of record and delivery progress: [care-intelligence-v2-phase-1-plan.md](../changes/care-intelligence-v2-phase-1-plan.md).

### Rule inventory (code, not yet wired)

Nine existing evaluator families are registered in `server/lib/careIntelligence/ruleRegistry.js` with stable `ruleId` values (`routine.*`, `observation.weight_trend`, `safeguard.weight_decline`, `welfare.*`). Schema tests live in `server/test/careIntelligence/ruleRegistry.test.js`. **01A does not import the registry from production routers.**

### Shared intelligence context (01B, R-035)

`buildIntelligenceContext` in `server/lib/careIntelligence/intelligenceContext.js` loads only registry-declared sources for the requested rules on the caller's client and clock. Callers that already hold the locked pet row pass it in to skip a redundant pets query.

| Rule family | Context rules | Sources loaded | `careStateFor` |
|-------------|---------------|----------------|----------------|
| Rhythm (GET recommendations) | `rhythm` | `care_items` projection incl. `care_source`, `care_closed_reason` | Per-family via `careFamilyFacts` in the rule engine (R-036) |
| S1 / S2 scheduler | `s1`, `s2` | care rows; weight entries (newest-first window) | S1 suppression/completion only — not on safeguard or welfare |
| Weight safeguard | `weight_safeguard` | weight entries chronological (life-stage anchor via pet weight reference fields on the locked row) | not used |
| Welfare (microchip, neuter, vaccination) | `microchip_welfare`, `neuter_welfare`, `vaccination_welfare` | pet profile columns; vaccination summary (required read — failure aborts the build) | not used |

Profile status fields map to fact kinds (`known` / `unknown` / `explicitly_negative`). Only the literals `yes`, `no` and `unknown` map to welfare semantics; other stored values count as `known` so legacy out-of-enum rows do not trigger neuter or microchip welfare. A required source that throws rejects the whole context build; a successful empty query is `known` with zero rows, not `unknown`.

Golden regression: `server/test/careIntelligence/fixtures/welfareSafeguardGoldenExpected.json` (baseline parent of #3150). Regenerate with `node server/test/careIntelligence/scripts/captureWelfareSafeguardGolden.mjs` after an intentional evaluator change. The 01C harness manifest (`server/test/careIntelligence/fixtures/reconcileGoldenManifest.json`) labels the baseline parent of merge #3093 (`21997c56`) and post-slice deltas #3107, #3124, #3141, #3150; registry-rule parity and anti-resurrection adapters are in `server/test/careIntelligence/reconcileGoldenRegistryRules.test.js` alongside the welfare companion file. Real-PostgreSQL writer races (concurrent GET, profile save, expiry sweep, TTL reuse, rollback, no-access GET, source failure freshness): `server/test/db/intelligenceEvaluations.integration.test.js` and `server/test/db/careIntelligenceSystemWriter.integration.test.js`. GET p95 evidence: `node server/test/careIntelligence/scripts/measureCareIntelligenceGetP95.mjs` (500 requests per endpoint). Migration 109 isolated up/down/up: `server/test/db/migration109Roundtrip.integration.test.js` and `server/test/migrations/109_intelligence_evaluations.test.js`.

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

### Role × action matrix (D-024; R-034)

"Shared" decisions change the pet's state for everyone. Personal feedback changes only what that user sees.

| Role | Sees intelligence | Receives inbox | Personal feedback | Accept | Not relevant for pet | Dismiss safeguard | Complete welfare |
|------|-------------------|----------------|-------------------|--------|----------------------|-------------------|------------------|
| Owner | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Co-parent | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Household full access | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Foster (active placement or not) | ✔ | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| Household can log care | ✔ | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| Carer (`pet_access`) | ✔ | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| Absence guest, active | ✔ | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| Organisation pet viewer | ✔ | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| Absence guest expired or revoked; any revoked grant | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |

- "Sees intelligence" is `HEALTH_VIEW` (`userCanAccessPet`), re-checked on every read and action, inbox included.
- "Receives inbox" is the FR-SG-4 recipient set (`listSuggestionRecipientUserIds`) after preferences and mutes. Preferences and mutes never change authority.
- Fosters get personal feedback only (D-028). `foster_placements` has no per-decision permission, so D-024's "where foster authority explicitly permits" grants nothing yet; a later issue may add such permissions and widen this.
- Today every shared decision is gated by `HEALTH_EDIT`, which also admits carers, can-log-care members and active absence guests (NF-15). HF-1 (#3020) narrows the inbox path; 01D (#3025) applies the matrix everywhere.

### Freshness guarantees (R-033; D-027)

| Family | Rules | TTL | Evaluated today | Guarantee once live |
|--------|-------|-----|-----------------|---------------------|
| Rhythm | `routine.weight_monitoring`, `routine.dental_review`, `routine.wellness_review` | `P1D` | every recommendations GET | at most 1 day old at read; immediate after a care-item write once 01I triggers exist |
| Scheduled | `routine.parasite_prevention` (S1), `observation.weight_trend` (S2) | `P1D` | daily job only | daily catch-up; immediate after a relevant write once 01I triggers exist |
| Safeguard | `safeguard.weight_decline` | `PT6H` | every safeguards GET | at most 6 hours old at read; immediate after a weight write once 01I triggers exist |
| Welfare | `welfare.microchip`, `welfare.neuter`, `welfare.vaccination` | `P1D` | GET, pet create and profile PUT | at most 1 day old; profile writes stay immediate; vaccination record writes immediate once 01I triggers exist |

- **Which families read through `ensureFresh`.** Only the three GET families (rhythm, safeguard, welfare). S1 and S2 are never reconciled on read; their TTL is met by the daily job, and 01I adds write triggers.
- **No regression before 01I.** Until a family's triggers are live, `ensureFresh` also treats state as stale when a registry source was written after `evaluated_at`, so a new weight or care item is reflected on the next read as it is today.
- **Bounded synchronous fallback.** After read-path retirement (R-050), a GET reconciles state older than its TTL (so the hard bound at read stays 1 × TTL), as a system actor, within the time budget 01C sets, and never for a caller without current access. Triggers and catch-up keep this path rare. This replaces plan §7.3's "2 × TTL".
- **Failure.** A failed evaluation keeps the last good state and records `last_error`; it does not reset `evaluated_at`. The FR-04 gate measures coverage over every eligible (pet, family), including never-evaluated and failing pairs.
- Each rule's value is `freshnessTtl` in `server/lib/careIntelligence/ruleRegistry.js` (presets in `FRESHNESS_TTL_PRESETS`).

### Planned requirements (issue → requirement map)

Each child issue's spec cites these IDs before delivery. Only the owning child's PR marks a row Live, with its tests.

| Issue | Requirements | Acceptance rows |
|-------|--------------|-----------------|
| #3020 HF-1 inbox authority | R-031, R-032, R-034 (inbox path) | CIM-16 – CIM-19 |
| #3021 HF-2 eligibility | R-029, R-030 (Live) | CIM-14, CIM-15 |
| #3023 01B context and eligibility | R-035, R-036 | CIM-23 – CIM-25, CIM-42 – CIM-44 |
| #3024 01C reconciliation foundation | R-033 (`ensureFresh`), R-037, R-038 | CIM-21, CIM-26, CIM-27 |
| #3025 01D authority and personal feedback | R-034, R-039, R-040 | CIM-22, CIM-28, CIM-29 |
| #3026 01E acceptance and rhythm lifecycle | R-041, R-042, R-043 | CIM-30 – CIM-33 |
| #3027 01F weight intelligence | R-044, R-045 | CIM-34, CIM-35 |
| #3028 01G welfare lifecycle | R-046 | CIM-36 |
| #3029 01H inbox projection | R-047, R-048 | CIM-37, CIM-38 |
| #3030 01I triggers and retirement | R-033 (triggers), R-049, R-050 | CIM-39, CIM-40 |
| #3031 01J presentation consistency | R-051 | CIM-41 |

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

## Freshness and write lock contract (01C, Live)

- **Single writer (01C scope).** All system-derived writers use the advisory-first order: `ci:<pet>` → sorted family keys (`rhythm`, `safeguard`, `welfare`) → pet row → domain rows. Rhythm, safeguard and welfare GET paths pass only the touched family; eligibility cleanup, S1/S2 generation, expiry sweeps, inbox feedback, respond paths, and pet create/update take all three family keys. Writers use `withPetIntelligenceWriter` or in-transaction `acquirePetIntelligenceAdvisoryLock` plus `acquireCareFamilyAdvisoryLocks` on profile save. Inbox cleanup uses a bounded lock wait and returns `503 intelligence_unavailable` instead of a stale empty list when the writer is busy.
- **`ensureFresh`.** Rhythm, safeguard and welfare GET handlers call `ensureFresh` with registry-backed TTLs, source watermarks under the same lock, and a 15s reconcile budget; timeout or hard failure yields `503 intelligence_unavailable` without advancing freshness. When the budget fires, `pg_cancel_backend` runs on the writer backend pid from a briefly checked-out cancel client (lazy connect, bounded wait, awaited in `onBeforeRelease` before the writer returns to the pool); the writer connection stays in the pool (no socket `destroy`), the in-flight transaction rolls back (commit guard), bounded `last_error` may be recorded best-effort, and domain rows plus `evaluated_at` cannot land after the client sees unavailable.
- **Reconciliation metrics (01C).** In-process counters in `server/lib/careIntelligence/reconciliationMetrics.js` track reconciles, withdrawals, failures, freshness lag samples, lock contention, and GET budget timeouts. They carry no pet ids or clinical payloads.
- **Freshness metadata.** `intelligence_evaluations (pet_id, rule_family)` records the last **successful** evaluation (`evaluated_at`, a legitimate negative included) and separate failure metadata. A failure never advances `evaluated_at` and never overwrites a newer success. Failure codes are an allow-list.
- **TTL per family (registry, 01A).** Routine rhythm and welfare: P1D. Safeguard: PT6H. Scheduled S1/S2: P1D. Approved TTL reuse is gated by `CARE_INTELLIGENCE_TTL_REUSE` (default off). FR-03 rollback class (a).
- **Projection rollout.** Inbox projection stays on by default; set `CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION=true` for rollback drills (FR-03 class b). Evaluator path rollback remains `CARE_INTELLIGENCE_TTL_REUSE`.
- **No-regression rule (R-033).** Until a family's triggers are live, stored state is re-evaluated when a declared source changed after `evaluated_at`, even inside the TTL.
- **Profile welfare hook.** `reconcilePetWelfareAfterProfileUpdate` calls `reconcilePet` for the welfare family only.

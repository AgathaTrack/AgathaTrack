---
title: Care Intelligence V2 — Phase 1 (foundation and consolidation) — review and delivery plan
owner: Product / Documentation
audience: both
status: proposed
status_since: 2026-12-14
folds_into: docs/domains/pet_care/features/care-intelligence.md
last_updated: 2026-12-14
tags: [pet_care, care_intelligence, notifications, plan, audit]
---

# Care Intelligence V2 — Phase 1: review and delivery plan

**Status:** proposal, waiting for review. No runtime code, GitHub issues or canonical docs have been changed.
**Input:** the "Phase 1 — Care Intelligence audit and consolidation" spec (shared in chat on 2026-12-14). Called **the spec** below.
**Checked against:** `main` at `2894589` (2026-12-14).
**Canonical docs this folds into:** [care-intelligence.md](../features/care-intelligence.md) (main doc) and
[notifications-v2-spec.md](../../notifications/features/notifications-v2-spec.md) (§FR-SG, §FR-RL, §FR-FB, NFR-6).

What this document does:

1. Checks each finding in the spec against the current code, and marks it confirmed, corrected or widened (§2).
2. Adds findings the spec missed (§3), and spec statements that conflict with current canonical docs (§4).
3. Suggests changes to the spec and the programme (§5).
4. Lays out the delivery plan: a context-gathering step, the implementation strategy, then one section per
   sub-issue, ready for the detailed review of each issue (§6–§8).

---

## 1. Verdict

**Approve the programme shape, with amendments.** The spec is accurate on almost every point I could check, and
several problems are **worse than it says**:

- **Safeguards ignore pet eligibility.** The weight safeguard fires for deceased pets, for unsupported species (a
  rabbit was tested) and from data that is years old. That breaks the canonical species-scope rule and the silence
  principle. This is the most serious gap found, and the spec does not mention it.
- **Suggestion data stays visible after access is revoked, and can still be changed.** The inbox list and the
  feedback endpoint never re-check pet access. This breaks the existing NFR-6 of Notifications v2 ("inline actions
  re-check access server-side; evidence only to users who still have access"). In the spec, N3 is listed as "requires
  integration verification"; at source level it is a confirmed gap.
- **One carer's inbox dismissal is a pet-level decision.** Dismiss or Not relevant from For you rewrites the shared
  `care_recommendations` row, so it hides the suggestion for **every** carer. The spec's proposed "dismissal is
  personal" is therefore a behaviour change, not a clarification.
- **A dismissed rhythm suggestion can never come back.** This goes beyond R3's "no date check". The unique index
  `(pet_id, care_family, suggestion_key)` and `syncPendingRecommendations` never reopen a non-pending row, so fixing
  `isDismissedRecently` alone changes nothing.
- **The accept form drops most of what the guardian reviewed.** Every accept sends `adjust = {name, frequency,
  interval}`, so the server always stamps `care_source = agatha_adjusted` with `status = accepted`. Start date,
  setting, reminders, notes and the other form fields are discarded.

Two corrections to the spec: care items have no `completed` or `deleted` status (R1), and mixed units cannot
occur in storage (the spec already notes this for W1).

---

## 2. Finding-by-finding check

Legend: **C** confirmed as written · **C+** confirmed and wider than stated · **Corr** the spec needs correcting ·
**Src** confirmed at source level; needs a real-DB test to show end-to-end impact.

Reproductions were run with `node`, importing the evaluator modules from `main` directly (synthetic data, fixed
clock 2026-12-14). The throwaway script is not committed; each reproduced case becomes a fixture in its sub-issue.

| ID | Spec claim | Verdict | Evidence | Notes for the issue review |
|----|-----------|---------|----------|----------------------------|
| R1 | `hasActiveRecurringCare` ignores status | **C+ / Corr** | `routes/careIntelligence/ruleEngine.js:23`; `loadPetContext` reads every `care_items` row (`recommendationsRouter.js:33`) | **Correction:** `care_items.status` is only `active \| paused \| closed` (CHECK `health_entries_status_check`), and closed rows carry `care_closed_reason ∈ {ended, stopped_by_user}`. "Completed" and "Deleted" are not states: one-off completion is `completed_on`, and deletion is a hard delete. Use `stopped_by_user` as the "guardian decided not to continue" signal. **Wider:** `hasVetCadence` (`:29`) suppresses permanently on any `vet_instruction` row, whatever its status or frequency. A closed one-off dental vet instruction suppresses dental rhythm forever (reproduced). S1's `isRecurringParasitePrevention` has the same gap, and S1 **completion** (`suggestionGeneration.js:106`) also counts closed routines. |
| R2 | Deceased pets qualify for rhythm, microchip and neuter | **C+** | reproduced: 3 rhythm candidates, microchip and neuter welfare true for `passed_away: true` | **Wider:** the weight safeguard also has no eligibility check (§3 NF-1). Nothing withdraws existing pending rows or inbox items when a pet is memorialised. |
| R3 | "Later" means indefinite | **C+** | `ruleEngine.js:43`; reproduced (a 2024 dismissal still suppresses) | **Wider:** even with a date check, `syncPendingRecommendations` (`recommendationsRouter.js:56-76`) skips any existing non-pending row, and the unique index blocks a new row. Resurfacing needs a **reopen path**, not just a policy. The current canonical CARE-INTELLIGENCE-R-015 ("suppress until context changes materially") conflicts with the 30-day proposal (§4). |
| R4 | Acceptance is not transactional or concurrency-safe | **Src** | `recommendationsRouter.js:183-205`: read without a lock, `createRhythmFromRecommendation` runs in its own `runCareCommand`, then a separate `UPDATE` | Real-DB concurrency tests are possible today: see `server/test/db/weightCompletionConcurrency.integration.test.js` and `careOccurrences.catchupConcurrency.integration.test.js`. |
| R5 | Stale actions are not revalidated; raw INSERT bypasses care-item validation | **C+** | `recommendationsRouter.js:95-135` | **Wider:** see NF-5 (dropped form fields, wrong provenance), NF-6 (unvalidated `adjust` values), NF-7 (accepting a dismissed or not-relevant row is allowed). |
| W1 | S2 and safeguard read the same data differently | **C** | reproduced: S2 fires on a same-day pair, on a future-dated entry, and on a young pet with `weight_management_context` set | S2 is called **without `now`** (`suggestionGeneration.js:117`), so it ignores the job clock (supports 01B's common clock). The window filter has no upper bound (`s2WeightTrend.js:40`). |
| W2 | No freshness or window; an old gap poisons recent data | **C+** | reproduced: 2022-only series is `adequate`, **and the safeguard fires in Dec 2026**; old point + gap + good recent series is `inadequate` | `evaluateWeightChangeSpec` takes `asOf` = last measurement date (`reviewRelevance.js:49`), not the evaluation date, so life stage is also judged as of the old data. Delta is first→last over the whole history. |
| W3 | Observation primitives not reused | **C** | `weightQualityPolicy.js` imports only helpers; `prepareWeightMeasurements` / `dedupeWeightMeasurementsByDate` (`lib/care/observations/weightPrimitives.js`) are unused by CIM; `loadWeightMeasurements` reads raw rows (`safeguardsService.js:71`) | — |
| W4 | Safeguard dismissal is a good base | **C, with caveat** | `safeguardsService.js` | **Caveat:** when the candidate disappears, only **active** rows are deleted (`:118`). A **dismissed** row and its `_dismiss_magnitude_bucket` live forever, so a new decline episode months later is judged against the old episode's bucket and can be suppressed. Safeguard dismissal is also **pet-level** (one carer dismisses for all), which matters for the §6 ownership decision. |
| WF1 | Withdrawal and completion are conflated | **C** | `syncPetWelfareSuggestions.js:8`, `welfareSuggestionsService.js:69` | **Also:** `complete` accepts any free-text `primary_outcome` (`welfareSuggestionsService.js:162-176`), so a client can write `withdrawn` and pass as a system withdrawal. |
| WF2 | Three dismissal models | **C+** | welfare 30 d (`dismissed_until`), rhythm indefinite, completeness on the device (`profile_completeness_dismissal_store.dart`) | **Fourth model:** `pets.chip_dismissed` / `pets.neuter_dismissed` profile flags silence welfare permanently (`microchipWelfareEvaluator.js:23`, `neuterWelfareEvaluator.js:22`). |
| WF3 | Evidence is not standardised | **C** | welfare rows have no evidence column; safeguards use `evidence_json`; S1/S2 use `suggestion_payload.evidence` | `welfare_suggestions` is **not in `regulatory/DATA_MAP.md`** (care_recommendations §1.6e and care_safeguards §1.6d are), which breaks CARE-INTELLIGENCE-R-022. |
| N1 | Profile and inbox not synchronised | **C+** | `suggestionInbox.js:146-177` projects **all** `pending` rows to **every** recipient | Rows that are no longer eligible stay `pending` for good, because no code withdraws them. Projection runs on **any HEALTH_VIEW read** of the profile (`recommendationsRouter.js:143-155`), so a view-only reader causes inbox writes for others, and the projection skips per-user dedupe suppression and rate limits. Accepting on the profile never archives other carers' inbox copies. Profile GET ignores the "Agatha suggestions off" preference, so profile cards still show. |
| N2 | Stale inbox feedback overwrites a decision | **C** | `suggestionInbox.js:201-220`: unconditional `UPDATE ... SET status` | The dedupe-key fallback updates by `(pet, family, key)` with no status guard either. |
| N3 | Access/authority contract is weak | **C (source)** | inbox list `routes/notifications.js:103` filters only by `user_id`; feedback (`suggestionInbox.js:230`) checks ownership only; no code archives suggestion rows when access is revoked | Breaks **NFR-6** of the Notifications v2 spec. Effect: a former carer keeps seeing pet-named, health-adjacent suggestions (e.g. "Rex: weight down 7%") until expiry, and can still **write** pet-level recommendation status. FR-AC-3 ("keep rows already received") conflicts with NFR-6 for suggestions; 01A must decide. Extend `server/test/db/crossTenantIdor.integration.test.js`. |
| N4 | Budgets and expiry are inconsistent | **C** | expiry refreshed on every upsert (`suggestionUpsert.js:50`); pet budget counts all recipients' rows (`suggestionRateLimits.js:17`); traversal order (`ORDER BY p.id`) | FR-RL-1 says selection is "by confidence × type priority"; the code does not do this, so it deviates from the spec. Rhythm projection (`suggestionCareFamily`) skips every budget. |
| N5 | Invalidated conditions not withdrawn | **C** | only S1 is completed (`suggestionGeneration.js:106`) | FR-RL-4 requires auto-complete "within one generation cycle". S2 and projected rhythm rows break it. |
| N6 | Confidence constants are not calibrated | **C** | `0.82` S1, `0.88` S2, `0.85` projection default | Low risk while they are not shown to users. Check the Flutter wire before deciding (01A). |
| UI-1 | Provider and refresh paths differ by surface | **C** | per-pet `petCareRecommendationsProvider`, `petCareSafeguardsProvider`, profile providers, `notificationsProvider` | — |
| UI-2 | Pending priority uses `respondedAt` | **C+** | `pet_care_presentation_policy.dart:53`, `care_compact_contextual_resolution.dart:45` | **Wider:** the `CareRecommendation` entity has **no `createdAt` field at all**, although the API sends `created_at`. The fix needs a model change. |
| UI-3 | Compact Care fetches per pet | **C+** | `care_compact_contextual_section.dart:41-44` | Each per-pet GET **runs evaluation and writes** (recommendation upsert, inbox projection to all recipients, safeguard upsert or delete). With N pets that is N×2 write-on-read requests. The cost is writes, not just latency. |
| UI-4 | Notification ID and recommendation ID overloaded | **C (mild)** | `notification_suggestion_card.dart:188-240` | The client does keep them apart (`notification.id` for feedback, `payload.recommendation_id` for accept). The real gap is that the accept path routes through `/pet/:id/care/add?careRecommendationId=` and the inbox notification is never resolved. Lower priority than the spec says. |

---

## 3. New findings (not in the spec)

| ID | Priority | Finding | Evidence | Home |
|----|----------|---------|----------|------|
| NF-1 | **P1** | Weight safeguard has **no pet eligibility**: it fires for `passed_away`, for unsupported species, and on stale-only data. This breaks "Species scope: do not generalise from cat/dog benchmarks without explicit approval" and the silence principle (R-002). | reproduced; `weightSafeguardEvaluator.js`, `safeguardsService.js:97` | 01B (eligibility) + 01D (freshness) |
| NF-2 | **P1** | **Write-on-read under HEALTH_VIEW.** GET recommendations, safeguards and welfare all insert, update or delete rows, and recommendations also write other users' inboxes. A read-only viewer changes shared state, and concurrent reads race (safeguard DELETE vs upsert). | `recommendationsRouter.js:143-155`, `safeguardsService.js:118`, `welfareSuggestionsService.js:117` | 01G (reconcile off the read path), 01F |
| NF-3 | **P1** | **Cross-carer inbox dismissal is pet-level** (see §1). One co-parent's "Not relevant" silences the suggestion for the whole household and stops future projection. | `suggestionInbox.js:201-220` | 01A decision, 01F |
| NF-4 | **P2** | **No reopen path for rhythm rows** (unique index plus skip-if-exists). | `recommendationsRouter.js:56`, index `care_recommendations_pet_family_key_idx` | 01C |
| NF-5 | **P1** | **Accept provenance is wrong and form data is lost.** The client always sends `adjust`, so every accept is stored as `care_source = agatha_adjusted` with `status = accepted`. Start date is forced to today. Setting, importance, reminders, notes, dosage, linked issue, photos and extra selected pets from the review form are discarded. | `care_suggestion_form_accept_handler.dart`, `health_entry_form_controller_submit.dart:170-202`, `ruleEngine.js:142` | 01C |
| NF-6 | **P2** | `adjust.frequency`, `frequency_interval`, `care_setting`, `care_importance` are written to `care_items` with no server validation (only DB CHECKs catch some). | `ruleEngine.js:110-143` | 01C |
| NF-7 | **P2** | Accept does not check `recommendation.status`: a `dismissed` or `not_relevant` row can be accepted, and there is no pet-eligibility re-check. | `recommendationsRouter.js:183-190` | 01C |
| NF-8 | **P2** | Dead `adjust` action: the router rejects `action=adjust` with 400, but the code below still branches on it. `adjusted` status is unreachable. | `recommendationsRouter.js:171-196` | 01C |
| NF-9 | **P2** | Safeguard dismissed rows never expire or reset between episodes (W4 caveat). | `safeguardsService.js:116-121` | 01D |
| NF-10 | **P2** | Welfare `primary_outcome` is free text from the client. | `welfareSuggestionsService.js:157-176` | 01E |
| NF-11 | **P3** | `welfare_suggestions` is missing from `DATA_MAP.md`. GDPR user export (`routes/auth/profileRouter.js`) includes none of the three intelligence tables; check whether Art. 15/20 scope requires them. | grep | 01A (regulatory review) |
| NF-12 | **P3** | Canonical `care-intelligence.md` is stale: "Still open" still lists the CareSafeguard table and guardian promotion, both shipped. Long delivery-record sections (PR-04…PR-14) break standards rule 7. | doc | 01A (consolidate) |
| NF-13 | **P3** | Two `SUPPORTED_SPECIES` and two `monthsBetween` copies (`routes/careIntelligence/shared.js`, `lib/suggestions/*`). `monthsBetween` ignores the day of month (Jan 31 → Feb 1 = 1 month). | grep | 01B |
| NF-14 | **P3** | Intelligence logic lives under `server/routes/careIntelligence/` (17 modules), but `server/lib/careIntelligence/` holds only `provenance.js`. This breaks modularity (domain logic in routes). | tree | 01A target layout; moves happen gradually in 01B–01G |

---

## 4. Conflicts between the spec and current canonical docs

These must be settled **in 01A as decision-log rows** (superseding where needed), not by implementation agents.

| Topic | Canonical today | Spec proposes | Recommendation |
|-------|-----------------|---------------|----------------|
| Rhythm dismiss/not-relevant | CARE-INTELLIGENCE-R-015: suppress "until context changes materially" | Later = 30 d; No thanks = stronger, reconcile with 90 d | Adopt 30 d / 90 d **plus** "material change" reopen triggers named per rule in the registry. Supersede R-015's wording; keep vet-cadence override. |
| Who owns dismissal | NOTIF FR-SG-6: "dismissing a card in one place dismisses it everywhere" (single source); FR-FB-1/2 per user | Dismissal is personal; acceptance is pet-level | Read FR-SG-6 as "everywhere **for that user**". Write a new decision: Later/Dismiss = per-user presentation state; Not relevant = per-user by default, with the option to apply to the whole pet; Accept = pet-level. This changes behaviour (NF-3) and must be called out in release notes. |
| Former carers' rows | NOTIF FR-AC-3: losers of access keep received rows | Revoked access → nothing accessible | For `kind = suggestion`, NFR-6 wins: archive on revocation and filter on read. Add a decision row in notifications-v2-spec. |
| Safeguard dismissal scope | Pet-level (code); not specified | Safeguards keep dedicated resurfacing | Keep pet-level resurfacing evidence. Decide whether *hiding* a safeguard is per user (recommended: per user; a safeguard is the very thing a co-parent should not miss because someone else hid it). |
| Agatha off | Notifications preference silences inbox only; profile cards still show | "Define precisely" | Recommended: the preference hides proactive suggestions everywhere (profile too). Safeguards and welfare stay on the profile (essential, quiet). Needs product sign-off. |
| Expiry vs withdrawal | NOTIF FR-RL-3 (14 d expiry) and FR-RL-4 (withdraw within a cycle) | Expiry ≠ invalidation | Agree; the reconciler must meet FR-RL-4 for every rule, so expiry is only a backstop. |

---

## 5. Suggested improvements to the spec and programme

1. **Add a security fast-track, 01F0 (PR, P1), before 01A finishes.** N3 and NF-3 are live breaches of
   NFR-6. A small server-only PR can fix them without waiting for the architecture: re-check `HEALTH_EDIT` and
   recommendation status in `applySuggestionFeedback`; never move an `accepted/adjusted` row (fixes N2); filter the
   suggestions list by current pet access; archive suggestion rows when access is revoked. Under
   `autonomous-pr-policy.md` §Escalation this is an authorization change, so it needs owner sign-off on the issue.
2. **Add an eligibility hot-fix to 01B's scope, and ship it first:** `passed_away` and species gating for the
   safeguard (NF-1), microchip and neuter (R2). It is a single-outcome PR with no contract dependency. The rest of
   01B can follow.
3. **Make 01A deliverables concrete and checkable:** the rule registry as a **code module**
   (`server/lib/careIntelligence/ruleRegistry.js`) with a JSON-schema test, plus the canonical doc. A registry that
   exists only on paper drifts. Also list the as-built inventory **per surface** (profile, wide dashboard, compact
   Care, For you) with provider and endpoint names.
4. **Split 01F into two issues.** P1 (identity, authority, response scope) is a data-contract change. P2–P3
   (projection, budgets, ordering) is delivery policy. Keeping both in one light-plan hides the escalation item
   inside a larger plan.
5. **Move "stop write-on-read" earlier.** 01G is currently last-but-one, yet NF-2 makes every other fix racy. Do the
   reconciliation **service** (01G P1) right after 01B. The triggers and scheduler (01G P2–P3) can stay later.
6. **Name the coordination with [#2973](https://github.com/AgathaTrack/AgathaTrack/issues/2973)** (Care-first
   compact UX umbrella, open). 01H touches the same compact files (`care_compact_contextual_*`). Add a "do not
   start 01H until #2973's cutover children are merged or frozen" dependency.
7. **Add a migration-safety line to every schema-touching issue** (01C, 01E, 01F): additive columns only;
   back-fill script tested on a snapshot; `database-and-migrations.md` protocol; no production data rewrite
   without an Escalation sign-off.
8. **Drop "Completed/Deleted" care states** from the R1 table (§2). Use `closed + care_closed_reason`.
9. **Each child issue should list its finding IDs** (R1…NF-14) so acceptance can be traced back to this audit.

---

## 6. Plan

### 6.0 Context gathering (before 01A is written)

A short read-only pass by whoever writes 01A. It produces evidence for the issue, not code.

| # | Gather | How | Output |
|---|--------|-----|--------|
| G1 | Live data shape | Read-only prod or UAT counts (with governance OK, R-019): rows per status in `care_recommendations`, `welfare_suggestions`, `care_safeguards`; `kind='suggestion'` rows by `type` and `suggestion_state`; pending rows on deceased pets; suggestion rows for users without current access | Sizes the back-fill and shows how many users each P1 affects |
| G2 | Recipient and capability matrix | `listSuggestionRecipientUserIds` vs `petCapabilityPolicy` HEALTH_VIEW/EDIT per role (owner, co-parent, full-access, can-log-care, view-only, org/foster) | Table in 01A |
| G3 | Surface inventory | For each surface: providers, endpoints, invalidation (`care_intelligence_invalidation.dart`), flag state | Table in 01A |
| G4 | Test inventory | Map existing Jest, real-DB, Flutter and BDD (`agatha_care_journey.feature`) tests to rule IDs | Gaps list → 01H |
| G5 | Regulatory | DATA_MAP rows for all three tables plus `suggestion_payload`; GDPR export and erasure cover | NF-11 actions |
| G6 | Doc debt | Stale sections in care-intelligence.md; Notifications v2 §FR-SG/FR-RL/FR-FB vs code | Consolidate list |

### 6.1 Implementation strategy

- **Strangler, not rewrite.** Keep the four tables and the endpoints. Put the shared layers (`context → evaluators
  → policy → reconciler → projection`) under `server/lib/careIntelligence/` and move logic out of
  `routes/careIntelligence/` one rule at a time. Each route becomes a thin adapter.
- **Pure evaluators, one impure reconciler.** Evaluators take an `IntelligenceContext` and a clock and return a
  typed **outcome** (`applicable | not_applicable | insufficient_evidence | unsupported | explained |
  suppressed | unavailable`). Only the reconciler writes, inside one transaction per pet, holding
  `pg_advisory_xact_lock(hashtext('ci:'||pet_id))` so concurrent reads, jobs and accepts serialize.
- **`unavailable` never withdraws.** If a source query fails, the reconciler leaves existing state untouched
  (the spec's §4.2 point; enforce it in tests).
- **Reads become cheap.** GET returns the reconciled state. It may call the reconciler only when state is stale
  (`evaluated_at` older than the TTL) and never for HEALTH_VIEW-only callers. Profile and compact Care stop
  writing on every view.
- **Separate decision from presentation.** Pet-level decision columns stay on the existing tables. Per-user
  presentation state (Later, hide) lives on `notifications` rows for inbox items and in a small additive
  `intelligence_user_responses (user_id, pet_id, rule_id, subject_key, response, until)` table if 01A confirms
  that per-user profile dismissal is needed. Only add that table if the decision requires it (spec §4.5).
- **Feature flags.** New reconciliation behaviour sits behind a server flag per rule family, so a rollback does
  not need a migration rollback.
- **Tests per layer:** pure evaluator fixtures (Jest); reconciler and concurrency (real PG, `server/test/db/`);
  API authority matrix (real PG); Flutter providers and policies; BDD/Playwright journeys in 01H.

### 6.2 Delivery order and dependencies

```
01F0 security fast-track (PR, P1) ───────────────────────────────┐
01B0 eligibility hot-fix (PR, P1) ──┐                            │
01A  architecture + registry (PR) ──┼─► 01B context & eligibility ─► 01G-P1 reconciler service
                                    │                                  │
                                    │          ┌───────────────────────┼───────────────────┐
                                    │          ▼                       ▼                   ▼
                                    │   01C rhythm accept/lifecycle  01D weight         01E welfare
                                    │          └──────────┬────────────┴──────────┬────────┘
                                    │                     ▼                       ▼
                                    └──────────► 01F identity/authority ─► 01F' projection/budgets
                                                              │
                                                              ▼
                                         01G-P2/P3 triggers, scheduler, observability
                                                              │
                                                              ▼
                                  01H presentation + integrated acceptance (after #2973 cutover)
```

01C, 01D and 01E can run in parallel once 01B and 01G-P1 have merged. Their shared files: `server/lib/careIntelligence/*`
(registry entries only) and `routes/careIntelligence/index.js`.

---

## 7. Sub-issues

Each section below is the seed for that child issue's detailed review. Fields: **Goal · Findings · Scope ·
Out of scope · Design notes · Open questions · Tests · DoD · Method · Depends on · Risk**.

### 01F0 — Suggestion feedback authority fast-track *(new)*

- **Goal:** No user without current pet access can see or change pet-level intelligence through the inbox.
- **Findings:** N2, N3, NF-3 (the authority part only).
- **Scope:** in `applySuggestionFeedback`, re-check `HEALTH_EDIT` on `notification.pet_id`, and refuse to move a
  recommendation out of `accepted|adjusted`. Filter `GET /notifications/suggestions` (and the general inbox, for
  `kind='suggestion'`) by `accessiblePetSql`. On access revocation or pet transfer, archive that user's active
  suggestion rows for the pet (`suggestion_state='suppressed'`).
- **Out of scope:** changing who a dismissal applies to (01A/01F).
- **Tests:** real-PG: revoked co-parent cannot list or feedback; stale dismiss after accept leaves `accepted`;
  extend `crossTenantIdor.integration.test.js`.
- **DoD:** NFR-6 tests green; a decision row in notifications-v2-spec on FR-AC-3 vs NFR-6 for suggestions.
- **Method:** PR · **Depends on:** none · **Risk:** escalation item (authorization). Needs owner sign-off on the
  issue before merge.

### 01A — Canonical architecture and rule inventory

- **Goal:** Every later issue implements against one agreed contract.
- **Findings:** all (inventory); decides §4 and §8; NF-11, NF-12, NF-14.
- **Scope:** as in the spec, plus: G1–G6 outputs; the rule registry as code (`ruleRegistry.js` with nine
  entries, no behaviour) and a schema test; a per-surface inventory; a target module layout; decision rows in
  care-intelligence.md and notifications-v2-spec.md; DATA_MAP row for `welfare_suggestions`; `/canonical-docs
  consolidate pet_care/care-intelligence` to strip delivery history.
- **Out of scope:** runtime behaviour.
- **Design notes:** registry entry fields: `ruleId, family, kind, species[], minAgeMonths, sources[],
  dedupeIdentity, lifecycle{later, notRelevant, reopenTriggers[]}, responseScope{decision, presentation},
  surfaces[], projectToInbox, engineVersion, knowledgeVersion, tests[]`.
- **Open questions:** all of §8; whether `confidence` reaches any UI (N6); GDPR export scope (NF-11).
- **Tests:** registry schema test; docs gate.
- **DoD:** decisions `Live` in canonical doc(s); requirements `Planned` with IDs; every child issue references
  them.
- **Method:** PR · **Depends on:** none (can run alongside 01F0 and 01B0) · **Risk:** low; product time.

### 01B0 — Eligibility hot-fix *(split out of 01B)*

- **Goal:** No new intelligence for deceased pets or unsupported species, on any evaluator.
- **Findings:** R2, NF-1 (eligibility part).
- **Scope:** `passed_away` and species guards in microchip, neuter and the safeguard path; on the next read,
  withdraw pending or active rows for ineligible pets.
- **Tests:** evaluator fixtures for each rule × {deceased, rabbit}.
- **Method:** PR · **Depends on:** none · **Risk:** low.

### 01B — Shared intelligence context and eligibility

- **Goal:** Every evaluator gets the same interpretation of pet, care, observations, facts and time.
- **Findings:** R1, W1 (clock), NF-13, and the remaining spec items.
- **Scope:** `buildIntelligenceContext(pool, petId, {rules, clock})` that loads only the sources the requested
  rules declare; `eligibility.js` (lifecycle, species per rule, age with a correct month calculation); a
  care-state helper `careStateFor(family) → active|paused|closed_ended|closed_stopped|none`, including
  vet-instruction authority with status; one `SUPPORTED_SPECIES` set and one `monthsBetween`; fact tri-state
  (`known | unknown | explicitly_negative`).
- **Out of scope:** evaluator thresholds; persistence.
- **Design notes:** keep the current evaluator signatures by passing context-derived arguments, and switch call
  sites one at a time.
- **Open questions:** does a `stopped_by_user` closure suppress the suggestion, and for how long? (01A)
- **Tests:** context fixtures; the R1 matrix (active, paused, closed×reason, vet-instruction closed or once).
- **DoD:** all nine registry rules consume `eligibility` and `careStateFor`.
- **Method:** PR · **Depends on:** 01A, 01B0.

### 01G-P1 — Reconciliation service *(moved earlier)*

- **Goal:** One transactional writer per pet; reads stop mutating shared state.
- **Findings:** NF-2, N5 (mechanism), the "unavailable ≠ negative" rule.
- **Scope:** `reconcilePet(pool, petId, {rules, clock, reason})` that holds an advisory lock, runs the evaluators,
  diffs against the stored rows (insert, refresh, withdraw, reopen per policy) and returns a changeset. GET
  endpoints call it only when stale and with HEALTH_EDIT, otherwise read only.
- **Tests:** real-PG: concurrent reconcile calls give a single row per identity; a source failure keeps state.
- **Method:** PR (or light-plan P1 of 01G) · **Depends on:** 01B.

### 01C — Reliable recommendation acceptance and lifecycle

- **Goal:** Accepting a suggestion creates exactly one correct routine, records exactly what happened, and the
  suggestion can come back when policy allows.
- **Findings:** R3, R4, R5, NF-4, NF-5, NF-6, NF-7, NF-8.
- **Scope:**
  - **P1 Lifecycle:** add `withdrawn` (and `expired` if 01A keeps it) to the status vocabulary; a reopen path that
    updates the same row back to `pending` with `reopened_at` (additive column) and keeps the history in the
    audit log; Later/No thanks per 01A.
  - **P2 Accept:** inside one transaction: `SELECT … FOR UPDATE` on the recommendation; re-run eligibility and
    `careStateFor` (refuse with `409 stale_recommendation` and withdraw); create the item through the same
    validator and command as `POST care_items` (accept the **full reviewed form payload**); set the status
    `accepted` or `adjusted` by comparing reviewed vs suggested; `care_source` to match; resolve inbox copies
    for all recipients.
  - **P3:** Flutter accept handler sends the full form; remove the dead adjust branch or enable it; end-to-end
    regressions.
- **Out of scope:** new rhythm families.
- **Open questions:** keep `adjust` as a separate action or derive it? (recommended: derive); keep the start date
  from the form (recommended: yes).
- **Tests:** real-PG concurrent accept → 1 care item; failure injection after insert → full rollback; stale
  accept after manual routine → 409 and withdrawn; vet-instruction present → refused.
- **DoD:** acceptance matrix rows 2–5 (§9) green.
- **Method:** light-plan (3 phases) · **Depends on:** 01B, 01G-P1 · **Risk:** schema (additive); care-item write
  path; read `database-and-migrations.md`.

### 01D — Consolidate weight intelligence

- **Goal:** S2 and the safeguard read the same prepared, current measurement set, and keep their separate
  meanings.
- **Findings:** W1, W2, W3, NF-1 (freshness), NF-9.
- **Scope:**
  - **P1:** `prepareWeightObservations(rows, clock)` built on `prepareWeightMeasurements`: drop future dates,
    dedupe by date, choose a **current segment** (the latest run with no gap > 60 d) and a **freshness gate**
    (latest observation ≤ N days old).
  - **P2:** S2 and the safeguard consume it; S2 respects life stage and management context, or labels the
    finding as factual only (01A decides); `asOf` = evaluation clock.
  - **P3:** episode boundary for safeguard dismissals (reset `_dismiss_*` when the candidate has been absent for a
    full episode); golden fixtures; harness and reference vectors re-run.
- **Out of scope:** thresholds, species scope and safeguard criteria changes without a clinical or product
  decision (CARE-INTELLIGENCE-R-018 harness must stay green).
- **Open questions:** freshness N (recommended: 60 d, matching the gap rule); S2 same-day minimum span.
- **Tests:** the §2 W1/W2 reproductions become fixtures; `evaluationHarness` and reference vectors unchanged or
  re-baselined with sign-off.
- **Method:** light-plan (3 phases) · **Depends on:** 01B, 01G-P1 · **Risk:** clinical; needs a D5-style review
  sign-off if any vector moves.

### 01E — Welfare lifecycle reconciliation

- **Goal:** Welfare guidance withdraws, reopens and respects dismissals correctly.
- **Findings:** WF1, WF2, WF3, NF-10.
- **Scope:** status `withdrawn` (distinct from `completed`); reopen from `withdrawn` when the condition returns;
  `primary_outcome` as an enum validated on the server; unify `chip_dismissed`/`neuter_dismissed` with the
  dismissal policy (keep the columns and read them through the policy); structured evidence (`evidence_json`,
  additive) using the 01A evidence contract; back-fill existing `completed + withdrawn` rows to `withdrawn`.
- **Out of scope:** new subjects; creating care items automatically.
- **Tests:** vaccination add → withdraw → remove → reopen; dismiss inside 30 d → stays hidden; client cannot
  write `withdrawn`.
- **Method:** PR (may need two: schema + back-fill, then behaviour) · **Depends on:** 01B, 01G-P1 · **Risk:**
  data back-fill on production rows (Escalation list).

### 01F — Candidate identity, response scopes and authority

- **Goal:** One identity per finding across tables and inbox rows; decisions and presentation stored per the
  01A ownership model.
- **Findings:** N1, N2/N3 (completes 01F0), NF-3, UI-4.
- **Scope:** canonical `candidate_key = ruleId:subjectKey:petId`, written to `suggestion_payload.candidate_key`
  and used for dedupe; per-user Later and hide; pet-level Accept and Not-relevant-for-pet; capability check in a
  single `authorizeIntelligenceAction(userId, petId, action)`.
- **Method:** PR or light-plan (2 phases) · **Depends on:** 01A, 01F0, 01C for the rhythm state machine ·
  **Risk:** behaviour change for co-parents. Needs release notes.

### 01F' — Inbox projection, withdrawal, budgets and ordering *(split from 01F)*

- **Goal:** For you is a delivery channel that cannot contradict the decision state, and quietness rules hold
  across all sources.
- **Findings:** N1 (projection), N4, N5, N6.
- **Scope:** the projection reads only **currently applicable** candidates from the reconciler; withdraw inbox
  rows when a candidate is withdrawn or decided; one budget function for every source, ranked by
  `priority × applicability` as in FR-RL-1; per-pet budget counted per candidate, not per recipient row;
  expiry not refreshed by unchanged upserts.
- **Tests:** a job run twice gives no duplicates; budget ordering; accepted on the profile → inbox resolved for
  all recipients.
- **Method:** light-plan (2 phases) · **Depends on:** 01F, 01G-P1.

### 01G-P2/P3 — Evaluation orchestration

- **Goal:** Intelligence is current after data changes and over time, without slowing care recording.
- **Scope:** post-commit triggers (weight entry write, care item create, close or pause, pet profile save,
  vaccination record, access change, memorialisation) enqueue `reconcilePet`. Use the existing scheduler for
  catch-up, with bounded batches and global ranking. Add metrics: reconciles, withdrawals, failures, lag. Make the
  work retryable and idempotent. A failure must never fail the care write.
- **Method:** light-plan (2 phases) · **Depends on:** 01C, 01D, 01E, 01F'.

### 01H — Presentation consistency and integrated acceptance

- **Goal:** Every surface shows the same candidate with the same identity, actions and freshness.
- **Findings:** UI-1–UI-4.
- **Scope:** add `createdAt` to `CareRecommendation`; deterministic ordering (`createdAt`, then `id`); a batched
  read `GET /care-intelligence?petIds=` if 01G makes reads cheap enough; unified invalidation; both states of the
  rollout flag; the §9 matrix as BDD/Playwright; fold into the canonical docs; delete this change doc.
- **Out of scope:** reopening navigation (#2973), styling changes.
- **Method:** light-plan (2 phases) · **Depends on:** all; #2973 cutover.

---

## 8. Product decisions for 01A (my recommendations)

The spec's table, with my recommendations marked where they differ:

| Decision | Spec recommends | This review |
|----------|-----------------|-------------|
| Later | 30 d temporary | Agree; **per user** |
| No thanks | stronger, context-specific; reconcile with 90 d | 90 d **per user** by default; optional "for this pet" (pet-level), which reopens only on a material-change trigger named in the registry |
| Old recommendation returns | only after cooldown or material change | Agree. Needs the reopen path (NF-4) |
| Dismissal owner | individual guardian | Agree, **but it changes today's behaviour** (NF-3) |
| Acceptance owner | pet-level | Agree |
| Safeguards like suggestions? | no | Agree; also decide per-user hide vs pet-level dismiss (§4) |
| Affect Care Status? | no until accepted | Agree (R-003 already) |
| Agatha off | define precisely | Proactive suggestions off everywhere; safeguards and welfare remain on the profile |
| Unsupported or deceased pets | silence | Agree, **including safeguards** (NF-1) |
| New intelligence table | not unless needed | Agree; the possible exception is `intelligence_user_responses` if per-user profile dismissal is approved |
| AI or ML now | no | Agree (R-025) |
| *(new)* Former carers' suggestion rows | — | Archive on revocation and filter on read (NFR-6 beats FR-AC-3 for suggestions) |
| *(new)* `stopped_by_user` closed routine | — | Treat as "Not relevant for pet" until a material change |
| *(new)* Confidence on the wire | — | Rename internally to `priority`; never show to users |

---

## 9. Acceptance matrix (spec matrix plus additions, mapped to issues)

| Scenario | Expected | Issue |
|----------|----------|-------|
| Pet passes away | No new intelligence; active rows and inbox items withdrawn; **no safeguard** | 01B0, 01G |
| Unsupported species | No rhythm, welfare (unless the species is supported) or safeguard | 01B0 |
| Existing care satisfies a recommendation | Not actionable; accept refused with 409 | 01C |
| Care paused, or closed `ended` / `stopped_by_user` | Interpreted per the 01A decision | 01B |
| Closed or one-off vet instruction | Does not suppress forever | 01B |
| Two concurrent accepts | Exactly one care item | 01C |
| Accept persistence fails | Full rollback | 01C |
| Accept from the review form | Every reviewed field kept; status and provenance truthful | 01C |
| Old inbox card dismissed after accept | Accept intact | 01F0 |
| Co-parent dismisses in For you | Other carers unaffected (if 01A approves per-user) | 01F |
| Access revoked | No listing, no feedback, rows archived | 01F0 |
| Data no longer supports a suggestion | Withdrawn within one cycle (FR-RL-4) | 01F', 01G |
| Source temporarily fails | No withdrawal | 01G-P1 |
| Recent weights after an old gap | Evaluated on the current segment | 01D |
| Only stale weights | No safeguard, no S2 | 01D |
| Same-day or future weights | Deduped or ignored | 01D |
| New decline episode after a dismissed one | Judged fresh | 01D |
| Welfare fact added, then removed | Withdraw, then reopen | 01E |
| Daily job run twice | No duplicates; budgets hold | 01F', 01G |
| Reader with HEALTH_VIEW only opens the profile | No writes | 01G-P1 |
| Same candidate on desktop, compact and profile | Same identity, state and freshness | 01H |

---

## 10. Out of scope

As in the spec, §8 (new symptom, activity or multi-signal intelligence, Care Plans, Tips, Seasonal, Story, ML/LLM,
premium, new tab, scheduler replacement, Pet Care redesign). Also out of scope: threshold or clinical-criteria
changes in 01D without a recorded clinical decision.

---

## 11. Next steps

1. Review this document. Agree or amend §4, §5 and §8.
2. Raise the umbrella issue and the children in the order of §6.2. Each child quotes its section from §7 and its
   finding IDs.
3. Start 01F0 and 01B0 straight away (P1, independent), and write 01A alongside them.
4. Detailed review of each issue, one at a time, using its §7 section as the agenda.

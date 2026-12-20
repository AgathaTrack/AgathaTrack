---
title: Care Intelligence V2 — Phase 1 (foundation and consolidation) — review and delivery plan
owner: Product / Documentation
audience: both
status: in-delivery
status_since: 2026-12-16
plan: care-intelligence-v2-phase-1
folds_into: docs/domains/pet_care/features/care-intelligence.md
last_updated: 2026-12-16
tags: [pet_care, care_intelligence, notifications, plan, audit]
---

# Care Intelligence V2 — Phase 1: review and delivery plan

**Status:** in delivery (01A merged; 01B and 01C slice 1 merged), **revision 2 + final-review addendum** (2026-12-14). The audit, architecture and decomposition
(1 umbrella, 2 hotfixes, 10 issues) are **approved at planning level**. §13 lists corrections that **override** §5–§10
wherever they conflict; each issue spec must carry its §13 rows before it becomes Ready. As of the 2026-12-14 snapshot below, no runtime
code, GitHub issues or canonical docs had changed. Since then 01A (#3037, #3054) has merged with canonical scaffolding and DATA_MAP rows, and
01B (#3097) and 01C slice 1 (#3093) have merged with runtime changes.
**Input:** the "Phase 1 — Care Intelligence audit and consolidation" spec (shared in chat on 2026-12-14). Called **the spec** below.
**Checked against:** `main` at `2894589` (2026-12-14).
**Canonical docs this folds into:** [care-intelligence.md](../features/care-intelligence.md) (main doc) and
[notifications-v2-spec.md](../../notifications/features/notifications-v2-spec.md) (§FR-SG, §FR-RL, §FR-FB, NFR-6).

What this document does:

1. Checks each finding in the spec against the current code, and marks it confirmed, corrected or widened (§2).
2. Adds findings the spec missed (§3), and spec statements that conflict with current canonical docs (§4).
3. Suggests changes to the spec and the programme (§5).
4. Records the review amendments (§5), the delivery structure (§6), the implementation strategy (§7), one section
   per issue for its detailed review (§8), decisions (§9) and the acceptance matrix (§10).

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
| W4 | Safeguard dismissal is a good base | **C, with caveat** | `safeguardsService.js` | **Caveat:** when the candidate disappears, only **active** rows are deleted (`:118`). A **dismissed** row and its `_dismiss_magnitude_bucket` live forever, so a new decline episode months later is judged against the old episode's bucket and can be suppressed. Safeguard dismissal is also **pet-level** (one carer dismisses for all), which matters for the §7.4 ownership model and §9 decisions. |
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
| NF-1 | **P1** | Weight safeguard has **no pet eligibility**: it fires for `passed_away`, for unsupported species, and on stale-only data. This breaks "Species scope: do not generalise from cat/dog benchmarks without explicit approval" and the silence principle (R-002). | reproduced; `weightSafeguardEvaluator.js`, `safeguardsService.js:97` | HF-2 (eligibility) + 01F (freshness) |
| NF-2 | **P1** | **Write-on-read under HEALTH_VIEW.** GET recommendations, safeguards and welfare all insert, update or delete rows, and recommendations also write other users' inboxes. A read-only viewer changes shared state, and concurrent reads race (safeguard DELETE vs upsert). | `recommendationsRouter.js:143-155`, `safeguardsService.js:118`, `welfareSuggestionsService.js:117` | 01C (writer), 01I (read-path retirement), 01H (projection) |
| NF-3 | **P1** | **Cross-carer inbox dismissal is pet-level** (see §1). One co-parent's "Not relevant" silences the suggestion for the whole household and stops future projection. | `suggestionInbox.js:201-220` | 01A decision, 01D |
| NF-4 | **P2** | **No reopen path for rhythm rows** (unique index plus skip-if-exists). | `recommendationsRouter.js:56`, index `care_recommendations_pet_family_key_idx` | 01E |
| NF-5 | **P1** | **Accept provenance is wrong and form data is lost.** The client always sends `adjust`, so every accept is stored as `care_source = agatha_adjusted` with `status = accepted`. Start date is forced to today. Setting, importance, reminders, notes, dosage, linked issue, photos and extra selected pets from the review form are discarded. | `care_suggestion_form_accept_handler.dart`, `health_entry_form_controller_submit.dart:170-202`, `ruleEngine.js:142` | 01E |
| NF-6 | **P2** | `adjust.frequency`, `frequency_interval`, `care_setting`, `care_importance` are written to `care_items` with no server validation (only DB CHECKs catch some). | `ruleEngine.js:110-143` | 01E |
| NF-7 | **P2** | Accept does not check `recommendation.status`: a `dismissed` or `not_relevant` row can be accepted, and there is no pet-eligibility re-check. | `recommendationsRouter.js:183-190` | 01E |
| NF-8 | **P2** | Dead `adjust` action: the router rejects `action=adjust` with 400, but the code below still branches on it. `adjusted` status is unreachable. | `recommendationsRouter.js:171-196` | 01E |
| NF-9 | **P2** | Safeguard dismissed rows never expire or reset between episodes (W4 caveat). | `safeguardsService.js:116-121` | 01F |
| NF-10 | **P2** | Welfare `primary_outcome` is free text from the client. | `welfareSuggestionsService.js:157-176` | 01G |
| NF-11 | **P3** | `welfare_suggestions` is missing from `DATA_MAP.md`. GDPR user export (`routes/auth/profileRouter.js`) includes none of the three intelligence tables; check whether Art. 15/20 scope requires them. | grep | 01A (regulatory review) |
| NF-12 | **P3** | Canonical `care-intelligence.md` is stale: "Still open" still lists the CareSafeguard table and guardian promotion, both shipped. Long delivery-record sections (PR-04…PR-14) break standards rule 7. | doc | 01A (consolidate) |
| NF-13 | **P3** | Two `SUPPORTED_SPECIES` and two `monthsBetween` copies (`routes/careIntelligence/shared.js`, `lib/suggestions/*`). `monthsBetween` ignores the day of month (Jan 31 → Feb 1 = 1 month). | grep | 01B |
| NF-14 | **P3** | Intelligence logic lives under `server/routes/careIntelligence/` (17 modules), but `server/lib/careIntelligence/` holds only `provenance.js`. This breaks modularity (domain logic in routes). | tree | 01A target layout; moves happen gradually in 01B–01I |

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

---

## 5. Review amendments (revision 2)

The owner's review of revision 1 (2026-12-14) approved the audit and the overall direction, and asked for seven
amendments before the issues are created. This revision applies all of them:

| # | Priority | Amendment | Where it lands |
|---|----------|-----------|----------------|
| A1 | P1 | Transactional acceptance also coordinates with concurrent **manual** care creation | §7.2, 01E |
| A2 | P1 | The reconciliation foundation is a separate, independently delivered issue | 01C |
| A3 | P1 | Intelligence stays fresh while write-on-read is retired | §7.3, 01C, 01I |
| A4 | P1 | Current pet access, suggestion-recipient eligibility, personal dismissal and shared decision authority are separate concepts | §7.4, 01A, 01D |
| A5 | P1 | One authoritative personal-feedback store across all surfaces | §7.5, 01D |
| A6 | P1 | Exactly which acceptance-form fields are supported, including multi-pet selection and attachments | §7.6, 01E |
| A7 | P2 | Episode identities, legacy feedback migration, rollback safety and clinical review boundaries | §7.7–§7.10 |

The delivery structure is now **1 umbrella · 2 urgent hotfixes · 10 ordered consolidation issues** (§6).

### 5.1 Further findings from the amendment pass

While checking the amendments against the code I found three more gaps. They are numbered after §3:

| ID | Priority | Finding | Evidence | Home |
|----|----------|---------|----------|------|
| NF-15 | **P1** | **Decision authority is wider than the recipient set.** Every pet-level intelligence decision (accept, dismiss, not relevant, safeguard dismiss, welfare complete) is gated by `HEALTH_EDIT` = `userCanManageCare`. That includes household **can-log-care** members, **any** shared `pet_access` role, fosters and **active absence guests** (sitters). None of these receive suggestions (NOTIF FR-SG-4). So a sitter can silence a suggestion or a safeguard for the whole household. | `lib/petCapabilityPolicy.js:58-62`, `lib/petAccess.js:160-167` | 01A, 01D |
| NF-16 | **P1** | **Freshness sources are uneven.** Rhythm suggestions and safeguards are evaluated **only on read**. Welfare is evaluated on read and on profile save, but **not** on vaccination-record writes. Only S1/S2 run in the daily job. So removing write-on-read without replacements would freeze three of the four paths. | `routes/careIntelligence/index.js:10-13`, `routes/pets/coreWriteRouter.js:42`, `lib/suggestions/suggestionGeneration.js` | §7.3 |
| NF-17 | **P2** | **No record of who decided.** `care_recommendations` and `welfare_suggestions` have no responder column. Profile responses are audited (`logAuditEventSafe`), but inbox-path status changes (`syncRecommendationStatusFromNotification`) are **not** audited. This limits the legacy migration (§7.8). | schema; `lib/notifications/suggestionInbox.js` | 01D, §7.8 |

R1 nuance: `createHealthEntry` can still write `status = 'completed'` for a one-off with `completed_on`. The
`health_entries_normalize_closed_status` trigger rewrites it to `closed` with `care_closed_reason = 'ended'`. The
correction in §2 stands: evaluators only ever see `active | paused | closed`.

### 5.2 Earlier suggestions, kept

- Every schema-touching issue gets the migration-safety line in §7.9.
- Drop "Completed/Deleted" care states from the spec's R1 table.
- Each child issue lists the finding IDs it closes (R1…NF-17), so acceptance traces back to this audit.
- 01J (presentation) waits for the cutover children of [#2973](https://github.com/AgathaTrack/AgathaTrack/issues/2973), which touch the same compact Care files.

---

## 6. Delivery structure

### 6.1 Umbrella — "Care Intelligence V2 — 01: Foundation and consolidation"

- **Role:** tracking and decision record only. It is not a delivery agent: keep it off the delivery board and out
  of automated delivery, like #2973.
- **Body:** objective (spec §1), the child list and its dependency graph (§6.4), and a link to this document.
  Decisions are recorded in the canonical docs; the umbrella links to them rather than repeating them.
- **DoD:** every child is closed with acceptance evidence; the §9 matrix is green; this change doc has been folded
  into the canonical doc and deleted; remaining work is listed in the Phase 2 roadmap.

### 6.2 Hotfixes (urgent, independent of 01A)

| ID | Title | Method | Findings |
|----|-------|--------|----------|
| HF-1 | Suggestion inbox authority | PR | N2, N3 (part of NF-3) |
| HF-2 | Intelligence eligibility: deceased and unsupported species | PR | R2, NF-1 (eligibility part) |

### 6.3 Consolidation issues (ordered)

| # | ID | Title | Method | Main findings | Spec ID |
|---|----|-------|--------|---------------|---------|
| 1 | 01A | Architecture, rule inventory and decisions | PR | all (inventory); NF-11, NF-12, NF-14 | 01A |
| 2 | 01B | Shared intelligence context and eligibility | PR | R1, W1 (clock), NF-13 | 01B |
| 3 | 01C | Reconciliation foundation | PR, or light-plan with 2 phases | NF-2; "unavailable ≠ negative" | part of 01G |
| 4 | 01D | Authority, response scopes and personal feedback | light-plan, 3 phases | NF-3, NF-15, NF-17, WF2; A4, A5 | part of 01F |
| 5 | 01E | Recommendation acceptance and rhythm lifecycle | light-plan, 3 phases | R3, R4, R5, NF-4…NF-8; A1, A6 | 01C |
| 6 | 01F | Weight intelligence | light-plan, 3 phases | W1–W4, NF-1 (freshness), NF-9 | 01D |
| 7 | 01G | Welfare lifecycle | PR (schema + back-fill), then PR (behaviour) | WF1, WF3, NF-10, NF-11 (row) | 01E |
| 8 | 01H | Inbox projection, withdrawal and budgets | light-plan, 2 phases | N1, N4, N5, N6, UI-4 | part of 01F |
| 9 | 01I | Evaluation triggers, scheduled catch-up and read-path retirement | light-plan, 3 phases | NF-2 (retirement), NF-16, N5 | part of 01G |
| 10 | 01J | Presentation consistency and integrated acceptance | light-plan, 2 phases | UI-1–UI-3 | 01H |

**Merges and splits:** the spec's 01F is now 01D (decisions, authority, feedback) plus 01H (projection). The spec's
01G is now 01C (foundation, delivered on its own) plus 01I (triggers and retirement). The rest keep their content
under new letters.

### 6.4 Dependency graph

```
HF-1 inbox authority ───────────┐           HF-2 eligibility ───────┐
                                │                                   │
01A decisions ──┬──► 01B context & eligibility ──┐                  │
                └──► 01C reconciliation foundation (adapters over current evaluators)
                                                 │
                       ┌─────────────────────────┼───────────────────────────┐
                       ▼                         ▼                           ▼
             01D authority & feedback   01F weight (needs 01B)      01G welfare (needs 01B)
                       │
                       ▼
             01E acceptance & rhythm (needs 01B, 01C, 01D)
                       │
                       ▼
             01H inbox projection (needs 01C, 01D, 01E)
                       │
                       ▼
             01I triggers, catch-up, read-path retirement (needs 01E, 01F, 01G, 01H)
                       │
                       ▼
             01J presentation & integrated acceptance (needs all; after #2973 cutover)
```

- HF-1 and HF-2 start straight away. 01D and 01H build on HF-1; HF-2's guards move into 01B's `eligibility`
  module.
- 01C depends only on the 01A contracts. It wraps today's evaluators with adapters, so it can run in parallel with
  01B.
- 01D, 01F and 01G can run in parallel once their dependencies are merged. They share only registry entries in
  `server/lib/careIntelligence/`.
- Create the issues with real dependency links (not a checklist in the umbrella).

---

## 7. Implementation strategy

### 7.1 Principles

- **Strangler, not rewrite.** Keep the four tables and the endpoints. Put the shared layers (`context →
  evaluators → policy → reconciler → projection`) under `server/lib/careIntelligence/` and move logic out of
  `routes/careIntelligence/` one rule at a time. Each route becomes a thin adapter.
- **Pure evaluators, one writer.** Evaluators take an `IntelligenceContext` and a clock, and return a typed
  outcome: `applicable | not_applicable | insufficient_evidence | unsupported | explained | suppressed |
  unavailable`. Only the reconciler writes intelligence state.
- **`unavailable` never withdraws.** If a source query fails, the reconciler leaves existing state untouched.
- **Decision and presentation stay separate** (§7.4, §7.5).
- **Every behaviour change is behind a server flag per rule family**, so a rollback never needs a migration
  rollback (§7.9).
- **Tests per layer:** pure evaluator fixtures (Jest); reconciler, locking and concurrency on real PostgreSQL
  (`server/test/db/`); the API authority matrix on real PostgreSQL; Flutter providers and policies; BDD and
  Playwright journeys in 01J.

### 7.2 Locking: acceptance, manual creation and reconciliation (A1)

**Today:** manual creation (`createHealthEntry`, `lib/health/healthEntryWriteService.js:37`) locks only the new
care item's own row. Acceptance takes no lock on the recommendation. Nothing serializes "is there already a
routine of this family for this pet?" between the two.

**Contract.** One advisory lock key per *(pet, care family)*:
`pg_advisory_xact_lock(hashtext('care-family:' || pet_id || ':' || care_family))`. Every transaction that can
create or re-establish care of a registered family takes it **first**: acceptance, manual create, and status
changes that resume a paused routine or reopen a closed one. The reconciler takes a coarser per-pet key
(`'ci:' || pet_id`). Acquisition order is always **pet key → family key → rows**, which avoids deadlocks.

**Acceptance, inside one transaction:**
1. Take the pet and family locks.
2. `SELECT … FOR UPDATE` the recommendation. It must be `pending`; otherwise return `409 recommendation_not_pending`
   with the current state (an already-accepted recommendation returns `200` with the linked item, as today).
3. Re-run eligibility and `careStateFor(family)` inside the transaction. If care of that family now exists (for
   example created manually a moment ago), set the recommendation to `resolved` (reason
   `satisfied_by_care_item`, linking that item) and return `409 stale_recommendation`.
4. Create the item through the **same validated command** as manual creation. This means extracting an in-transaction core
   (`createCareItemInTx(db, userId, body)`) from `createHealthEntry` and `runCareCommand`. Today `runCareCommand`
   opens its own transaction and runs catch-up first; a new item needs no catch-up.
5. Update the recommendation (`accepted` or `adjusted`, `health_entry_id`, `responded_by`), write the audit row,
   and queue projection updates. Commit.

**Manual create, inside its own transaction:** take the family lock, insert, then resolve any `pending`
recommendation of that family for the pet (`resolved`, `satisfied_by_care_item`). Manual creation is **never
refused** because a suggestion exists: the guardian's explicit action wins. A manual duplicate of an existing
routine keeps today's behaviour, outside this programme.

**Guaranteed outcomes** (real-PostgreSQL tests in 01E):

| Race | Result |
|------|--------|
| Accept ‖ accept | One care item; the second call returns 200 with the same item |
| Manual create commits first, then accept | Accept returns 409 and the recommendation is `resolved` → no duplicate |
| Accept commits first, then manual create | Both items exist (the guardian chose to add one); the recommendation stays `accepted` |
| Accept ‖ reconciler withdrawal | Serialized by the pet key; whichever runs second sees the committed state |
| Failure after item insert | Full rollback: no item, recommendation still `pending` |

### 7.3 Freshness while retiring write-on-read (A3)

**Current freshness sources** (NF-16):

| Family | Read (GET) | Profile save | Domain write | Daily job |
|--------|-----------|--------------|--------------|-----------|
| Rhythm (3 rules) | ✔ evaluates, writes, projects | — | — | — |
| Safeguard | ✔ evaluates, upserts or deletes | — | — | — |
| Welfare (3 rules) | ✔ | ✔ | ✘ vaccination records | — |
| S1, S2 | — | — | — | ✔ |

**Rule: no family loses a freshness source until its replacement is live and measured.**

1. **01C (foundation)** keeps the same freshness points but moves the writing into the reconciler. GET calls
   `ensureFresh(petId, family)`. That reconciles under the pet lock **as a system actor** when the stored
   `evaluated_at` is older than the family's TTL; otherwise it only reads. A read never writes as the caller,
   and never writes other users' inboxes directly (projection is the reconciler's job). New additive table
   `intelligence_evaluations (pet_id, rule_family, evaluated_at, engine_version, outcome_digest, last_error,
   attempts)` tracks freshness. It is justified because there is no column today that can say "evaluated at T,
   nothing applies".
2. **01I (triggers)** adds post-commit triggers per family: weight write or delete; care item create, status
   change or delete; pet profile save; vaccination record write; memorialisation; access grant or revoke; transfer.
   The daily job covers every family with bounded batches, global ranking and retries.
3. **Retiring read-time reconciliation, one family at a time**, needs: triggers live for every source the
   registry lists for that family; daily catch-up covering it; and the staleness metric
   (`now − evaluated_at` at p95) within target for 7 days in UAT. After that, GET only reads, with a bounded
   synchronous fallback for state older than ~~2 ×~~ 1 × TTL (superseded by canonical R-033 / D-027, 2026-12-15). The fallback stays permanently as a safety net.
4. **Care writes never fail** because reconciliation failed. Triggers are post-commit, idempotent and retried.
   Failures are logged in `intelligence_evaluations.last_error` and in metrics.

### 7.4 Access, recipients, personal feedback and decision authority (A4)

Four separate concepts. Today the code mixes them (NF-3, NF-15):

| Concept | Meaning | Today | Proposed source of truth |
|---------|---------|-------|--------------------------|
| **Current pet access** | May see the pet's health-adjacent intelligence now | `HEALTH_VIEW` (`userCanAccessPet`) on profile endpoints; **not** checked on the inbox (N3) | `HEALTH_VIEW`, checked on **every** read and action, inbox included (HF-1) |
| **Recipient eligibility** | Gets proactive delivery (For you, push) | `listSuggestionRecipientUserIds`: owner, co-parent, household full access, minus preferences and mutes | Same set (FR-SG-4), computed at projection time **and re-checked on read** |
| **Personal feedback** | Changes what *this user* sees (Later, hide, Not relevant for me) | Mixed: inbox rows per user; profile and inbox both write **pet-level** state | Per user, in one store (§7.5). Allowed for anyone with current access |
| **Shared decision authority** | Changes the pet's state for everyone (accept, Not relevant for this pet, safeguard dismissal, welfare complete) | `HEALTH_EDIT` = also can-log-care, any shared role, fosters and absence guests | Proposed: **owner, co-parent, household full access** (the recipient roles) and an active foster for a foster pet. Can-log-care members and absence guests may record care but not make intelligence decisions. Product decision in 01A |

01A produces a role matrix: owner, co-parent, household full access, household can-log-care, view-only share,
foster (active, ended), absence guest (active, expired), organisation member. For each role it states: sees
profile intelligence · receives inbox · personal feedback · accept · not-relevant-for-pet · dismiss safeguard ·
complete welfare. 01D implements it as one function, `authorizeIntelligence(userId, petId, action)`, used by every
endpoint, and backs it with a real-PostgreSQL matrix test.

### 7.5 One personal-feedback store (A5)

**Today there are six places that hold feedback:**

| # | Store | Scope | Surfaces |
|---|-------|-------|----------|
| 1 | `notifications.suggestion_state` / `suggestion_expires_at` | per user | For you |
| 2 | `care_recommendations.status` | pet (written by any one carer) | profile, compact, wide; also written from For you |
| 3 | `welfare_suggestions.status` / `dismissed_until` | pet | profile |
| 4 | `care_safeguards.status` (dismissed) | pet | profile, compact |
| 5 | `profile_completeness_dismissal_store.dart` | device | profile |
| 6 | `pets.chip_dismissed` / `pets.neuter_dismissed` | pet (profile fact) | profile, welfare evaluators |

**Proposed model:**

- **Personal feedback** lives in one additive table:
  `intelligence_feedback (id, user_id, pet_id, candidate_key, episode_key NULL, response ∈ {later, hide,
  not_relevant}, until NULL, surface, created_at, superseded_at NULL)`. It is the only authority for "should
  *this user* see this candidate". Every surface writes and reads it through one API.
  - **Why a new table** (spec §4.5 asks for a reason): inbox rows exist only for recipients who have Agatha
    suggestions on and have not muted the pet, so they cannot hold profile dismissals by anyone else. The pet-level
    tables have no user dimension.
- **Pet-level decisions** stay on the domain tables (stores 2–4). They gain `responded_by` (NF-17). Only actions
  that pass shared decision authority (§7.4) may write them.
- **Inbox rows become projections.** Their `suggestion_state` mirrors the feedback and decision state for
  display and budgets, but generation and the profile never read it as authority.
- **Store 5** (device-local completeness) moves to the server only if 01A decides completeness chrome is
  intelligence. Recommended: yes, as `candidate_key = completeness:<slot>:<pet>`, with a one-shot client upload
  of existing local dismissals.
- **Store 6** stays a profile fact (the guardian's answer about the pet). The welfare policy reads it as "Not
  relevant for this pet", without a separate dismissal path.

### 7.6 Acceptance form contract (A6)

The review form (`HealthEntryFormState`) carries about 35 fields. For acceptance, each field is **supported**,
**fixed** (the server sets it; a different client value returns 400) or **rejected** (a non-empty value returns
400):

| Field(s) | Rule | Notes |
|----------|------|-------|
| `pet_id`, multi-pet `selectedPetIds` | **Fixed**: exactly the recommendation's pet | A recommendation belongs to one pet. The form locks the pet selector in review mode, and the server rejects a mismatch. Other pets use the ordinary create flow afterwards; the success screen can offer "Add for other pets too". |
| `care_family` | **Fixed** to the recommendation's family | |
| `care_planning` | **Fixed** `planned` | |
| `type` | **Fixed**, derived (`rejectClientTypeField`) | |
| `care_source` | **Fixed**, derived: `agatha_accepted` or `agatha_adjusted` (below) | |
| `name` | Supported | trimmed, 1–255 |
| `frequency`, `frequency_interval`, `recurrence_anchor`, `repeat_end_date`, `schedule_times` | Supported | the same `validateScheduleShape` as manual create |
| `start_date` / `next_due_date` | Supported; default today | same calendar-date rules as manual create |
| `remind_days_before` | Supported | |
| `care_setting`, `care_importance`, `importance_overridden` | Supported | family defaults when omitted |
| `notes` | Supported | |
| `provider_contact_id`, `provider_typed_name` | Supported | existing provider validation and ownership check |
| `care_blocks` | Supported for families that allow blocks | existing validation |
| `health_issue_id` | Supported | must belong to the same pet |
| `dosage` | Rejected for rhythm families (weight, dental, wellness) | revisit if a medication rhythm is registered |
| `completed_on`, mark-completed, `late_completion_choice`, booster planned dates | Rejected | acceptance creates a planned routine; the form already skips the mark-completed prompt in review mode |
| **Attachments** (pending photos and documents) | Supported, as a **separate post-commit step** | Same as manual create today: upload to the new item id after the accept commits. An upload failure does not undo the acceptance; the form shows the existing document-error result, and retry is idempotent. |

**Accepted vs adjusted.** The status is `adjusted` when any **schedule-defining** field differs from the
suggestion: name, frequency, interval, recurrence anchor, schedule times or start date other than the default.
Enrichment fields (notes, reminders, provider, linked issue, attachments, setting, importance) do not make it
`adjusted`. `care_source` follows the status. The dead `action=adjust` branch is removed: adjusted is **derived**,
not chosen by the client. Final call in 01A.

**Wire:** `POST /pets/:id/care-recommendations/:rid/accept` with a `care_item` body that uses the manual-create
schema, plus `expected_status: "pending"`. The old `respond` + `adjust` shape is still accepted during a
deprecation window of one release, mapped to the new contract.

### 7.7 Candidate and episode identity (A7)

- **`candidate_key`** = `ruleId:subjectKey:petId`. Stable for the life of the pet (for example
  `routine.dental_review:dental:<pet>`).
- **`episode_key`** = `candidate_key` + `@` + episode start marker. An episode is one continuous period in which
  the candidate is applicable. It ends when the candidate is withdrawn, resolved or decided.
  An absence shorter than the rule's **episode gap** does not end it, which avoids flapping.

| Rule | Episode starts when | Episode ends when | Episode gap |
|------|--------------------|-------------------|-------------|
| `routine.*` (3) | the candidate becomes applicable (no care of the family; eligible age) | accepted, resolved by care, withdrawn | 7 d |
| `routine.parasite_prevention` (S1) | same | same | 7 d |
| `observation.weight_trend` (S2) | the first date of the current observation segment, plus direction | trend below threshold, or the segment ends | 14 d |
| `safeguard.weight_decline` | the first date of the current segment where the decline is classified material | not classified for a full episode gap; a new segment | 30 d |
| `welfare.microchip` / `neuter` / `vaccination` | the fact enters the triggering state (for example `identification_status = no`) | the fact leaves that state | 0 d (fact-driven) |

**What feedback attaches to:** Later → the episode (until the date). Hide or Not relevant for me → the episode
by default. **Not relevant for this pet** → the candidate (all episodes) until a material-change trigger named
in the registry. Safeguard resurfacing hysteresis (R-016) applies **within an episode**. A new episode starts
fresh, which fixes NF-9.

### 7.8 Legacy feedback migration (A7)

| Legacy state | Migrates to | Attribution | Risk and handling |
|--------------|-------------|-------------|-------------------|
| `care_recommendations.status = dismissed` (indefinite today) | personal `later`, `until = migration date + 30 d + stagger (0–30 d by pet hash)` | responder from `audit_events` (profile path), else the notification row's `user_id` (inbox path), else **every current recipient** | Without staggering, all old dismissals would reappear on the same day (a "nag wave"). Budgets (01H) also cap it. |
| `not_relevant` | personal `not_relevant`, `until = migration + 90 d`; flagged pet-level only when the audit shows an owner or co-parent made it | as above | Conservative: never less suppression than today on migration day |
| `accepted` / `adjusted` | unchanged (pet-level) | `responded_by` back-filled from audit where found | — |
| `notifications` dismissed or not relevant, with a future `suggestion_expires_at` | personal feedback with the same `until` | the row's `user_id` | exact |
| `welfare_suggestions` dismissed | personal `later` for every current recipient, keeping `dismissed_until` | no responder recorded | conservative |
| welfare `completed + primary_outcome = withdrawn` | `withdrawn` status (01G) | system | — |
| `care_safeguards` dismissed | stays pet-level evidence; personal `hide` for every current recipient | — | episode reset applies only after the next episode starts |
| device-local completeness | one-shot client upload, if 01A adopts §7.5 store 5 | device user | lossy but harmless |

All back-fills are idempotent and re-runnable, ship with a dry-run count, and run first on a production-like
snapshot. Under §Escalation in `autonomous-pr-policy.md` they are production data migrations and need owner
sign-off.

### 7.9 Rollback safety (A7)

- **Additive only** in Phase 1: new tables and nullable columns; every migration has a tested `_down`. No column
  drops or renames. The legacy columns stay **written** for the whole phase.
- **Dual-write, then switch reads.** Each family has a flag (`ci_<family>_v2`). With it on, new code writes the new
  stores **and** keeps legacy columns correct. Reads switch to the new stores. With it off, legacy readers see
  correct data. **Rollback = flag off**, with no data repair.
- **Rollback test per schema issue** (real PostgreSQL): migrate up → back-fill → flag on → exercise → flag off →
  assert legacy reads match a pre-change snapshot of behaviour; then migrate down on a copy.
- **Back-fills are reversible:** each writes a `migration_batch` id, and a script removes or undoes rows by batch.
- **Read-path retirement (§7.3)** is per family and per flag. Turning it back on restores read-time
  reconciliation.

### 7.10 Clinical review boundaries (A7)

| Change type | Engineering only (code review) | Needs a recorded clinical and product decision |
|-------------|-------------------------------|------------------------------------------------|
| Data hygiene: drop future dates, dedupe same-day entries, validate shape and units | ✔ | |
| Eligibility under **existing** canonical scope (deceased; cat and dog only) | ✔ | |
| Lifecycle, authority, persistence, projection, budgets | ✔ | |
| Thresholds (5 %, 0.3 kg, ≥3 measurements, 14 d span, 60 d gap, z 3.5, life-stage 12 months, hysteresis buckets) | | ✔ |
| Freshness window value and the current-segment rule (they change which pets get a safeguard) | | ✔ |
| S2 adopting life-stage or management-context suppression (changes what is shown) | | ✔ |
| Species-scope expansion; new explanations or suppressions | | ✔ |
| Copy that implies clinical meaning | | ✔ (and `copy-tone.md`) |

**Gate:** the reference vectors (`routes/careIntelligence/referenceVectors/weightReviewRelevance.json`) and
benchmark cases may change only in a PR that cites a decision-log row with the reviewer's sign-off
(CARE-INTELLIGENCE-R-018, D-004/D-005 style). 01F adds a test that fails when vectors change without a matching
`knowledge_version` bump.

---

## 8. Issues

Each section below is the seed for that issue's detailed review. Fields: **Goal · Findings · Scope · Out of scope
· Open questions · Tests · DoD · Method · Depends on · Risk**.

### HF-1 — Suggestion inbox authority (hotfix)

- **Goal:** Nobody without current pet access can see or change pet intelligence through the inbox.
- **Findings:** N2, N3; the authority part of NF-3.
- **Scope:** `applySuggestionFeedback` re-checks `HEALTH_VIEW` and only writes the recommendation status when the
  user has `HEALTH_EDIT`. It never moves a recommendation out of `accepted|adjusted`. The suggestions list and the
  general inbox filter `kind='suggestion'` by `accessiblePetSql`. On access revocation, household removal or
  transfer, archive that user's active suggestion rows for the pet (`suppressed`).
- **Out of scope:** changing who a dismissal applies to (01D).
- **Tests:** real PostgreSQL: a revoked co-parent cannot list or give feedback; a stale dismiss after accept leaves
  `accepted`; extend `crossTenantIdor.integration.test.js`.
- **DoD:** NFR-6 covered; a decision row in notifications-v2-spec on FR-AC-3 vs NFR-6 for suggestions.
- **Method:** PR · **Depends on:** none · **Risk:** authorization change (Escalation) → owner sign-off on the
  issue.

### HF-2 — Intelligence eligibility: deceased and unsupported species (hotfix)

- **Goal:** No new intelligence for deceased pets or unsupported species, from any evaluator.
- **Findings:** R2, NF-1 (eligibility part).
- **Scope:** `passed_away` and species guards in the microchip, neuter and safeguard paths. On the next read,
  withdraw pending or active rows for ineligible pets (welfare: `completed/withdrawn`, as today; safeguard: delete
  active, as today).
- **Out of scope:** the freshness gate (01F).
- **Tests:** evaluator fixtures for each rule × {deceased, rabbit}.
- **Method:** PR · **Depends on:** none · **Risk:** low. It narrows output within the existing canonical scope
  (§7.10, engineering only).

### 01A — Architecture, rule inventory and decisions

- **Goal:** Every later issue implements against one agreed contract.
- **Scope:**
  - Context gathering G1–G6 (§8.1 below).
  - **Rule registry as code** (`server/lib/careIntelligence/ruleRegistry.js`, nine entries, no behaviour) with a
    schema test. Fields: `ruleId, family, kind, species[], minAgeMonths, sources[], triggers[], freshnessTtl,
    candidateKey, episode{start, end, gapDays}, lifecycle{later, notRelevant, reopenTriggers[]},
    authority{decide, personal}, surfaces[], projectToInbox, engineVersion, knowledgeVersion, clinicalOwner,
    tests[]`.
  - Candidate, evidence and outcome contracts.
  - Decisions in §9 recorded as `CARE-INTELLIGENCE-D-0xx` (and NOTIF rows where they belong); requirements
    added as `Planned`.
  - The role matrix (§7.4), feedback model (§7.5), form contract (§7.6), episode table (§7.7), migration map
    (§7.8), flag plan (§7.9) and clinical boundary table (§7.10), all agreed.
  - DATA_MAP rows: `welfare_suggestions`, the planned `intelligence_feedback` and `intelligence_evaluations`; the
    GDPR export decision (NF-11).
  - `/canonical-docs consolidate pet_care/care-intelligence`, which strips the delivery history (NF-12).
- **Out of scope:** runtime behaviour.
- **DoD:** decisions `Live`; every child issue references its requirement and decision IDs.
- **Method:** PR · **Depends on:** none · **Risk:** product time; several decisions are on the Escalation list
  (authority, data migration).

#### 8.1 Context gathering (inside 01A)

| # | Gather | How | Output |
|---|--------|-----|--------|
| G1 | Live data shape | Read-only production or UAT counts (with governance approval, R-019): rows per status in the three tables; `kind='suggestion'` rows by type and state; pending rows on deceased pets; suggestion rows for users without access; dismissals by path (audit vs inbox) | Sizes the back-fill and the nag-wave risk; shows how many users each P1 affects |
| G2 | Role matrix today | `listSuggestionRecipientUserIds` vs `petCapabilityPolicy` per role | First half of the §7.4 matrix |
| G3 | Surface inventory | For each surface: providers, endpoints, invalidation, flag state | 01J baseline |
| G4 | Test inventory | Map Jest, real-DB, Flutter and BDD (`agatha_care_journey.feature`) tests to rule IDs | Gaps → 01J |
| G5 | Regulatory | DATA_MAP; GDPR export and erasure coverage | NF-11 |
| G6 | Doc debt | care-intelligence.md and Notifications v2 vs code | Consolidate list |

### 01B — Shared intelligence context and eligibility

- **Goal:** Every evaluator gets the same interpretation of the pet, its care, observations, facts and time.
- **Findings:** R1, W1 (clock), NF-13; absorbs HF-2's guards.
- **Scope:** `buildIntelligenceContext(pool, petId, {rules, clock})`, which loads only the registry-declared
  sources. `eligibility.js` (lifecycle; species per rule; age with a correct month calculation).
  `careStateFor(family) → active | paused | closed_ended | closed_stopped | none`, including vet-instruction
  authority that respects status. One `SUPPORTED_SPECIES` and one `monthsBetween`. Facts as `known | unknown |
  explicitly_negative`.
- **Out of scope:** thresholds; persistence.
- **Open questions:** how long a `stopped_by_user` closure suppresses (01A).
- **Tests:** context fixtures; the R1 matrix.
- **Method:** PR · **Depends on:** 01A.

### 01C — Reconciliation foundation (delivered on its own)

- **Goal:** One transactional, idempotent writer for intelligence state. Reads stop writing as the caller, and
  freshness is unchanged.
- **Findings:** NF-2; "unavailable ≠ negative".
- **Scope:** `reconcilePet(pool, petId, {families, clock, reason, actor: 'system'})`. Under the pet lock (§7.2) it
  runs the evaluators through **adapters over today's code** (independent of 01B). It diffs against stored rows
  (insert, refresh, withdraw, reopen-when-the-policy-allows) and returns a changeset. Also: the
  `intelligence_evaluations` table; `ensureFresh` on the three GET paths (§7.3 step 1); metrics.
- **Out of scope:** new triggers (01I); policy changes (the adapters keep today's behaviour exactly).
- **Tests:** real PostgreSQL: concurrent `ensureFresh` calls produce one row per identity; a source failure keeps
  state; a HEALTH_VIEW reader causes no caller-attributed writes; a golden comparison shows the same outputs as
  today for every registry rule.
- **DoD:** every intelligence write goes through `reconcilePet`; no behaviour change visible to users.
- **Method:** PR, or a 2-phase light-plan (service, then adoption) · **Depends on:** 01A · **Risk:** schema
  (additive); performance of `ensureFresh`. Measure p95 GET latency before and after.

### 01D — Authority, response scopes and personal feedback

- **Goal:** Who may see, receive, hide and decide is explicit and enforced, and personal feedback has one store.
- **Findings:** NF-3, NF-15, NF-17, WF2; A4, A5.
- **Scope:**
  - **P1:** `authorizeIntelligence` and the role matrix on every endpoint; `responded_by` columns.
  - **P2:** the `intelligence_feedback` table and API; all surfaces write personal feedback there, and inbox
    rows mirror it; legacy migration (§7.8) behind `ci_feedback_v2`.
  - **P3:** completeness store migration (if adopted); remove pet-level writes from the personal paths.
- **Out of scope:** projection budgets (01H).
- **Tests:** real-PostgreSQL role × action matrix; co-parent A hides, co-parent B still sees; a sitter cannot
  decide; migration dry run and rollback (§7.9).
- **Method:** light-plan (3 phases) · **Depends on:** 01A, 01C, HF-1 · **Risk:** behaviour change for
  co-parents (release notes); production data migration (Escalation).

### 01E — Recommendation acceptance and rhythm lifecycle

- **Goal:** Accepting creates exactly one correct routine, records exactly what happened, and coordinates with
  manual creation. Suggestions come back only when the policy says so.
- **Findings:** R3, R4, R5, NF-4…NF-8; A1, A6.
- **Scope:**
  - **P1 Lifecycle:** statuses `resolved` and `withdrawn`; a reopen path that sets the same row back to `pending`
    with `reopened_at` and a new `episode_key`; Later and No thanks per the 01A decisions.
  - **P2 Accept:** the §7.2 transaction; `createCareItemInTx` extracted and shared with manual create; the family
    lock in manual create and in resume or reopen; the §7.6 contract and the new endpoint.
  - **P3 Client and close-out:** the review form sends the full contract, locks the pet selector, keeps
    attachments post-commit; remove the dead adjust branch; end-to-end regressions.
- **Out of scope:** new rhythm families.
- **Tests:** every race in §7.2 on real PostgreSQL; failure injection after insert; each §7.6 field accepted or
  rejected as specified; adjusted vs accepted derivation.
- **Method:** light-plan (3 phases) · **Depends on:** 01B, 01C, 01D · **Risk:** care-item write path; read the
  `database-and-migrations.md` protocol first.

### 01F — Weight intelligence

- **Goal:** S2 and the safeguard read the same prepared, current measurements, and keep their separate
  meanings.
- **Findings:** W1–W4, NF-1 (freshness), NF-9.
- **Scope:**
  - **P1:** `prepareWeightObservations(rows, clock)` on top of `prepareWeightMeasurements`: drop future dates;
    dedupe by date; current segment; freshness gate.
  - **P2:** S2 and the safeguard consume it; `asOf` becomes the evaluation clock; episode keys per §7.7.
  - **P3:** episode-scoped dismissal; golden fixtures; harness and vectors.
- **Out of scope:** any change in the §7.10 "needs decision" column without that decision.
- **Open questions:** freshness window (proposed 60 d), current-segment rule, S2 context handling. **All three
  are clinical decisions.**
- **Tests:** the §2 reproductions become fixtures; the vector-parity test.
- **Method:** light-plan (3 phases) · **Depends on:** 01B, 01C · **Risk:** clinical, via the §7.10 gate.

### 01G — Welfare lifecycle

- **Goal:** Welfare guidance withdraws, reopens and respects decisions correctly.
- **Findings:** WF1, WF3, NF-10; the DATA_MAP row from NF-11.
- **Scope:** status `withdrawn` (back-fill from `completed + withdrawn`); reopen from `withdrawn` when the fact
  returns; `primary_outcome` as a server-side enum; structured `evidence_json` using the 01A contract; register
  the vaccination-record write as a source (the trigger is wired in 01I).
- **Out of scope:** new subjects; automatic care creation.
- **Tests:** add a vaccination → withdraw → remove it → reopen; the client cannot write `withdrawn`; back-fill
  dry run and rollback.
- **Method:** PR (schema + back-fill) then PR (behaviour) · **Depends on:** 01B, 01C · **Risk:** production
  back-fill (Escalation).

### 01H — Inbox projection, withdrawal and budgets

- **Goal:** For you is a delivery channel that never contradicts decision or feedback state, and the quietness
  rules hold across every source.
- **Findings:** N1, N4, N5, N6, UI-4.
- **Scope:**
  - **P1:** the reconciler projects only **currently applicable**, not personally suppressed candidates, to
    eligible recipients. It withdraws or resolves inbox rows when a candidate is withdrawn or decided.
    `candidate_key` goes into `suggestion_payload`.
  - **P2:** one budget function for every source, ranked by `priority × applicability` (FR-RL-1); the pet budget
    counts candidates, not recipient rows; expiry is not refreshed by unchanged upserts; `confidence` renamed to
    internal `priority` and kept off user-facing payloads.
- **Tests:** a job run twice makes no duplicates; budget ordering; accepted on the profile → resolved in every
  inbox; personal hide → only that inbox.
- **Method:** light-plan (2 phases) · **Depends on:** 01C, 01D, 01E.

### 01I — Evaluation triggers, scheduled catch-up and read-path retirement

- **Goal:** Intelligence is current after data changes and over time, without slowing care writes, and reads
  become read-only.
- **Findings:** NF-2 (retirement), NF-16, N5.
- **Scope:**
  - **P1:** post-commit triggers for every source the registry declares (§7.3 step 2).
  - **P2:** daily catch-up for every family (bounded, ranked, retried, idempotent).
  - **P3:** per-family retirement of read-time reconciliation, using the §7.3 step 3 gate, with the fallback and
    dashboards.
- **Tests:** each trigger reconciles its families; a trigger failure leaves the care write committed; a
  repeated job is idempotent; the staleness metric.
- **Method:** light-plan (3 phases) · **Depends on:** 01E, 01F, 01G, 01H.

### 01J — Presentation consistency and integrated acceptance

- **Goal:** Every surface shows the same candidate with the same identity, actions and freshness.
- **Findings:** UI-1–UI-3.
- **Scope:** `createdAt` on `CareRecommendation`; deterministic ordering (`createdAt`, then `id`); a batched read
  (`GET /care-intelligence?petIds=`) now that reads are cheap; unified invalidation; both states of the rollout
  flag; the §10 matrix as BDD and Playwright; fold this doc into the canonical docs and delete it.
- **Out of scope:** reopening navigation (#2973); styling.
- **Method:** light-plan (2 phases) · **Depends on:** all; the #2973 cutover.

---

## 9. Product decisions for 01A

| Decision | Spec | This plan recommends |
|----------|------|----------------------|
| Later | 30 d temporary | 30 d, **personal**, per episode |
| No thanks | stronger; reconcile with 90 d | Personal 90 d per episode; optional **Not relevant for this pet** (shared authority) until a registry material-change trigger. Supersedes R-015's wording |
| Old recommendation returns | after cooldown or material change | Yes, via the reopen path and a new episode |
| Dismissal owner | individual | Individual (changes today's behaviour: NF-3) |
| Acceptance owner | pet-level | Pet-level, **shared decision authority** only (§7.4) |
| Who has shared decision authority | — | Owner, co-parent, household full access; active foster for a foster pet. **Not** can-log-care members or absence guests |
| Safeguards like suggestions? | no | No. Hide is personal; resurfacing evidence stays pet-level, per episode |
| Affect Care Status? | no until accepted | No (R-003) |
| Agatha off | define | Proactive suggestions hidden on every surface; safeguards and welfare stay on the profile |
| Unsupported or deceased pets | silence | Silence, including safeguards (HF-2) |
| Former carers' suggestion rows | — | Archived on revocation, filtered on read (NFR-6 beats FR-AC-3 for suggestions) |
| `stopped_by_user` closure | — | Treat as Not relevant for this pet until a material change |
| Accepted vs adjusted | — | Derived from the schedule-defining fields (§7.6) |
| Multi-pet acceptance | — | One pet per acceptance; offer "add for other pets" afterwards |
| Attachments on acceptance | — | Supported, as a post-commit step |
| Completeness dismissals | device-local | Server personal feedback, with a one-shot upload |
| New tables | not unless needed | `intelligence_feedback` (§7.5) and `intelligence_evaluations` (§7.3), with the reasons given |
| Confidence on the wire | — | Internal `priority`; never shown |
| AI or ML now | no | No (R-025) |

---

## 10. Acceptance matrix

| Scenario | Expected | Issue |
|----------|----------|-------|
| Pet passes away | No new intelligence; active rows and inbox items withdrawn; no safeguard | HF-2, 01I |
| Unsupported species | No rhythm, welfare (unless supported) or safeguard | HF-2 |
| Existing care satisfies a recommendation | Not actionable; accept returns 409 and resolves | 01E |
| Manual create while an accept is in flight | No duplicate from the accept (§7.2 table) | 01E |
| Two concurrent accepts | Exactly one care item | 01E |
| Accept persistence fails | Full rollback | 01E |
| Accept with reviewed fields | Supported fields kept; fixed and rejected fields enforced; status and provenance truthful | 01E |
| Accept with attachments; the upload fails | Acceptance kept; document error shown; retry works | 01E |
| Multi-pet selection in review mode | Locked to the recommendation's pet | 01E |
| Care paused, or closed `ended` / `stopped_by_user` | As decided in 01A | 01B |
| Closed or one-off vet instruction | Does not suppress forever | 01B |
| Old inbox card dismissed after accept | Accept intact | HF-1 |
| Co-parent hides in For you | Other carers unaffected; the profile hides only for that user | 01D |
| Sitter or can-log-care member | Can record care; cannot accept or decide | 01D |
| Access revoked | No listing, no feedback; rows archived | HF-1 |
| Legacy dismissals after migration | No same-day wave; never less suppression than before on migration day | 01D |
| Flag turned off after migration | Legacy behaviour intact | 01D, 01E, 01G |
| Data no longer supports a suggestion | Withdrawn within one cycle | 01H, 01I |
| Source temporarily fails | No withdrawal | 01C |
| Read during migration (before 01I) | Freshness as today; no caller-attributed writes | 01C |
| After read-path retirement | Data changes reflected via triggers; stale state refreshed by the fallback | 01I |
| Recent weights after an old gap | Evaluated on the current segment (once the decision is approved) | 01F |
| Only stale weights | No safeguard, no S2 | 01F |
| Same-day or future weights | Deduped or ignored | 01F |
| New decline episode after a dismissed one | Judged as a new episode | 01F |
| Reference vectors changed without sign-off | CI fails | 01F |
| Welfare fact added, then removed | Withdraw, then reopen | 01G |
| Daily job run twice | No duplicates; budgets hold | 01H, 01I |
| HEALTH_VIEW-only reader opens the profile | No caller-attributed writes | 01C |
| Same candidate on desktop, compact and profile | Same identity, state and freshness | 01J |

---

## 11. Out of scope

As in the spec, §8: new symptom, activity or multi-signal intelligence; Care Plans; Tips; Seasonal; Story; ML or
LLM; premium; a new tab; replacing the scheduler; a Pet Care redesign. Also out of scope: any change in the
§7.10 "needs decision" column without that decision.

---

## 12. Next steps

1. Final review of this revision (§5–§10).
2. On approval: create the umbrella, then HF-1 and HF-2 (start them straight away), then 01A–01J with dependency
   links. Each issue quotes its §8 section and finding IDs.
3. 01A records the §9 decisions; the detailed review of each issue then follows in order, using its §8 section as
   the agenda.

---

## 13. Final-review corrections (binding on issue specs)

The final review of revision 2 (commit `beea5a0`, 2026-12-14) approved the programme. It asked for localised
corrections, which go into each issue's detailed specification rather than another rewrite. These rows
**override** §5–§10 wherever they conflict. Each issue's formal review checks its rows before it becomes Ready.

### 13.1 Blocking corrections

| ID | Correction | Issues |
|----|-----------|--------|
| FR-01 | **One lock contract for every operation that can change whether a recommendation applies:** manual create; acceptance; `updateHealthEntry` changing `care_family` or turning `once` into a recurring frequency (verified: both are supported, `healthEntryWriteService.js` update path); pause or resume; reopen; delete or close; lifecycle changes (memorialisation, transfer); reconciliation. **Every one** takes the pet key `ci:<pet>` first, then the family keys it touches. When an edit moves care from family X to Y, it takes both family keys **in sorted order**. Rows are locked last. §7.2's claim that manual create takes "the family lock" alone is superseded. The race outcomes stay as in §7.2: if manual creation wins, accept returns 409 and the suggestion is resolved; if acceptance wins, manual creation is not refused (accepted asymmetry). The same 409 applies when an **edit** makes care of the family exist. | 01E (also 01B `careStateFor`, 01C) |
| FR-02 | **Bind actions to the episode and revision.** Accept, personal feedback and shared decisions carry `expected_episode_key` and `expected_revision`. The `revision` is an integer bumped whenever the actionable proposal changes: reopen, refreshed suggested values, a changed episode. A mismatch returns `409 stale_presentation` with the current state, and changes nothing. During its deprecation window the legacy `respond` endpoint and the inbox feedback path, neither of which carries these values, **only** act when the row's current episode began **before** the presentation was created: they use the notification's `created_at` (inbox) or the client's last-fetch `updated_at` (profile). Otherwise they return 409. | 01E, 01D, 01H |
| FR-03 | **Rollback has three classes.** (a) **Evaluator rollback:** restore an earlier evaluator behind its flag. (b) **Projection rollback:** restore earlier inbox delivery. (c) **Contract rollback** (authority and personal feedback semantics): **not supported once activated.** The new authority checks and personal suppression are **monotonic**. Legacy readers are served through compatibility adapters, and no flag bypasses corrected security or personal suppression. §7.9's "rollback = flag off, legacy behaviour intact" applies only to (a) and (b). The acceptance-matrix rows "Flag turned off after migration → legacy behaviour intact" become: "Evaluator or projection flag off → previous evaluation or delivery restored; authority and personal feedback unchanged." | 01C, 01D, 01E, 01F, 01G, 01H |
| FR-04 | **01I ships retirement with the flag off.** 01I's light-plan delivers triggers, catch-up and the retirement mechanism with the per-family retirement flag **disabled**. Turning a family's flag on is a **separately tracked operation** (a checklist item on the umbrella, one per family) after the observation gate (7 days in UAT, then production). The umbrella cannot close until every family is activated or explicitly deferred with a reason. **Freshness metric = coverage:** for every eligible (pet, family), including those **never evaluated** and those whose last attempt **failed**, the share whose last successful evaluation is within the TTL. The gate also reports counts of never-evaluated and failing pairs. A p95 over successful rows alone does not count. | 01I, umbrella |

### 13.2 Hotfix corrections

| ID | Correction |
|----|-----------|
| HF-1a | Shared recommendation changes from the inbox require **current recipient eligibility** (owner, co-parent, household full access, with prefs and mute not relevant for authority), **not** `HEALTH_EDIT`, which is too broad (NF-15). A user with current access who is not a recipient may only archive their own inbox row. |
| HF-1b | **Conditional, atomic** updates: `UPDATE … WHERE … AND status = 'pending' RETURNING`. They never overwrite `accepted` or `adjusted`. The **same guards apply to both** the `recommendation_id` path and the dedupe-key fallback path. |
| HF-1c | Inaccessible suggestions are excluded from the list **and** from unread and active counts (including `canCreateNewSuggestion`'s active cap). |
| HF-1d | Revocation cleanup archives a user's suggestion rows **only if no other valid grant remains** (co-parent, household, foster, ownership). It recomputes access after the revocation and does not infer loss from the grant that was removed. |
| HF-2a | Scope covers **every** evaluator: the three rhythm rules, S1, S2, microchip, neuter, vaccination and the safeguard. It also withdraws existing active recommendation, welfare and safeguard rows and their inbox projections for ineligible pets, and **refuses direct acceptance** of a recommendation for a memorialised pet (409). |
| HF-2b | Species support is **per rule**: rhythm, S1, S2 and safeguard are cat and dog (canonical scope); welfare keeps its existing helpers (`speciesSupportsNeutering`, `speciesSupportsVaccinationWelfare`; microchip has no species limit today). Do not apply one global cat/dog filter to welfare. |

### 13.3 Legacy migration (replaces §7.8 attribution rules)

- **Ambiguous historical shared suppression is kept as `legacy_shared_suppression`**, a pet-level state clearly
  separate from a newly expressed "Not relevant for this pet". It is **not** attributed to an audit actor, **not**
  copied to each current recipient, and **not** promoted to a pet-level decision on the basis of the actor's role.
- It applies to everyone who can see the candidate (profile viewers included, not only proactive recipients) until
  it is retired under the agreed rules: the expiry 01A sets for legacy state, or a registry material-change
  trigger, whichever comes first. It never ends in a single-day wave: retirement uses the §7.8 stagger, and budgets
  (01H) still apply.
- Exact per-user state migrates one-to-one: inbox rows with a future `suggestion_expires_at`.
- §7.8 rows that infer intent from `audit_events` or from roles are **withdrawn**. `responded_by` may still be
  back-filled from audit for **reporting only**.

### 13.4 Other corrections

| Priority | Correction | Issue |
|----------|-----------|-------|
| P2 | **Ownership of writes.** The reconciler owns **system-derived** state: candidates, evidence, withdrawal, reopening, projections. Transactional acceptance and authorised feedback or decision commands own **their** decisions and write them directly under the FR-01 locks. §7.1's "only the reconciler writes" and 01C's "every intelligence write goes through `reconcilePet`" are narrowed accordingly. | 01C |
| P2 | **Freshness guarantees replace "unchanged".** A TTL in `ensureFresh` changes timing from today's evaluation on every read. 01A sets a guarantee per family: maximum staleness at read is the TTL, and the evaluation after a relevant write is immediate once 01I triggers exist. The permanent synchronous fallback is documented as a **bounded exception** to read-only GETs: time budget, system actor, and no work for callers without current access. | 01A, 01C, 01I |
| P2 | **Episode gaps are not actionability.** When evidence stops supporting a finding, it is **withdrawn immediately** (not actionable). The episode gap only decides whether a reappearance **reuses the episode identity** (to stop flapping and repeated nudges) or starts a new one. `unavailable` evidence never counts as recovery and never advances an episode gap. | 01A, 01F |
| P2 | **The clinical gate checks evidence.** A `knowledge_version` bump is necessary but not sufficient. The vector and benchmark change must cite a decision-log row with a named reviewer, a date and a linked approval record (issue comment or PR review). CI checks that the cited row exists and that its linked approval resolves. | 01F |
| P2 | 01G method: **light-plan, 2 phases** (P1 schema + back-fill; P2 behaviour), not "PR then PR". | 01G |
| P2 | 01J depends on the **specific** #2973 compact cutover children that touch `care_compact_contextual_*` (or an agreed stable interface for those widgets), not on closure of the whole #2973 umbrella. | 01J |
| P3 | 01A context gathering: production counts (G1) are **optional** and need governance approval (R-019). Synthetic and UAT data are enough for the architecture work to proceed. | 01A |

### 13.5 Owner decisions: reviewer recommendations

These three items need explicit product-owner approval. They are recorded as `CARE-INTELLIGENCE-D-*` rows in
01A once approved.

| # | Decision | Reviewer recommendation |
|---|----------|-------------------------|
| OD-1 | Shared decision authority | **Approve:** record owner, co-parent, household full access (under the existing authority contract), and an active foster where foster-care authority explicitly permits that decision. Permission to log care does **not** grant shared intelligence decisions. Personal hiding is available to anyone who can legitimately see that intelligence. |
| OD-2 | Legacy feedback migration | **Approve with amended rules:** adopt the personal-feedback store and migration principle under §13.3 (keep ambiguous shared suppression conservatively). |
| OD-3 | HF-1 authorization correction | **Approve and fast-track:** NFR-6 already requires current-access checks for suggestion evidence and actions. |

### 13.6 Order of work

Create the umbrella and the 12 child issues in **Backlog**, with dependency links and each issue's §8 section plus
its §13 rows. HF-1, HF-2 and 01A start first. Every later issue gets its own formal review before it becomes
Ready.


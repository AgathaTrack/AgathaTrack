---
title: Care Detail editing — functional spec
owner: Product / Documentation
audience: both
status: archived
plan: "issue #3243 (light-plan)"
folds_into: docs/domains/pet_care/features/care-item-evolution.md
last_updated: 2026-12-27
---

# Care Detail editing · Functional specification

Requirement and decision IDs live in the canonical docs: [Care Item](../../features/care-item-evolution.md) (CARE-ITEM-R-032 to R-034), [Care Schedule Management](../../features/care-schedule-management.md) (CARE-SCHEDULE-MANAGEMENT-R-014 to R-016 and R-018) and [People & Care Team](../../../people/features/people-care-team.md) (PEOPLE-CARE-TEAM-R-053). Delivered and folded into those docs, which are the current spec. This file is kept for its slices and acceptance checklist.

**Status** · D3, D6, D7 and D8 approved on 2026-12-27. Delivered under [#3243](https://github.com/AgathaTrack/AgathaTrack/issues/3243); each requirement's status is in its canonical doc  
**Scope** · Existing Care Items in authenticated Pet Care, across compact and wide layouts  
**Design input** · AgathaTrack-Care-Detail-Editing-Spec.pdf, frames A–E and desktop dialog  
**Reading guide** · **Requirement** means an acceptance condition for this proposal. **Recommendation** means a product or delivery choice for review. **Preference** means a visual choice that can change within the design system. The review findings describe the current baseline. Target requirements depend on the release gates in §8. The server preview (D3), access and Delete policy (D6), immediate closure policy (D7) and versioned save cutover (D8) are approved.

## 1. Problem

**Requirement.** Give people a direct way to correct a Care Item, update its schedule, or move an individual date from Care Detail. Today, the top-bar pencil and overflow Edit open the shared Create/Edit form at `/pet/:petId/events/:entryId/edit`.

### Current behavior found in review

The reviewer exercised the API against a local database and inspected the Flutter code. The app behavior in this table is based on that inspection.

| Area | Finding |
| --- | --- |
| Access | A care-only share, which the People doc counts as Can log care, could read item Notes on the item, in the item list and in the export. Through the API it could also edit the item, move a series, pause care, undo the owner’s date move and permanently delete the item. It could create a Care Item, and move a series and change the item’s saved late-completion choice while marking a dose done. A request to change the completion date on the owner’s record passed the access check and failed only on date validation. Care Detail exposes Edit without the target capability check. The documented People permissions and observed behavior differ. |
| Save | The existing item PUT expects a full edit payload. A metadata-only save is unsupported. In testing, an incomplete edit could reset recurrence, and a stale rename overwrote a newer date move. The item’s `updated_at` also changes when care is recorded, so it is too broad to detect a conflicting text edit. |
| Existing form | The edit form sends the next due date as the start date. An unrelated edit can fail with `start_date_locked` after care has been recorded. |
| Date moves | The server supports both scopes and produced the weekly results in FR-05. Care Detail’s date shortcut is disabled. Care date has a plain **Reschedule** picker with no scope, preview, warnings or Undo. The older sheet’s preview is unscoped. The reviewer also found that undoing a series move after another date was generated could leave an extra date. |
| Schedule and lifecycle | Schedule’s current **Type** describes the care category. Saving an end date before the next date can close care permanently, including for someone without **Close care** permission. Moving a series, or changing the next date in the current form, past an existing end date also closed care permanently without warning. Undo was then refused. Resuming paused care on a date past its end date closed it the same way. For a Fixed schedule item, postponing past the end date paused the care. The automatic resume on that date then closed it permanently, with no prompt, on the first background check. An After it’s done item is not paused when postponed: its open date moves past the end date and the care stays active. General schedule edits have no operation-specific Undo. The form holds the only Delete action, and closed items have no route to it. |
| Optional fields | The current form omits empty provider and time values, so the existing values survive. Booster entry is available at creation. Use **Plan another date** after creation where supported. |

## 2. Why it matters

**Requirement.** Before committing a change, people must be able to tell whether it updates the **Care Item**, changes its **schedule**, or moves **a particular date**. A quick text correction should leave the user on the same item. A schedule change should make its effect on future care visible before Save. The design supports careful choices with plain language and predictable feedback.

## 3. UX impact and scope

| Goal | Target entry point | Result |
| --- | --- | --- |
| Correct the name or notes | **Edit details** in Details | Inline draft. **Save** or **Cancel** returns the card to reading mode. |
| Update defaults or category-specific information | **More details** in Details, when fields apply | Focused item-details editor. |
| Change reminders or the schedule pattern | **Edit schedule** in Schedule | Focused editor with preview and confirmation when applicable. |
| Move a scheduled date | **Change date** beside an eligible date or on Care date | New shared date editor backed by the existing scope commands. |
| Manage attachments | **Manage documents** in Documents when supported | Existing attachment rules, surfaced from their own module. |
| Delete a Care Item | **Delete care** in the Care Detail overflow | Confirm through the existing delete workflow, with the access approved in D6. |
| Create care, add a planned date, record care or manage its lifecycle | Existing Create, **Plan another date**, Care date and lifecycle actions | Each remains available through its current workflow. |

**Requirement.** The Care Detail route (`/pet/:petId/events/:entryId`) remains the editing context. Care date remains the leaf for one scheduled or recorded date (`…/occurrences/:occurrenceId`). Preserve entry and return behavior from active Pet Care surfaces that already link to either screen. Scope excludes an overhaul of Create, the Care agenda/calendar, and global navigation. The access correction, versioned saves, server preview, immediate closure policy and series Undo fix are explicit delivery dependencies.

## 4. Accessibility impact

**Requirements**

- Use persistent programmatic field labels and section headings, visible keyboard focus, descriptive control names and localized tooltips for icon-only actions. Support keyboard and screen-reader access to all controls.
- Give all interactive targets at least 48 × 48 logical px. Normal text must meet 4.5:1 contrast, large text and relevant control boundaries 3:1, and focus indicators 3:1 against adjacent colors. Use the shared focus border and halo. Convey selection, validation and status with text, icon or shape as well as color.
- Keep visual and focus order aligned, including across responsive layouts. Move focus into the editor on open. In a sheet or dialog, contain focus and keep the underlying screen inert. Restore focus to the initiating control on close, or to the section heading if that control is gone. Keep focus stable when previews refresh. Announce loading, save outcomes and meaningful preview updates. Associate errors with their fields and focus the first invalid field when indicated.
- Reflow at large text sizes, including the existing stacked pet context behavior. Inline editors, sheets and dialogs must keep fields and actions reachable with the mobile keyboard, safe areas and web zoom. Respect reduced motion. Provide alternatives to hover and gesture dismissal.

## 5. System impact and business boundaries

| Area | Requirement |
| --- | --- |
| Access | Implement the policy approved in D6 on the server first, using the access matrix below. Introduce a separate item-management permission: the current edit permission also covers logging care, vet visits and health issues, so tightening it everywhere would break logging. Apply the policy to legacy and new paths, including item creation, completion requests and previews. Drive client action visibility from the approved capability. |
| Lifecycle | Match current eligibility for edits on active, paused and finished/closed items. A paused item may expose permitted item edits. Its date actions stay hidden until Resume. Keep finished/closed items read-only for general edits, with any existing state-specific actions in their existing locations. |
| Historical data | Item defaults apply prospectively according to existing rules. Preserve recorded dates, outcomes, provider, dosage and people as recorded. Use existing Care date actions for supported historical corrections. |
| Date and time | Use the pet’s home timezone and authoritative schedule state, including `as_of`, for date eligibility and previews. Treat the derived next due date as read data. Use existing schedule and date commands for changes. Use their existing validation and warning rules. For the editors in this spec, Undo is offered only for the date move in FR-05 once verified. Eligible logging Undo stays available under the actor and action rules below. |
| Compatibility | Keep existing clients and callers working, except where D6, D7 or D8 deliberately refuses a request. A refused request changes nothing and explains why. Update affected Care Detail, date, agenda, calendar and other existing consumers only after a confirmed write. Keep scope tied to the selected item or date and leave unrelated care untouched. |

### Access matrix (D6)

| Action | Owner | Co-parent and Full access | Can log care |
| --- | --- | --- | --- |
| Record care, skip a date and log weight within the applicable care scope | Yes | Yes | Yes |
| Choose what happens to the next date when recording late care, or save that choice as the item’s default | Yes | Yes | No |
| Change the completion date on a record they logged | Yes | Yes | Yes |
| Change the completion date on someone else’s record | Yes | Yes | No |
| Undo their own eligible logging action | Yes | Yes | Yes |
| Undo someone else’s eligible logging action | Yes | Yes | No |
| Create a Care Item | Yes | Yes | No |
| See item Notes, including in the item list and export | Yes | Yes | No |
| Edit details, reminders, schedule and category fields | Yes | Yes | No |
| **Change date**, **Plan another date**, pause and resume | Yes | Yes | No |
| Undo an eligible date move or other reversible schedule command | Yes | Yes | No |
| Confirm an edit, date move, postpone or resume that closes care immediately (D7) | Yes | No | No |
| **Close care** | Yes | No | No |
| **Delete care** on an item eligible for deletion under its lifecycle rules (D6) | Yes | No | No |

- **Household Can log care, a direct care-only share and an absence guest** use the Can log care column within the scope of their effective grant. An absence-only grant is limited to the applicable pets, care and access window. Resolve overlapping grants through the existing People policy at request time. If a grant ends or is revoked, reevaluate any remaining grant. A person with no effective access gets no item data or actions.
- **Frozen foster access** is outside the active Pet Care matrix. Preserve its existing contract and verify shared routes do not change it inadvertently. If a foster-only grant reaches an active Pet Care path governed by this proposal, flag that overlap for D6 before rollout.
- **Item Notes** are private on the item, in all item lists and in exports for Can log care, including server-generated export content. Preserve separately authorized logging notes and absence handover notes. Document access still follows the People care handover scope.
- **Logging by Can log care** never changes the schedule rule. The server applies the item’s saved late-completion rule, or keeps the waiting date when none fits. That may legitimately change the next date. The person logging cannot choose a different rule or save a new default: such a request is refused and records nothing. The same distinction applies when they correct the completion date on their own record.
- **Undo** authorizes the command actually being reversed. A logger can undo their own eligible logging action within their current care scope. They cannot undo another person’s logging or a management command. Owner, co-parent and Full access can undo anyone’s eligible logging, as they can today. Apply the same rule to the legacy latest-command path and token-based requests. A missing, stale or ineligible target leaves care unchanged. The server checks actor, current access, command type and reversibility for the resolved target when committing Undo.

## 6. Proposed target behavior

### FR-01 · Read layout and edit entry points

**Requirement.** On load, show the normal Pet Care read view. Use **Care details** in the shell and the care name and pet in the context strip. Place screen-level Back only in top navigation. Contextual actions sit in their own section headers or beside the applicable date. Preserve the existing detail layout as implemented: Details directly below the context strip on compact screens and full-width above the two columns on wide screens. Keep Needs attention easy to reach and preserve the care-date stack behavior. In Schedule, use **Schedule type** for **Fixed schedule** or **After it’s done** when applicable. Keep the care category in item context or Details. Omit the schedule-type label when the schedule has no applicable type. One editor or draft can be open at a time.

### FR-02 · Edit Details

**Requirement.** **Edit details** opens Name and permitted Notes inside the Details card, prefilled from saved values. Retain the current name in the context strip and keep other Detail fields readable while editing. Use the current required-field, length, formatting and role rules. Optional empty Notes are editable and are omitted from the read view when empty. Saving a valid empty Notes field clears existing notes. Use a partial save that updates only the fields the user changed. Commit both fields atomically when both change. Do not send dates, recurrence, or untouched fields with this save. At commit, the server must check whether a field being saved has changed since the editor opened. If it has, reject the save without mutation. Changes elsewhere on the item, such as a completed dose or a moved date, must not block the save and must survive it. Use a server-issued precondition scoped to these fields. Schedule edits, date moves and the retained full form use the stricter checks in FR-04 and FR-06. After confirmation, display the saved values and announce **Details saved**.

### FR-03 · More details and attachments

**Recommendation.** Keep Name and Notes inline. Place **More details** in the Details card, with lower emphasis than **Edit details**, where additional permitted fields apply. At target, it opens a focused editor for the existing applicable fields, including category, medication dosage and category-dependent inputs, provider, where, priority and related health issue. Preserve the existing category-default behavior. Support explicit clearing of the provider where allowed, while an untouched field retains its saved value. Use the same rule for optional fields in supported editors, including times of day in Schedule.

**Requirement.** Provide **Manage documents** in Documents. For an eligible user with no files, show a compact Documents section with **Add document**. For a reader with no visible files, omit the section. Apply existing file access and lifecycle rules. During rollout, **More details** may link to the current editor only after the start-date fix, access enforcement, closure guard and guarded writes are verified. Until the form can ask for the closure confirmation in D7, a save that would close care must return an error, change nothing and keep the draft. The form explains why. The same applies to any older client.

**Requirement.** Before retiring the form, move **Delete care** to the Care Detail overflow. Keep the existing confirmation and data effects. Under the D6 policy, offer Delete to the record Owner for eligible non-closed items. Hide it on closed items for all roles and reject direct deletion of a closed item. Apply the same server rule in Slice 0b-1 to the current form, any legacy route and the eventual overflow action. On success, return to the originating Care surface and refresh it. On failure, stay on the item and show actionable feedback.

### FR-04 · Edit Schedule

**Requirement.** **Edit schedule** opens a titled mobile sheet or wide dialog with the item and pet in context. Show **Repeat**, **Schedule type** and **Reminder** where applicable. Use progressive disclosure for supported times of day, end date and **If done after the due date**. Keep persistent labels and a specific reason for any unavailable option that needs explanation. Several times of day require **Fixed schedule**. Preserve the rules for one-time care, booked dates, schedule-type switches and locked dates. Use **Change date** to move a scheduled date. Entry of booster dates in Create stays in Create. After creation, use **Plan another date** to add a supported extra or booster date. A reminder-only partial save leaves care dates and status as they were and needs no date preview. Where multiple or single explicit times can be cleared, persist the cleared state using the existing rules for care without an explicit time.

**Requirement.** For a date-changing adjustment, show the resulting next two relevant dates, or the actual count when fewer are available. Show the prior dates if they differ. Make an empty result explicit when the authoritative result contains no future dates. Show times where they distinguish dates. Use a read-only server preview that shares the write’s scheduling rules. Calculate the second date when only one future date has been stored. Evaluate against the same pet timezone, schedule state and draft. The preview returns the dates, any warnings and whether the change would close the care immediately. For immediate closure, foreground the consequence and explain that there will be no upcoming care dates. Bind the preview to the item or selected date, proposed fields or date scope, and authoritative baseline. Commit against that same change and recheck permission, state, warnings and closure impact. A change to the previewed impact requires a fresh preview and confirmation. Label a conditional projection **Estimated** and state what determines it. An estimated date remains display-only. Refresh the preview when schedule inputs change and ignore stale results. A failed required preview gives the user a retry and keeps Save disabled. Explain when the available facts cannot support any projection and retain the established edit path until that case has a reviewed treatment. During rollout, keep a field on the existing editor only while that path satisfies the approved access and closure policies. Gate each replacement field on preview and save verification. Preserve existing warnings and require an explicit confirmation for schedule-type changes when the current rules require it. Use a step within the editor so the user can go back to the draft.

**Requirement.** One visible Save commits one coherent operation. If the supported contract cannot commit a set of changes together, expose separately labelled actions with separate Save boundaries. After a confirmed save, refresh the item and announce **Schedule updated** without Undo. If the confirmed change closed the item, show its closed state and announce **Care closed** instead. Never invoke general Undo from this save.

**Requirement (D7).** This rule covers any item edit, date move, postpone or resume that would close the care immediately, including requests through the old form and both move scopes. Examples are an end date before the next date, a next date moved past the end date, **This and following** past the end date, and resuming paused care on a date past the end date. The server must determine the closure from the proposed change against current state within the same write boundary, before any mutation can persist, on new and legacy routes.

- Limit such a save to the record Owner with **Close care** permission. Require explicit confirmation tied to that impact and that proposed edit. If a type switch also needs confirmation, the final confirmation must disclose both effects.
- State plainly that the care will close now and cannot be reopened. Offer no Undo.
- A user without that permission sees the reason and can choose another date.
- If the impact changes before commit, return to review without saving.
- Postponing past the end date does not close the care at once, so it does not need the closure confirmation. Warn before saving that the new date is after the end date. For a Fixed schedule item, also say that the care stays paused until the Owner decides.
- Someone without permission can still resume on an earlier date that keeps the care open. If no such date is available, explain that the Owner needs to act.
- An automatic resume must never close care. If it falls due after the end date, keep the care paused and show the Owner one actionable prompt, which lets them change the end date or close the care. Other people with access see that the care is paused.
- Apply that rule wherever an automatic resume runs: the background check and the catch-up before any care command. Repeated checks leave the item paused and never create a second prompt. The prompt clears when the Owner resolves it or the condition no longer applies.

Changes that do not close care immediately follow the normal edit policy. Completing or skipping the last date still finishes the care as it does today.

### FR-05 · Change one date or shift a series

**Requirement.** Replace the existing Care date **Reschedule** picker with the shared **Change date** editor. Enable the Care Detail shortcut for an eligible leading date under the existing eligibility rules. Open against the selected open date. For a fixed schedule, default to **This date only** and offer **This and following** where eligible. Show the next dates and applicable warnings for the selected scope before commit. The server currently returns warnings only after a move, and returned none for **This and following** in testing, so the preview must calculate them for both scopes. A move that would close the care follows the closure rule in FR-04. Preserve server date limits and validation. For **After it’s done**, offer a single date move without a series choice and explain that later dates depend on when care is done. Care date remains the leaf when the shortcut is unavailable.

**Requirement.** For a successful move that leaves care open, offer Undo tied to that specific command, using an undo token or equivalent server check. A move that closes care offers no Undo. If another operation makes Undo unavailable, explain this and refresh the view. After a confirmed move that closes care, show the closed state and announce **Care closed**. Ship **This and following** only after Undo restores the original series and removes the dates introduced by the move, including a date generated later under the shifted series. If later care activity makes restoration unsafe, the server must reject Undo without modifying either series or recorded care.

| Weekly fixed example | Preview after the change |
| --- | --- |
| Before the change | 6 Jan 2027, 13 Jan 2027 |
| Move 6 Jan to 8 Jan · **This date only** | 8 Jan 2027, 13 Jan 2027 |
| Move 6 Jan to 8 Jan · **This and following** | 8 Jan 2027, 15 Jan 2027 |

### FR-06 · Draft, save and recovery

**Requirements**

| State or action | Behavior |
| --- | --- |
| Initial load, empty or unavailable | Reuse the screen’s loading, empty and error patterns. Show actionable retry on recoverable load errors. Omit inapplicable actions. Optional empty fields are editable only when the user and item are eligible. |
| Open and edit | Initialize from the latest available saved values. Keep changes local. Disable Save while pristine, invalid, waiting on a required preview or already saving. Visible validation tells the user what to fix. |
| Cancel or leave | Clean drafts close immediately. Dirty drafts ask **Keep editing** or **Discard changes**, using the existing confirmation dialog with these labels, on Cancel, Escape, sheet swipe, outside dismissal and supported navigation away. Back dismisses editing first. Warn on leaving or reloading the browser where supported. Restore focus and the previous scroll position as the layout allows. |
| Save in progress | Keep the editor visible, give accessible progress feedback and prevent duplicate submissions or accidental dismissal. Keep the read view on confirmed values. |
| Save succeeds | Close the editor, announce the outcome, restore focus and refresh affected surfaces. A retry or late response must never produce a second change. |
| Validation or network failure | Keep the draft and provide field-level errors or an actionable retry. If the write outcome is uncertain, refresh authoritative state before retrying. Surface session or offline states through the app’s established recovery behavior. |
| Stale item or date, access changed | For Name, Notes and reminders, treat only a change to the fields being saved as stale. For schedule edits, date moves and the retained form, treat any newer item or schedule change as stale. Refresh the baseline and preview. Preserve draft inputs only where the current permissions allow. Explain what changed. Require a fresh review against the new version and, where required, a fresh preview before retrying. If a date was completed elsewhere, remove the write action and show the refreshed state. Clear restricted data on confirmed access loss. |

## 7. Reusable UI rules and mock decisions

| Classification | Rule → Component → screen |
| --- | --- |
| **Requirement** | Reuse Pet Care `AppTheme`, `ColorScheme`, typography, spacing and Care surface tokens. Use the warm canvas and border-led modules, current Pet Care plum for primary actions, and shared semantic status colors. The PDF’s green accents and sample dimensions are illustrative. No new palette or local token variants. |
| **Requirement** | Use hierarchy and proximity. Keep read content left-aligned and editing actions visible, with labelled text actions and a clear primary Save inside the editor. Keep the existing identity strip, layout and order. The live layout and functional spec agree on Details immediately after context. Update the stale visual module list. The PDF position is illustrative. |
| **Recommendation** | Start with the existing compact breakpoint of 600 logical px for sheet versus dialog. Keep it independent of the Care Detail two-column layout threshold (900). Use shared inputs and editor content across both presentations. |
| **Preference** | Use the existing comfortable-width dialog pattern, approximately 480–560 logical px if it fits. Let the sheet expand for the keyboard and larger text. Keep its action row reachable. |
| **Requirement** | Use ARB strings and existing localized enum labels. Use **Care date**, **Fixed schedule** and **After it’s done** in UI. Reserve “occurrence” for technical material. Review English and French, locale-formatted dates, plural counts and wrapping. Keep copy direct, calm and specific about consequences and recovery. |

## 8. Delivery plan and decisions for review

**Recommendation.** Deliver the prerequisite fixes before contextual saves. Each slice has an independent exit check. Ship Slice 0b-1 first. Then run 0a and 0b-2 independently of each other. The detailed API shapes for the preview, the versioned save and the closure confirmation are settled in their slices. 

| Slice | Deliverable | Exit condition |
| --- | --- | --- |
| 0a · Repair the existing editor | Always keep the stored start date when saving an edit. The form has no start date field. | Rename ongoing care after a date was recorded. Start, next date, recurrence and history stay intact. Verify the form can serve as a fallback. |
| 0b-1 · Access enforcement | Add the item-management permission, enforce the matrix on server reads and writes, and align the current UI. Include Create, Delete, late-completion choices, completion date changes and both ways of requesting Undo. | Direct API coverage for all grant types and access revocation. Verify private item Notes in item, list and export responses. Verify eligible logging, own logging Undo, vet visits and health issues still work. |
| 0b-2 · Closure protection | Add the closure guard to all item-edit, date-move, postpone and resume paths before enabling the Slice 1 fallback. Deliver separately from access enforcement. Hold an automatic resume that would close care, with one Owner prompt. | No edit, date move, postpone or resume closes care without current permission and explicit confirmation. An automatic resume past the end date stays paused after repeated checks, with a single prompt. Legacy forms receive a safe error and keep the draft. Normal completion and skip still follow current behavior. |
| 0c · Versioned partial save | Add the partial save and conflict contract for Name, Notes and reminders. Establish explicit set, leave-as-is and clear semantics. Deploy support for versioned reads and saves, switch supported callers, and enforce the approved cutover before using the retained form as a new entry point. | Name and Notes persist atomically. A conflicting field is rejected, while an unrelated completion or date move does not block the save. Stale full-form saves fail without replacing newer state. Callers follow D8. |
| 1 · Inline Details | Add Name and Notes inline, with **More details** linking to the repaired and access-controlled fallback. | Role, state, validation and refresh parity. Remove the duplicate pencil for migrated items once fallback access is verified. |
| 2a · Reminder-only edits | Add **Edit schedule** for reminder-only writes, using the partial save from 0c, and distinguish schedule type in the read view. | A supported partial save leaves schedules, dates, status and history intact. |
| 2b · Shared Change date | Enable the eligible shortcut and replace the Care date picker. Add scope, scope-aware preview, warnings and operation-specific Undo. Deliver the date-move preview with this slice, ahead of the broader schedule-settings preview. | Fixed and After it’s done flows pass. The series scope is gated on the later-generated-date Undo regression and race coverage. |
| 2c · Advanced Schedule | Extend server-backed previews and guarded commits to schedule settings. Then migrate supported repeat, type, times and end-date edits. | Preview/write parity, explicit clearing, type confirmation, and the closure confirmation step on top of the server guard from 0b-2. |
| 3 · Complete parity and retire generic Edit | Add focused **More details**, document management and **Delete care**. Retire the generic form when parity and routing are verified. | Every eligible existing field and action has a replacement. Link and caller checks pass. Update canonical docs and keep a compatible destination for remaining deep links. |

| Review decision | Disposition |
| --- | --- |
| D1 · How much to edit inline | Recommend Name and Notes. Use More details for other item fields. |
| D2 · Details placement | Resolved in the target. Follow the live app and functional spec. Correct the stale visual module order. |
| D3 · Schedule preview | **Approved.** Use a read-only server preview using the schedule rules used at commit. It returns dates, warnings and whether the change would close care. The date-move part ships in 2b and the rest in 2c. Confirm API shape, access and precondition before implementation. |
| D4 · Existing form and deeper entry points | Use the repaired, access-controlled fallback during rollout. Move attachment management and Delete before removing it. |
| D5 · Canonical changes on approval | Amend the Care Item decisions for Edit, Documents and date actions, including D-CIE-017, D-CIE-027, D-CIE-029 (**Reschedule** as this date only), D-CIE-037 and D-CIE-041, and update the Schedule and Details visual spec. Align the People and schedule documents with approved access, closure and Undo behavior, including D-CSM-029 and D-CSM-032. |
| D6 · Access and Delete | **Approved.** Apply the access matrix in §5, which follows the documented People roles. It removes Create and late-completion choices from Can log care, and keeps the ability of Owner, co-parent and Full access to undo anyone’s eligible logging. **Delete care** is for the record Owner on eligible non-closed items only. In 0b-1, confirm how any frozen foster grant that overlaps active Care is treated. Preserve frozen behavior outside this scope. |
| D7 · Changes that close care immediately | **Approved.** Require **Close care** permission and explicit confirmation for every edit, date move, postpone or resume covered by FR-04. If an automatic resume is due after the end date, keep the care paused and show the Owner one actionable prompt. Only the Owner has that permission today, so co-parents and Full access are blocked from these changes. |
| D8 · Saves without a version | **Approved.** Require a version at the Slice 0c cutover. First deploy server support and switch supported full-form callers to versioned saves. Enforcement waits until supported clients send versions. At enforcement, legacy clients without a version can still read and use otherwise permitted actions. Their full-form save fails without mutation and asks them to reload or update. If an explicit transition is approved, record which clients and routes it covers, its end date and its stale-write risk. D6 and D7 apply throughout. |

## 9. Acceptance checklist

- [ ] **AC-01 · FR-01/02** · An eligible user can edit Name and Notes and save without navigating away. Header, Details and affected lists show the saved data. Cancel leaves saved values intact. Clearing Notes removes the read row.
- [ ] **AC-02 · FR-03/04** · Each eligible field is reachable for common, category-specific, one-time, record-only and multi-time care. Check attachments including the first file, use Plan another date for post-creation boosters, and verify finished/closed and paused items. Verify explicit provider and times clearing and unchanged values when untouched. Unsupported surfaces retain the fallback through rollout.
- [ ] **AC-03 · FR-04** · Reminder-only edits leave dates intact. Test changed cadence and type with server-matching dates, estimated projections, warnings, an empty result and a failed preview. Cover pet timezone boundaries, month end and multiple times of day where applicable.
- [ ] **AC-04 · FR-05** · The fixed weekly example produces the exact two outcomes above. Check After it’s done, invalid moves, warnings, multi-date stacks and dates changed elsewhere during editing. Undo a series move after another shifted date has been generated. Verify the original series returns with no extra 15 Jan date and that an intervening operation cannot be undone by this control. Verify warnings appear before commit for both scopes.
- [ ] **AC-05 · FR-06** · Verify dirty and clean dismissals, invalid fields, slow save, double submission, a lost response, retry, stale changes, offline and expired session. Confirm authoritative state and that historical facts remain intact after item edits.
- [ ] **AC-06 · Access** · Cover every row of the §5 matrix for Owner, co-parent, Full access, a household Can log care member, a direct care-only share, an absence guest and revoked access. Confirm the foster role matches the D6 decision. Direct API tests verify that restricted and revoked roles cannot create, edit, move, plan, pause, resume or delete, cannot send or save a late-completion choice, cannot change the completion date on someone else’s record, cannot undo a date move or someone else’s logging, and cannot read item Notes on the item, list or export. Legacy and new endpoints follow the approved policy. Verify that in-scope logging, eligible own logging Undo with and without a token, vet visits and health issues still work. Verify that a refused late-completion choice records nothing, and that the same dose can then be recorded normally. Verify that marking a dose done and correcting its completion date both apply the item’s saved late-completion rule, including when that changes the next date. For both actions, verify that Can log care cannot choose a different rule or save a new default. Verify that Can log care can correct the completion date on their own record, and that Owner, co-parent and Full access can undo a logger’s eligible record. Verify overlapping, expired and revoked grants on each path.
- [ ] **AC-07 · UI** · Check the active Pet Care shell and theme tokens, 48 logical px targets, focus, contrast and semantics. Walk through on compact mobile, wide web, large text, keyboard and English/French. Verify loading, empty and error states and use the established accessibility test tier.
- [ ] **AC-08 · Release evidence** · Update affected widget tests and the existing BDD/Playwright journey coverage where behavior changes. Verify Detail → edit → confirm → refreshed Care and Care date through the normal entry points. Run the repo’s changed-files pre-push check and applicable Flutter analysis and CI on implementation. Record preview/save parity and caller coverage before route retirement.
- [ ] **AC-09 · Existing form and stale metadata** · Rename an item after recording care with the repaired form. Verify it does not raise `start_date_locked` or change the start date. From a stale screen, rename with the inline editor after another user moves the date or records a dose. Verify the rename succeeds and the newer date and record survive. Repeat with a conflicting Name, Notes or Reminder edit and verify rejection with the draft kept. Verify an unrelated change does not block a field-only save, and a conflict in either of two submitted fields prevents both writes. Repeat the date move with the retained full form, and verify the save is rejected and the newer date survives. Verify supported clients supply the version before enforcement, and unversioned saves after enforcement fail without mutation and return reload or update guidance.
- [ ] **AC-10 · Irreversible closure** · Cover an end date before the next date, a next date moved past the end date through the existing form, and each eligible move scope that can trigger the same outcome. For example, a weekly item ends 10 Jan 2027 and its 6 Jan date moves to 12 Jan with **This and following**. Also resume paused care that ends 10 Jan on 12 Jan. Verify the review step reports immediate closure in each case, an authorized user confirms explicitly, and Cancel has no effect. Confirmed closure shows the closed state without Undo. Verify postponing past the end date shows the warning. For a Fixed schedule item, run the background check repeatedly after the resume date, and run a care command: the item stays paused with exactly one Owner prompt. Verify the prompt clears once resolved. Verify an After it’s done item stays active with its date moved. Direct and legacy saves without permission or confirmation fail without closing the item. Recheck when the impact changes between preview and save. Verify that completing or skipping the last date still finishes care normally according to current rules.
- [ ] **AC-11 · Delete and Undo** · Verify Delete is reachable for the roles approved in D6, refused by the server for everyone else, and keeps its existing effect. Under the D6 policy, verify **Delete care** is absent on closed items and the server rejects deletion for all roles in that state. A schedule edit exposes no Undo, and unrelated prior completion stays recorded. Verify Delete placement and deep-link compatibility before form retirement.

### References

- [People roles, effective grants and care handover scope](/docs/domains/people/features/people-care-team.md)

- [Live Care Detail body and layout](/flutter_app/lib/features/experience/presentation/care_item/detail/care_item_detail_body.dart) · [Current edit entry points](/flutter_app/lib/features/experience/presentation/care_item/detail/care_item_detail_screen.dart)
- [Care Item functional rules](/docs/domains/pet_care/features/care-item-evolution.md) · [Care Detail visual spec](/docs/design/care-item-view-ui.md) · [Care Schedule Management](/docs/domains/pet_care/features/care-schedule-management.md)
- [Design principles](/docs/design/principles.md) · [Design system](/docs/design/system.md) · [Tokens](/docs/design/tokens.md) · [Copy and tone](/docs/design/copy-tone.md) · [Terminology](/docs/design/terminology.md)

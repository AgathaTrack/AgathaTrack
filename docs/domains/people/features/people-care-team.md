---
title: People & Care Team — functional spec
owner: Product / Documentation
audience: both
domain: people
feature_id: people_care_team
status: implemented
last_updated: 2026-12-29
related_bdd: [away_planning.feature, away_plan_detail_v2.feature, sharing.feature, veterinarian_management.feature, notifications.feature]
---

# People & Care Team — functional spec

**Status:** implemented on `main` (2026-10-05). Backend (`people-server-7f3b`), client hub (`people-client-core-7f3b`), and cross-feature integration (`people-client-integration-7f3b`) — including People around {pet}, legacy vet client removal, and integration E2E. Wording: [terminology.md](/docs/design/terminology.md) § People directory; extended rows in [vocabulary.md](/docs/domains/people/features/vocabulary.md).

## Verdict

AgathaTrack gets one People directory. Each person or organisation is stored once and described in separate layers:

- who they are
- how each household and pet relates to them
- whether they have an account
- what each user privately notes about them

Three principles shape the spec:

1. **Every pet has one record owner. A household is a shared space that never controls a pet.** When a household changes, nobody has to decide whose pet it is. This works like Apple Family Sharing, not Google Home.
2. **People data is layered, not owned by whoever typed it in.** "Greenhill is Buddy's primary vet" is part of Buddy's care setup and goes wherever Buddy goes. It never depends on which partner happened to add Greenhill first.
3. **The UI shows at most two dimensions, and access never widens silently.** The group is worked out automatically. Access is shown only when it isn't the default. Anything that would widen access asks for confirmation.

The payoff is in Away Planning. You're not sharing an account with a sitter. You're giving a trusted person the access they need, for one trip.

**Legacy veterinarians (`vets` table):** Pet `vet_id` remains the compatibility FK for older clients. Server writes call `upsertContactFromVet` and `syncPetPrimaryVetFromLegacyVetId` so each vet row has a `people_contacts.legacy_vet_id` and an active `pet_contact_relationships` row with `primary_vet`. UAT seeds and `server/scripts/reconcilePeopleVets.js` repair drift. Pet UI reads vet pickers from People contacts; `/pc/vets/add` redirects to **Add person**.

**Settled foundations:**

- one pet record owner
- household membership separate from pet ownership
- relationship separate from permission
- persistent members separate from temporary carers
- contacts without accounts
- linked accounts never replace local notes or relationships
- time-bound absence access
- no activity feed of what a partner did

## Decisions

There are 30 decisions. D1, D4, D7 and D10 were revised after an external review. D11–D18 came from that review, D19–D23 from the detailed-design questions, and D24–D28 from the implementation review. D12 was revised in that same round.

| # | Decision | Consequence |
| --- | --- | --- |
| D1 | Every pet has exactly one **record owner**: the user with final control of its AgathaTrack record. A household never controls a pet | Only the record owner can transfer the pet, delete it, or move it into or out of a household. Long-term sharing with someone new is for the record owner and direct co-parents (D26). The UI says "Owner" or "Pet parent". This is about the record, not legal ownership |
| D2 | A person can be in several households | Pets and People are grouped by household. There's no switcher |
| D3 | Only organisers invite or remove members | Organisers still can't touch pets they don't own |
| D4 | Households have two tiers: Full access and Can log care. Membership means a lasting relationship with the household | Can log care suits flatmates or other adults in the home. Children will use future child profiles (D14). Occasional helpers are carers with access for an absence |
| D5 | A pet is shared with the whole household, or kept out of it | To exclude one person, take the pet out of the household and share it pet by pet. This is deliberate: it keeps "household" meaning one thing |
| D6 | A pet is in at most one household | Sharing beyond that household is pet by pet |
| D7 | Can log care sees a **care handover scope**, not a set of content types | They see what the care needs, plus documents attached to the absence. Other documents stay private |
| D8 | Sitters sign up to get app access | There's no link that works without an account. The PDF handover is the fallback |
| D9 | Professionals may become AgathaTrack users later | Contacts can be linked to an account from day one |
| D10 | A care item has no permanent responsible person. An occurrence or absence plan can optionally say who is **looking after** it | The default is "Anyone in the household", or "You" when the pet isn't in a household. There's no dashboard of what each person is doing |
| D11 | People data has five layers: identity, relationship, account link, private note, historical snapshot | Nothing is lost when the person who added a contact leaves |
| D12 | Household Full access manages care but can't give anyone new long-term access | The record owner can share long-term, and so can direct co-parents, as today (D26). Absence access follows D19 |
| D13 | Being an organiser implies Full access | An organiser can never be on the Can log care tier |
| D14 | Account holders are 18 or over in v1 | Sign-up asks people to confirm they're 18 or over. No date of birth is collected. Child profiles managed by a parent are a separate, future design |
| D15 | "Logged by" and "Performed by" are separate facts | Performed by defaults to whoever is logging. It's never pre-filled with the person named in "Looked after by" |
| D16 | Access never widens without the person granting it seeing | Extending an absence or adding pets to it needs confirmation. Removal flows list the access the person still has |
| D17 | Care items, schedules and absence plans belong to the pet or plan, not to whoever wrote them | "Created by" stays in the audit trail |
| D18 | A plan that relies on a person who is no longer available is flagged as **needing review** | This is worked out from current facts, never stored as a status and never resolved silently (D-AWAY-002). The wire shape is under Needs review |
| D19 | Anyone with Full access to a pet can grant access to it for one absence | The record owner is notified and can revoke it |
| D20 | No buffer day by default | One can be added per absence |
| D21 | When someone is named on an occurrence, only they get its reminder | Occurrences with nobody named remind the owner and Full access members (D25). Pet parents can turn on notifications for all events on their pets in Settings |
| D22 | Removing a pet from a household sends the other members a neutral notice, with no reason given | This protects the safety case |
| D23 | When a pet leaves, the household keeps its own copy of any contact that other relationships still use | The leaving pet's relationships point to the record owner's copies. Merging duplicate contacts is out of scope for v1 |
| D24 | Each account has a timezone. It's captured from the device at sign-in, can be changed in Settings, and is copied onto each absence when the absence is created | Changing the account timezone later doesn't shift an existing absence's access window. This unblocks phase 4 |
| D25 | Occurrences with nobody named remind the record owner and Full access members only | Can log care members get reminders only for occurrences they're named on, unless they opt in |
| D26 | Direct co-parent shares keep onward sharing, as today (`userCanSharePet`) | There are four access levels: Owner, Co-parent, Full access and Can log care. Shares a co-parent makes appear in the owner's Who has access view, and the owner can revoke them |
| D27 | "Stop following" applies to direct shares only | A household member can't stop following one household pet. They can mute its notifications or leave the household |
| D28 | Until phase 4, a contact with no linked account behaves exactly like today's `note_only` carer | The PDF handover is its only channel. A contact whose linked account already has access to the pet behaves like today's `shared_user` |

## Decision log

| ID | Decision | Rationale | Status | Date | PR |
| --- | --- | --- | --- | --- | --- |
| PEOPLE-CARE-TEAM-D-029 | **H4:** When a pet leaves a household, every reference from that pet's data to a household-directory contact is re-pointed to a copy in the target user's personal directory (relationships, care-item providers, absence carer rows, pending carer invites for absences that include the pet) | Extends D23 to all pet-scoped references; composable on a caller-supplied transaction client | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-030 | **H5:** Closing a household re-points every remaining reference to a household-directory contact — from any pet, in the household or not — to a copy in the referencing pet owner's personal directory, then deletes the household; D22 notices only for pets still in the household when close begins | Avoids `RESTRICT` failures and silent nulling of providers or carers when the last member leaves | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-031 | **G1–G2, H3:** Member removal runs in one transaction: successor promotion when required, the leaver's own pets leave via `removePetFromHousehold`, optional H3 revocations when an organiser removes someone else (`remove_all_access_to_my_pets` on every pet the organiser owns), `closeHousehold` when no members remain; member-left and pet-removed notices only after commit | Closes the leave-with-pets-shared bug, last-member household close failures, and pre-commit notices | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-032 | **Write integrity:** `createHousehold`, `setHouseholdPets` and invite accept run in one transaction with notices after commit; set-pets uses `ON CONFLICT (pet_id) DO NOTHING` and returns `409` when the pet belongs to another household; invite accept uses a conditional pending + unexpired update; record owners may `DELETE …/pets/:petId` without household membership; direct `POST …/members` removed (invites only) | Closes non-transactional writes, pet moves between households, and bypass of the invite flow | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-033 | **Member tier and organiser management:** Organisers may `PATCH …/members/:userId` with `{ access_tier?, is_organiser? }`; organisers are always stored as `full_access` (D13); demoting the last organiser returns `409 last_organiser`; self-demotion allowed only when another organiser remains | Closes the gap where tiers and organisers could not change after joining | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-034 | **H1:** Pet transfer removes the pet from its household when the new owner is not already a member, copying household-directory contacts to the new owner; remaining members get a neutral D22 notice after commit | Stops transferred pets stranding in households the new owner cannot leave | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-035 | **H2 / H6:** Account erasure captures household memberships before `DELETE FROM users`, then releases households in the same transaction: promote the longest-standing Full access member (else Can log care → Full access) when no organiser remains, close empty households, and notify the promoted organiser after commit; no contact copy into the deleted user's directory and no pet-removed notice for pets deleted with the user | Closes organiser-less households and unsafe erasure ordering | Live | 2026-11-02 | household-cleanup-609f |
| PEOPLE-CARE-TEAM-D-036 | Vet contacts can set **Primary vet** and **Out-of-hours vet** from **Link to a pet** via the pet slot API (replace confirmation matches Manage); required-kind hint when a pet is chosen without a link type | Ends R-002 deferral of vet kinds on the link sheet | Live | 2026-11-03 | link-pet-vet-slots-f0fb |
| PEOPLE-CARE-TEAM-D-037 | **Person edit phone:** the phone **`TextFormField`** on `/pc/people/:id/edit` uses a **`TextEditingController`** owned by a small stateful widget (**initialized** from `PersonFormController` in `initState`, **`onChanged` → `setPhone`**, **`didUpdateWidget`** sync when `controller.phone` changes after async refetch); do **not** attach a **`PersonFormController` listener** that overwrites the text controller — other fields call `notifyListeners` during the same frame as typing, which can race `onChanged` and snap the web `<input>` back to the old phone; do not use **`initialValue` only** for that field on web — CanvasKit can also leave the hidden `<input>` out of sync, so Save persists the previous phone | Closes silent “edit phone” failures on Flutter web; E2E veterinarian flow | Superseded | 2026-11-06 | #2114 |
| PEOPLE-CARE-TEAM-D-038 | **Person edit phone (web):** the phone field uses a **`TextEditingController`** with **`onChanged` → `setPhone`**; do not rely on **`initialValue` alone** on web, and do not attach a form-wide listener that rewrites the phone controller while other fields notify | Stable Save and automation on Flutter web without refetch/roster workarounds | Live | 2026-11-07 | people detail a11y remedial |
| PEOPLE-CARE-TEAM-D-039 | **People hub frame:** routes under `/pc/people` sit inside one experience shell from `PeopleHubLayout` at every width; screen width chooses layout (list-only, detail-only, or master–detail), not whether a frame is drawn; child routes must not nest a second `ExperienceShellScaffold` (no duplicate bottom nav); on compact widths the hub shell owns title, back (preserving roster `q` / filter query), and primary actions such as Edit for contacts | Implements PEOPLE-CARE-TEAM-R-039; closes double chrome on phones after hub `ShellRoute` remodel | Live | 2026-11-09 | people hub single frame |
| PEOPLE-CARE-TEAM-D-040 | **People around {pet} layout:** one white box; group order Vets → Emergency contact → At home → Trusted carers → Other professionals; one row per contact with slot pills; record owner first in At home; only Primary vet empty slot shown when empty; removes separate Emergency card and owner subtitle | Removes duplicate slot vets, prioritises primary vet, matches pet profile surfaces | Live | 2026-11-09 | people-around-pet-release |
| PEOPLE-CARE-TEAM-D-041 | **Grouping uses contact roles:** `GET /pets/:petId/people` adds `contact.roles`; professional vs carer classification follows `ROLE_GROUP` / `ContactGroup`; vets via `vet` or `vet_nurse` roles or vet slots | Individual vets and groomers land in the correct group | Live | 2026-11-09 | people-around-pet-release |
| PEOPLE-CARE-TEAM-D-042 | **People primary loads (design system § 6.10):** person detail/edit, households list/detail, and the legacy vet ID resolver use shared `AsyncErrorState` with Retry inside the existing shell; confirmed-missing records offer Back to contacts or Back to households; household pet inclusion waits on `petListProvider` and must not claim another member owns a pet while that lookup is loading or failed (`SupplementalStateCaption`) | ui-async-states-3f9b phase 4; C-7.1–C-11.1 | Live | 2026-11-10 | #2205 |
| PEOPLE-CARE-TEAM-D-043 | **Care Item management is its own permission.** `userCanManageCareItems` (owner, co-parent, household Full access) guards creating, editing, moving, planning, pausing, resuming and reading item Notes. Logging keeps the wider edit check. Closing and deleting care stay with the record owner | The shared edit check also covers logging, so Can log care could edit, move and permanently delete care through the API | Live | 2026-12-27 | #3243 |
| PEOPLE-CARE-TEAM-D-045 | **Household pets are listed with the person's other pets.** A household member sees them on the Care pet rail and every other pet list without opening a link | The grant opened the pet by link only, so there was no normal way to reach it | Live | 2026-12-29 | #3259 |
| PEOPLE-CARE-TEAM-D-046 | **Temporary carer** is the product term for a person given access for one absence (formerly "absence guest"). Their pets sit on the same rail, marked with a teal border and a pill giving the last day. API, database and code names keep `guest` | "Temporary carer" says what the person does; the marker keeps a looked-after pet from reading as their own | Live | 2026-12-29 | #3259 |
| PEOPLE-CARE-TEAM-D-044 | **Foster-only shares log care and don't manage it**, like Can log care | Owner decision. A frozen foster grant can still reach active Pet Care routes, and gets no more there than a carer | Live | 2026-12-27 | #3243 |
| PEOPLE-CARE-TEAM-D-045 | **Files on a care item are part of the item.** Adding or deleting them needs care item management. Files on a logged date keep the logging check, and who can see files doesn't change | Can log care may add photos when logging, but the app already hides item documents from them and the API did not | Live | 2026-12-29 | #3261 |

## Where we start

Ownership already matches D1. Three current behaviours contradict this spec and must change:

- deleting an account deletes that person's pets without warning
- a deleted user's name disappears from care history
- absences can't be edited once saved

| Concept | Today | Implication |
| --- | --- | --- |
| Pet record owner | One user per pet (`pets.user_id`) | Keep as is |
| Account deletion | `pets.user_id` is `ON DELETE CASCADE`: deleting an account deletes the owner's pets without warning | Becomes a guarded flow: transfer each pet or confirm deleting it (see Data lifecycle) |
| Household | None. Sharing is set pet by pet (`pet_access`) | New sharing layer. Don't reuse `pets.care_holder_*`, which belongs to the frozen custody model |
| Access levels | Owner (implicit), `co_parent`, `carer`, `foster` (frozen) | User-facing labels that describe what the person can do. Wire values stay `co_parent` and `carer` |
| Leaving a share | "Stop following" sets `pet_access.hidden`. Hidden rows are excluded from every access check, so this revokes access entirely | Keep for direct shares only (D27) |
| Foster | The `foster` role (frozen) can share with a link (`userCanSharePet`) | Unchanged and out of scope. Household logic ignores foster rows |
| Professionals | `vets` only. Private to one user (`vets.user_id`, `ON DELETE CASCADE`), one vet per pet (`pets.vet_id`) | Split into identity and pet relationship **before** migrating |
| Carer without an account | `note_only`: a name typed into each absence. D-AWAY-004 says this never implies access | Becomes a reusable contact. D-AWAY-004 still applies |
| Carers per absence | One per pet (D-AWAY-003) | Amended: the model allows backup carers and date ranges. The v1 UI still shows one carer |
| Absence editing | Only the handover note can be edited after saving, or the absence cancelled. Dates and pets are fixed | D16's change rules apply once date and pet editing ships. Cancelling ends access straight away |
| Readiness | Two derived facts, never a stored verdict (D-AWAY-002) | "Needs review" is expressed as a carer fact, not a new status |
| Who logged an occurrence | `health_occurrences.marked_by_user_id`, `ON DELETE SET NULL` | This is "Logged by", and the name is lost when the account is deleted. Add "Performed by" and a snapshot of the name |
| Care setting | `care_setting`: `home` / `vet` / `other` | Add an optional provider alongside it |
| Notifications | Per-user key/value store (`notification_preferences`) | Where D21's "all events" setting lives |
| Data export | GDPR export (`server/lib/gdprUserExport.js`) and account deletion (`DELETE /me`) exist | Extend both to cover contacts, notes and household data |
| The word "carer" | Both a permission level and the Away Planning "care team" | Use it for the relationship only. Update `terminology.md` when this ships |

## Domain model

Each pet has one record owner. Relationships with contacts live on the pet and move with it. Private notes stay with the user who wrote them.

```mermaid
flowchart LR
  Person["Person (account)<br/>record owner of pets<br/>in any number of households"]
  Household["Household<br/>controls no pet<br/>organisers manage members"]
  Pet["Pet<br/>one record owner<br/>relationships, care items and plans follow it"]
  Contact["Contact<br/>identity: person or organisation<br/>in a household or personal directory<br/>household note · private notes · linked account"]
  Rel["Pet relationship<br/>role · primary · active"]
  Absence["Absence<br/>carers: primary + backup<br/>time-bound access"]
  Care["Care item<br/>provider · performed by<br/>history snapshots"]
  Person -- "record owner · exactly 1" --> Pet
  Person -- "member of · 0..n · Full access or Can log care" --> Household
  Pet -- "shared into · 0..1" --> Household
  Contact -- "lives in a household directory, or a personal one" --> Household
  Rel --> Pet
  Rel --> Contact
  Absence --> Pet
  Absence --> Contact
  Care --> Pet
  Care --> Contact
```

Each arrow points from a concept to the one it refers to. When a pet leaves a household, its record owner stays the same. It keeps its relationships, care items and plans.

## Ownership and households

Only a pet's record owner decides which household a pet is in, and they can always take it back straight away. They can also revoke any share, including shares made by a co-parent.

### Pets

- Every pet has exactly one **record owner**: the user with final control of its AgathaTrack record. This isn't a statement of legal ownership. The UI says "Owner" or "Pet parent" wherever that reads naturally.
- Only the record owner can:
    - transfer the pet
    - delete it
    - move it into or out of a household
- A pet is in at most one household, where it lives (D6). Anyone beyond that household gets access pet by pet.
- Within its household, a pet is shared with every member (D5).
- **The record owner can take a pet out of the household at any time, without anyone else agreeing.** Other members lose access straight away. This is a safety requirement.
- A pet changes owner only through a transfer that both people agree to. *Note: today's API (`routes/pets/transferRouter.js`) transfers immediately, with no accept step. Notifications v2 therefore ships only the "transfer completed" notice (R14); the request notice (R13) waits for this two-sided flow ([notifications spec §3.2](/docs/domains/notifications/features/notifications-v2-spec.md)).*
- Long-term sharing with someone new is open to the record owner and direct co-parents, as today (D26). Household Full access can't do it (D12).

### What follows the pet

Care items, schedules, absence plans and relationships with contacts belong to the pet or the plan, not to whoever created them (D17).

- "Created by Sam" stays in the audit trail. Sam leaving doesn't remove or orphan anything.
- Care history stays with the pet. Entries by a former member keep their name and a "former member" label.

### Creating and joining

- **Creating a household** includes a review step. It lists your pets, all pre-selected, under "These pets will be shared with household members". Nothing is visible to anyone until you confirm and your first invite is accepted.
- **Joining another household** shares none of your pets. You're asked "Share any of your pets with *Mum & Dad*?", with nothing pre-selected.
- Each household has a name, which organisers can edit.

### Tiers and organisers (D3, D4, D13)

- Household membership means a lasting relationship with that household. An occasional helper is a carer with access for an absence.
- **Full access** manages care for shared pets: profile, schedules, providers and absence plans. It can't give anyone new long-term access (D12).
- **Can log care** suits flatmates or other adults in the home. Children will use future child profiles (D14). What this tier can see is under Access and visibility.
- **Organisers** invite and remove members, set tiers, rename the household and appoint other organisers. Being an organiser always includes Full access.
- Organisers can't change pets they don't own.
- The last organiser must name a successor before leaving. If nobody is left, the household closes and each person keeps what they own.

### Leaving and removal

- Anyone can leave at any time.
- Leaving, or being removed, shows a screen explaining what the person keeps and what they lose.
- **Every removal lists the access the person will still have.** For example: "Sam will leave Morgan household, but still has Full access to Buddy through a direct share."
- The record owner can choose between **Remove from household only** and **Remove all access to my pets**.
- If the leaving person was an absence carer, or was named on an occurrence, that plan **needs review** (D18).

## Access and visibility

Labels say what a person can do, not who they are. Managing care and giving other people access are separate powers.

| Label | Can do | Granted by |
| --- | --- | --- |
| Owner | Everything, including transfer, delete, long-term sharing with someone new, and moving the pet into or out of a household | Being the pet's record owner (`pets.user_id`) |
| Co-parent | Everything Full access can do, plus sharing the pet with new people, as today (D26). No transfer, delete, or moving the pet between households | A direct co-parent share (`pet_access.role = co_parent`) |
| Full access | Manage care: profile, schedules, providers, contact relationships, absence plans. No transfer, delete or long-term sharing | Full household membership |
| Can log care | See the pet, mark care done, add notes and photos, and log weight, all within the care handover scope | Can log care membership, a care-only share (`pet_access.role = carer`), or access for an absence |
| No app access | Nothing in the app. They exist as a contact only | The default for contacts |

Wire values stay `co_parent` and `carer` in the API, the database and logs. Only the UI labels change, so don't rename the enums. The frozen `foster` role is unchanged and outside this model.

### How grants combine

- **Evaluation:** a person's effective access is the **highest** of three sources. These are household membership (if the pet is in that household), a direct share on that pet, and access for an absence.
- **In the UI:** every screen that removes a grant lists the grants that remain (D16). Removing one grant never looks like removing all access.
- **Evaluated when read, never copied.** Effective access is computed from the current grants on every check. When a pet leaves a household, a member who also has a direct co-parent share falls back to that share on their next request. There's no stored copy of the combined access, so the two can't race.
- **Hidden direct shares count as no grant.** Household membership is unaffected by a hidden direct share. Members can't hide a single household pet (D27).

### Who can grant what

| Grant | Record owner | Co-parent | Full access | Can log care |
| --- | --- | --- | --- | --- |
| Share long-term with someone new | Yes | Yes, as today (D26) | No | No |
| Move the pet into or out of a household | Yes | No | No | No |
| Access for one absence (D19) | Yes | Yes | Yes, for pets they have Full access to. The record owner is notified and can revoke | No |
| Invite or remove household members | Organisers only (D3) | Organisers only (D3) | Organisers only (D3) | No |

### Who has access, and history

- Each pet has a **Who has access** view for its record owner. It lists every person and the source of their access: household, direct share, or absence.
- Every grant, change and revocation is recorded with who did it and when, and the record owner can see this history. Audit logging for sharing is already listed as deferred in the [sharing specs](/docs/domains/sharing/features/specs.md), and this feature closes that item.
- **Scope cap for v1:** the in-app history shows the most recent 100 events per pet, with no export. It's a separate deliverable within phase 3, so it doesn't grow the household work.
- Anyone can leave a direct share themselves. This exists today as "Stop following".

### Care handover scope (D7)

What Can log care people see depends on what the care needs, not on the type of content. Each item maps to data, so the scope isn't reargued in every PR:

| Included | Source |
| --- | --- |
| Pet basics: name, species, breed, photo, identification (for a lost-pet emergency) | `pets` (`name`, `species`, `breed`, `photo_path`, `chip_id`, `identification`) |
| Active health conditions, including allergies where they're recorded | Active `health_issues` |
| Current medication and care during the relevant window | Active `health_entries` and their occurrences in that window |
| Trip and pet notes | `planned_absences.handover_note`, `planned_absence_pets.pet_note` |
| Emergency contacts, the primary vet and the out-of-hours vet | New pet relationships (People data) |
| Provider details for care in the window | New provider relationship |
| Documents **explicitly attached** to the absence | New attachment on the absence, served through the existing private-file access path with access scoped to the absence |

**Excluded:** insurance, every document not attached to the absence, weight history (carers still see what they log themselves), the timeline and custody records, sharing and household details, other pets, private notes, and household notes. This follows the private-files rules in `.cursor/agent-kernel/protocols/private-files.md`.

**Can log care can't:**

- edit profiles
- manage care items (see [Managing care items](#managing-care-items))
- create absences
- manage people
- share pets

### Managing care items

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-053 | **Logging care and managing care items are separate.** The server applies the matrix below on every read and write path from the effective grant at request time. Pets carry `can_manage_care_items`, items carry `permissions { can_manage, can_close, can_delete }` and dates carry `permissions { can_undo_last_action, can_change_completed_on }`. The app hides what the person can't do | Live |

| Action | Owner | Co-parent, Full access | Can log care, temporary carer, foster share |
| --- | --- | --- | --- |
| Record care, skip a date, log weight | Yes | Yes | Yes |
| Choose what happens to the next date when recording late, or save that choice | Yes | Yes | No |
| Change the completion date on their own record · on someone else's | Yes · Yes | Yes · Yes | Yes · No |
| Undo their own logging · someone else's | Yes · Yes | Yes · Yes | Yes · No |
| Undo a date move or another schedule command | Yes | Yes | No |
| Create or edit a care item, accept a suggestion, change or plan a date, pause, resume | Yes | Yes | No |
| See a care item's files, on the item or on a logged date | Yes | Yes | Yes |
| Add or delete a file on the care item itself | Yes | Yes | No |
| Add or delete a file on a logged date, anyone's | Yes | Yes | Yes |
| Read item Notes on the item, in lists and in the CSV export | Yes | Yes | No |
| Close care | Yes | No | No |
| Delete care, never on closed care | Yes | No | No |

- A refused request changes nothing. Recording late with a choice the person may not make records nothing, and the same dose can then be recorded normally.
- Logging still applies the item's saved late rule, so the next date may change (D-CSM-036).
- The server names each stored file after its own record. A record can't point at another record's file, and deleting one removes only its own.
- A file belongs to the date it was added with, and otherwise to the care item. If that date is removed, the file moves to the item (PEOPLE-CARE-TEAM-D-045).
- Refusals are `403` with `item_management_required`, `late_choice_not_allowed`, `not_your_record`, `undo_not_allowed` or `owner_only`; deleting closed care is `409 care_item_closed`. A person with no grant gets `404`.
- The personal data export (GDPR) still contains the Notes a person wrote themselves.

**Acceptance criteria**

- *Given* any Can log care grant, *when* the person tries a management action through a current or older route, *then* it is refused and the item is unchanged (PEOPLE-CARE-TEAM-R-053; test: `server/test/db/careItemAccess.integration.test.js`).
- *Given* any Can log care grant, *when* the person adds or deletes a file on the care item, *then* it is refused and the files are unchanged, while files on a logged date can still be added and deleted (PEOPLE-CARE-TEAM-R-053; test: `server/test/db/careItemAccess.integration.test.js`).
- *Given* a person who only logs care, *when* they name a care item's file in an upload and delete their own upload, *then* the item's file is still there (PEOPLE-CARE-TEAM-R-053; test: `server/test/db/careDocumentFiles.integration.test.js`).
- *Given* any grant, *when* the pet or a date is read, *then* it says what the person may do (PEOPLE-CARE-TEAM-R-053; test: `server/test/db/careItemAccess.integration.test.js#offers Undo and a new completion date to the person who logged, and to managers`).
- *Given* a person who only logs care, *when* they open Care details, *then* Edit, the care item menu and Close care are absent (PEOPLE-CARE-TEAM-R-053; test: `flutter_app/test/features/care_item/presentation/detail/care_item_detail_screen_test.dart#people who only log care see no management actions`).

### Pets in the list

| ID | Requirement | Status |
|----|-------------|--------|
| PEOPLE-CARE-TEAM-R-054 | **Household pets are listed.** `GET /pets/all` includes every pet shared into a household the person belongs to, once, with `household_access_tier`. Full access sees the whole profile and can edit it, assign a vet and plan absences, but can't share. Can log care gets the profile without insurance, bio or weight fields, on the list and the single-pet read | Live |
| PEOPLE-CARE-TEAM-R-055 | **Temporary carers see the pet and when it ends.** While access is active, `GET /pets/all` includes the pet with `temporary_care_until` (last calendar day, latest of overlapping grants) and the trimmed profile of R-054. The pet card has a teal border and a solid pill, "Until 5 Jan", on the photo, and screen readers hear "Temporary carer until 5 January". A household membership or direct share outranks the temporary grant, so no marker shows. The pet leaves the list after the last day or on revocation | Live |

- *Given* a household member of either tier, *when* they read their pet list, *then* the household pet appears once with their tier (PEOPLE-CARE-TEAM-R-054; test: `server/test/db/petListPeopleAccess.integration.test.js`).
- *Given* household Full access, *when* they open the pet, *then* they can edit the profile but not manage sharing (PEOPLE-CARE-TEAM-R-054; test: `flutter_app/test/features/pet_profile/domain/services/pet_detail_actions_test.dart#household Full access edits the profile but cannot share`).
- *Given* an active temporary grant, *when* the list is read, *then* the pet carries the last day, and after it ends the pet is gone (PEOPLE-CARE-TEAM-R-055; test: `server/test/db/petListPeopleAccess.integration.test.js`).
- *Given* a temporary-care pet, *when* its card is shown, *then* it has the border, the date pill and the spoken label (PEOPLE-CARE-TEAM-R-055; test: `flutter_app/test/features/pet_profile/presentation/widgets/unified_pet_tile_test.dart#marks a temporary-care pet with its last day and says it`).

Not built yet: grouping the rail by household when the person is in more than one (see [Grouping](#grouping)), and the calm explanation after temporary access ends (see [Access window](#access-window)).

### Visibility of contacts

- **Full access** sees the household directory, plus every contact related to a pet they can access.
- **Can log care** sees only the contacts within the care handover scope for their pets.
- **Private notes** are visible only to the user who wrote them.
- **Household notes** are visible only to members of that household.
- Notes about a person are **not shown to that person in the app** when their account is linked. This is a UI rule, not a legal promise, because data-subject rights may still apply.

## People data

Contacts have five layers (D11). This means no shared fact depends on whoever typed it in, and departures need no manual copying. Household members aren't contacts: they're accounts.

| Layer | Holds | Lives with | Who can edit |
| --- | --- | --- | --- |
| Identity | Kind (person or organisation), name, phone, email, address, website, works at | A household directory or a personal directory | Full access members of that household, or the owner of the personal directory |
| Relationship | Pet: role, primary, active (e.g. "Greenhill · Buddy's primary vet"). Household: household note, active in that household | The pet's care setup, or the household | Anyone with Full access to that pet or household |
| Account link | The linked AgathaTrack user | The identity | Set when an invite is accepted |
| Private note | Free text about the contact | The user who wrote it | That user only |
| Historical snapshot | Name and role as recorded on an occurrence, absence or completion | That record | Nobody. It's fixed |

### Identity rules

- **Group** (Carer or Professional) is worked out from the contact's roles.
- **Kind** (person or organisation) only changes the avatar and allows "works at".
- Roles: sitter, walker, vet, vet nurse, groomer, trainer, behaviourist, boarding, emergency contact, other. A contact can have several.
- A groomer used by two households exists once in each household directory, each copy with its own household note. Context never crosses between households.
- Duplicates across directories are expected. Merging or deduplicating them is **out of scope for v1**. "Add person" can suggest an existing contact from the user's own directories, but it never merges automatically.
- When a pet leaves a household, the contacts its relationships use are **copied automatically** into the record owner's personal directory. The relationships then point at those copies, with no prompt. The household keeps its own copy while other relationships still use it (D23). Automatic copies are the record owner's data: they're deleted with that account and included in its GDPR export.

**Naming constraint:** the codebase already uses `organizations` for the frozen Shelter and Fostering domain, and `care_holder_*` for custody. The new model must not reuse either name internally. In the UI, the organisation kind is labelled *Établissement* in French.

### Account links (D9)

- A contact is always created first. Inviting the person later links their account to it and never replaces it.
- Once linked, profile fields (name, photo, email) come from the linked account and are read-only for everyone else. Relationships and notes stay as they were.
- If professionals become users later, they get their own permission level. They never reuse Full access or Can log care.

### Pet relationships

- The primary-vet relationship replaces today's `pets.vet_id`. It feeds the vet section and the handover.
- Each pet has an **out-of-hours vet** and **emergency contacts**.
- **An inactive contact that is still in use stays visible.** It's marked "Inactive" and the screen suggests choosing a replacement. It's never silently cleared or swapped (D18).
- Inactive contacts don't appear in pickers.

### Pet slot pickers

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-001 | The pet profile **Emergency contacts → Manage** pickers (primary vet, out-of-hours vet, emergency contact) list the whole directory — active professionals with the `vet` role for the two vet slots, carers for emergency contacts — not only contacts already linked to that pet. Choosing one creates the pet link as part of the slot write | Live |

**Acceptance criteria**

- *Given* a pet with no contact links and a directory containing a vet clinic and a vet person, *when* the owner opens Manage and taps the primary-vet picker, *then* both vets are listed and non-vet professionals are not (PEOPLE-CARE-TEAM-R-001; test: `flutter_app/test/features/people/presentation/pet/pet_people_section_test.dart#primary vet picker lists directory vets for an unlinked pet`).

## Absences and temporary carers

A sitter gets Can log care on the absence's pets, for the absence's dates, through their own account. Access never widens silently. If they don't sign up, they get the PDF handover (D8).

### Carers

- The model allows each pet on an absence a **primary carer**, optional **backup or additional carers**, and optional **date ranges** within the absence. This amends D-AWAY-003. The v1 UI still shows one carer per pet.
- Carers are picked from contacts, which replaces the free-text `note_only`. Household members can be carers, including on Can log care.
- **Assigning a carer never grants app access.** D-AWAY-004 is unchanged.
- **Phases 2 and 3 (D28):**
    - A contact with no linked account works exactly like today's `note_only`. The PDF handover is its only channel.
    - A contact whose linked account already has access to the pet works like today's `shared_user`.
    - No partial app flows appear before phase 4.
    - Migrating existing carer rows: see § Away Planning integration (below).

### Invite for this absence

1. The record owner, or anyone with Full access to the pet (D19), chooses "Invite for this absence" on the carer's contact.
2. The carer signs up or signs in, and their account is linked to the contact.
3. They get Can log care for this absence's pets and dates, within the care handover scope.
4. If someone other than the record owner granted access, the record owner is notified and can revoke it.

### Access window

- Access covers **whole calendar days from the start date to the end date, inclusive, in the timezone saved on the absence (D24).** That timezone is copied from the creator's account when the absence is created. Dates on the wire stay `YYYY-MM-DD` ([calendar-dates.md](/docs/architecture/calendar-dates.md)).
- There's no buffer day by default. One can be added at either end, per absence (D20).
- Access starts and ends automatically. The record owner, or whoever granted it, can revoke it early.
- **Cancelling the absence** ends access straight away.
- Care the carer logs stays in the pet's history. When they next sign in after access has ended, the pets are no longer shown and a calm explanation says why. Their own history stays with them.

### Changes to the absence (D16)

Today an absence's dates and pets can't be edited after saving. These rules apply once that editing ships:

- **Shortened:** access shrinks automatically.
- **Extended:** a confirmation shows that the carer's access extends too. Nothing changes until someone confirms.
- **Pet added:** confirmation is required before the carer can see that pet.
- **Pet removed:** the carer loses access to that pet straight away.

### Needs review (D18)

- "Needs review" is part of the **carer coverage** fact, not a new status (D-AWAY-002). Alongside "has a carer" and "no carer", a pet can show "**carer no longer available**". That happens when the carer:
    - leaves the household
    - loses access they relied on
    - has their contact made inactive or deleted
- **Wire shape:** the per-pet carer fact becomes `unset | set | unavailable`. The absence-level `carer_coverage` counts `unavailable` as uncovered, so `all_have_carers` can't be true while one exists, and it returns the affected pet ids. Tile and plan copy key off these values. No new tile vocabulary.
- The dashboard tile's existing rule of showing the carer gap first covers this without changes.
- The copy is calm and practical. For example: "Jamie can no longer see Buddy's plan. Choose someone else?"

### PDF handover

- The PDF includes emergency contacts, the primary vet and the out-of-hours vet.
- It includes documents attached to the absence.
- It must work on its own, without the app.

## Care items and attribution

Four separate facts cover four questions: who provides the care, who is looking after an occurrence, who logged it, and who actually did it. None of this turns the app into a project-management tool.

| Field | On | Default | Purpose |
| --- | --- | --- | --- |
| Provider | Care item | None | Who delivers this care, e.g. "Vaccination · Greenhill". Sits alongside `care_setting` (`home` / `vet` / `other`) |
| Looked after by | One occurrence, or an absence plan | Anyone in the household, or You when the pet isn't in a household | Avoids missed or doubled care, e.g. medication given twice (D10) |
| Logged by | Completion | The current user | The audit fact. Today this is `marked_by_user_id` |
| Performed by | Completion | The current user | Who actually did it: a member, a carer or a provider (D15) |

### Rules

- There's **no permanent assignee**. "Looked after by" is set per occurrence, or for an absence plan.
- **Reminders (D21):**
    - When someone is named, only that person gets the reminder.
    - When nobody is named, the record owner and Full access members get it (D25). Can log care members get it only if they opt in.
    - Pet parents can opt in, in Settings, to notifications for all events on their pets.
- **Copy:** the field is a label, never a nudge. [copy-tone.md](/docs/design/copy-tone.md) explicitly avoids "Who'll be handling Luna's tablets?", so no empty state asks who is doing something.
- Performed by is never pre-filled from "Looked after by". Recording that someone else did the care is always an explicit choice (D15).
- When Performed by and Logged by differ, history shows both, e.g. "Given by Jamie · logged by Alex". When they match, it shows one name.
- History keeps a **snapshot** of each name and role at the time. Today a deleted user's name is lost, because `marked_by_user_id` is set to null.
- If the named person leaves or loses access, the occurrence **needs review** (D18). It never falls back to someone else silently.
- A contact's detail page shows **Related care**: the care items where that contact is the provider.
- There's **no activity feed per person**.

## UI and navigation

User-facing nav label **Contacts** (EN) / **Autour de vos animaux** (FR) — see [vocabulary.md](/docs/domains/people/features/vocabulary.md). Most in-context entry points remain.

### Navigation contract (shipped)

Execute-plans `people-ui-hub-a58d` (#1373) and `people-hub-remodel-a58d` (#1386). Layout details also in [people-domain-refactor.md](../changes/people-domain-refactor.md) §3.8.

**Bottom navigation (five slots — always visible):**

| Slot | Route | Label (EN nav) |
|------|-------|----------------|
| 1 | `/pc/home` | Today |
| 2 | `/pc/pets` | Pets |
| 3 | `/pc/events` | Care |
| 4 | `/pc/people` | Contacts |
| 5 | `/account` | Account |

Never drop a tab on narrow phones; reduce padding and font sizes instead. `/pc/people`, legacy `/account/people`, and `/pc/people/:id` highlight the People tab. `/account/people` → `/pc/people` (permanent redirect). **Desktop (≥840px):** People on the Pet Care rail/sidebar with the same route and label.

**Today desk — single People module:** eyebrow **People**, header **See all** → `/pc/people`. Sub-blocks: **Vet team** (max 2, ranked by linked pets), **Trusted carers** (max 2), household member chips (scroll). Desk label **Vet team** is the only Today exception; hub list uses **Pet professionals** from vocabulary. Card tap → `/pc/people/:id`. `/pc/vets` redirects to `/pc/people` with professionals filter (minimum one release).

### Hub remodel (`people-hub-remodel-a58d`)

One **roster** on `/pc/people` backed by a UI aggregate **PersonRosterEntry** (contact, household member, or pending invite — backend tables stay separate). Rows are **directory cards** matching the vet team card pattern (`vet_team_card.dart`): avatar, primary line, role · pets, optional status chip (**Inactive**, **Needs review**, pending invite).

| Route | Purpose |
|-------|---------|
| `/pc/people` | Hub list — search, filter chips, household-named sections |
| `/pc/people/:personId` | **Person view** — tabs: Overview, Pets & access, Related care (professionals), Notes; no per-member Activity tab |
| `/pc/people/:personId/edit` | **Person edit** — identity fields; private vs household note; **danger zone** only for revoke household access, remove from pets, revoke invite |
| `/pc/people/new` | **Unified add** — single journey (see Flows below) |

**Destructive actions:** never on list rows or detail app bar — **Edit → danger zone** only.

**Today desk:** same card component; first sub-block label **Vet team** (desk exception). Card tap → person detail.

**Desktop (≥840px):** master–detail — list selection opens detail pane; edit in secondary route or pane.

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-039 | **One experience frame under `/pc/people`:** every People hub sub-route is drawn inside exactly one experience shell (top bar + bottom nav or rail). Child routes must not instantiate a second experience shell or duplicate bottom navigation. On compact widths (&lt;840px) the hub shell shows the active sub-route title (person name on detail, not the hub label), **Edit** for contact detail, and back to `/pc/people` with roster search/filter query preserved. On wide widths (≥840px), in-pane `AppBar` headers for add/edit remain allowed; person-detail **Edit** stays in the detail pane header | Live |

**Acceptance criteria**

- *Given* a phone-width viewport, *when* the user opens `/pc/people/:id` for a roster contact, *then* exactly one bottom navigation bar and one shell title matching the person name are shown (PEOPLE-CARE-TEAM-R-039; test: `flutter_app/test/features/people/presentation/hub/people_hub_layout_test.dart#compact person detail uses one experience shell frame`).

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-052 | **Recoverable primary loads:** roster, contact detail, contact edit, households list, household detail, and legacy vet resolver failures show localized `AsyncErrorState` with a working Retry (per provider level); missing person or household after a successful load shows unavailable copy plus Back to contacts or Back to households; while personal pets are unresolved on household detail, known household pet names stay visible without an "owned by another member" subtitle | Live |

**Acceptance criteria**

- *Given* a failed households list load, *when* the user taps Retry, *then* the list loads without leaving the screen (PEOPLE-CARE-TEAM-R-052; test: `people_async_state_test.dart#households list error shows Retry then loads`).
- *Given* household detail with a failed personal-pet query, *when* the pets section renders, *then* household pet names remain visible and "Owned by another household member" does not appear solely because the lookup failed (PEOPLE-CARE-TEAM-R-052; test: `people_async_state_test.dart#household detail hides other-owner label while pets fail`).
- *Given* a failed legacy vet mapping, *when* the resolver errors, *then* the spinner is replaced by error plus Retry (PEOPLE-CARE-TEAM-R-052; test: `people_async_state_test.dart#legacy vet mapping error shows Retry not endless spinner`).
- *Given* a failed roster on person detail, *when* the user taps Retry, *then* detail can load (PEOPLE-CARE-TEAM-R-052; test: `people_async_state_test.dart#person detail roster error shows Retry`).

### Placement

- **Mobile:** primary **People** tab; also Account (legacy redirect), and from the places where people are needed:
    - the pet profile's People section
    - the absence carer picker
    - the care item provider picker
    - the "Looked after by" picker
- **Desktop:** rail/sidebar **People** plus master–detail on `/pc/people`.

### Picker feedback

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-003 | A contact picker with nothing to choose says so: vet pickers read "No vets in your contacts yet. Type a name to add one."; other pickers use a generic line. "None" stays available when allowed. The pet form's vet field is labelled **Primary vet** (not the generic "Contact") | Live |
| PEOPLE-CARE-TEAM-R-037 | **Roster identity + detail loading:** each roster contact includes `phone`, `email`, `address`, `website`, and `legacy_vet_id` when present; after `PATCH /people/contacts/:id`, the **PATCH response** merges into the cached roster row, **`GET /roster` completes**, then `personDetailProvider` invalidates so the loading state uses fresh roster digits; overview phone value exposes **`people_detail_value_phone`** (`SelectableText`; E2E may assert digits via **`/pc/people/:id/edit`** — **`people_edit_phone_field`** uses a **`TextEditingController`** initialized from `PersonFormController`, **`onChanged` writes** to the form model, and **does not listen back** from `PersonFormController` while editing — `notifyListeners` from other fields must not reset the text field or CanvasKit/web automation can see stale digits); Person detail shows **contact rows** and **ContactActionBar** from roster while detail refetches | Superseded |
| PEOPLE-CARE-TEAM-R-038 | **Detail contact rows are readable by assistive tech:** each Overview contact row (Phone, Email, Address, Website) is one merged semantics node whose label carries both the field name and the value (e.g. "Phone 555-5678"); the value stays selectable on screen | Live |

**Acceptance criteria**

- *Given* a directory with no active vets, *when* the user opens a vet picker, *then* the empty-state line shows and None is still offered (PEOPLE-CARE-TEAM-R-003; test: `flutter_app/test/features/people/presentation/people_picker_test.dart#vet picker explains an empty directory`).
- *Given* a contact with a phone number, *when* Person detail shows the Overview tab, *then* the Phone row exposes "Phone" and the number in one accessibility label (PEOPLE-CARE-TEAM-R-038; test: `flutter_app/test/features/people/presentation/detail/person_detail_contact_rows_test.dart#contact row exposes label and value as one semantics node`).

### Grouping

- **People:** one section per household, headed by the household's name, then carers, then professionals.
- **Pets:** your pets first, then one group per household. The group headers appear only when someone is in more than one household.
- **Pet profile (D-040, Live):** "People around {pet}" — section header above one bordered module; groups inside the box: **Vets**, **Emergency contact(s)**, **At home**, **Trusted carers**, **Other professionals**. Placement uses `groupPetPeople` (merge relationships by `contact_id`, then rules V1–P1). Account holders are not merged with contacts (logged as debt at release). Handover scope: **At home** shows the record owner only (owner row uses **Parent of {pet}** / **Parent de {pet}**).
- There's no household switcher.

#### People around {pet} — requirements (Live)

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-040 | Section header `titleMedium` w700; Manage when `canManage && scope == full`; keep `pet_emergency_manage_button` | Live |
| PEOPLE-CARE-TEAM-R-041 | One box (`SurfaceModule` on `AppColorTokens`); remove `PetEmergencyCard` | Live |
| PEOPLE-CARE-TEAM-R-042 | Group order and one row per contact; slot pills aggregated | Live |
| PEOPLE-CARE-TEAM-R-043 | Vets always visible; empty primary slot row when no primary vet | Live |
| PEOPLE-CARE-TEAM-R-044 | Emergency group when emergency contacts not under Vets only | Live |
| PEOPLE-CARE-TEAM-R-045 | At home: owner row first; full scope household members; handover owner only | Live |
| PEOPLE-CARE-TEAM-R-046 | Trusted carers / Other professionals hidden when empty; D-041 classification | Live |
| PEOPLE-CARE-TEAM-R-047 | Person row layout, call/chevron, tap via `resolvePersonDetailTarget` | Live |
| PEOPLE-CARE-TEAM-R-048 | Neutral slot pills; star on Primary vet | Live |
| PEOPLE-CARE-TEAM-R-049 | `+ Add someone` with `AddPersonRouteArgs.initialPetIds` | Live |
| PEOPLE-CARE-TEAM-R-050 | Loading and error states in the box | Live |
| PEOPLE-CARE-TEAM-R-051 | API `contact.roles` on each relationship's `contact` (additive) | Live |

**Tests:** `group_pet_people_test.dart`; `pet_people_section_test.dart`; `server/test/people/relationshipMappingRoles.test.js` / `readModels.test.js`; E2E pet profile helpers (`people-integration.spec.ts`).

**Supersedes** pet profile bullets in §Mockup corrections ("Show the owner quietly…", separate emergency card list).

### Labels on a row

- **Household member:** "Owns Buddy · Shares Luna", plus "Organiser" or "Can log care" where either applies.
- **Everyone else:** role · pets, plus access while it's active. For example: "Pet sitter · Buddy, Luna · Access until 10 Oct".
- The group heading carries the relationship and the row carries the role. Don't repeat "Household member" under a household heading.
- A status is shown only for exceptions: **Inactive**, or **Needs review** on the affected plan or occurrence.

### Flows

- **Adding someone (unified):** one **Add person** entry (FAB / desk). Steps: capture identity → **dedupe** against roster → relationship kind (household / carer / professional / organisation) → link pets → if app access is needed, branch into **sharing** (reuse `features/sharing` — no parallel invite UX). No upfront "offline contact vs invite" fork.
- **Truthful outcomes (add person finalize):** when contact save succeeds but invite delivery fails, the UI shows a **persistent** contact-saved / invite-failed state with **Retry** that sends **only** the invite (no duplicate contact POST). Confirmations state only what the server confirmed (C-6.1).
- **Legacy copy** ("Who would you like to add?" with four tiles) may appear inside relationship step; do not force invite vs contact before identity.
- **Creating a household** includes the review step for which pets will be shared.
- **Removing someone** lists the access they'll still have and offers two choices: remove from the household only, or remove all access to my pets.
- **Changing an absence** asks for confirmation whenever the change would widen access.

### Linking a contact to a pet

| ID | Requirement | Status |
| --- | --- | --- |
| PEOPLE-CARE-TEAM-R-002 | **Link to a pet** on contact detail and contact edit lists every personal pet the user can attach (the same set and names as the Add person pets step), not only pets already linked to some contact. Pets already linked to this contact show their current relationship; another relationship kind can still be added. With no linkable pets the button explains "No pets to link yet." instead of doing nothing. If the pet list fails to load, the contacts load-error message is shown. Non-vet contacts choose **Provides care**, **Emergency contact** or **Other**. Vet contacts (`ContactRole.vet`) also offer **Primary vet** and **Out-of-hours vet** (in that order before the other kinds); those writes use the pet slot API with the same replace confirmation as Emergency contacts → Manage. When the chosen pet has no active primary vet, **Primary vet** is preselected. While a pet is selected and no kind is chosen, the sheet shows "Choose how they're linked to continue." and the confirm button stays disabled. The sheet scrolls when content is tall | Live |

**Acceptance criteria**

- *Given* a roster where only Buddy has a contact link and the user owns Buddy and Whiskers, *when* they open Link to a pet on a contact, *then* both pets are listed by name (PEOPLE-CARE-TEAM-R-002; test: `flutter_app/test/features/people/presentation/detail/person_detail_test.dart#link sheet lists every owned pet, not only already-linked ones`).
- *Given* the user has no linkable pets, *when* they tap Link to a pet, *then* a "No pets to link yet." message appears (PEOPLE-CARE-TEAM-R-002; test: `flutter_app/test/features/people/presentation/detail/person_detail_test.dart#link to a pet with no owned pets explains instead of hanging`).
- *Given* a vet contact, *when* Link to a pet opens, *then* **Primary vet** and **Out-of-hours vet** chips appear and confirming **Primary vet** for Whiskers calls `setPetSlot` with `primaryVet`, not `addContactPetRelationship` (PEOPLE-CARE-TEAM-R-002; test: `flutter_app/test/features/people/presentation/detail/link_pet_sheet_test.dart#vet primary vet link calls setPetSlot not add relationship`).
- *Given* a vet contact and a pet with no active primary vet, *when* the user selects that pet, *then* **Primary vet** is preselected without tapping the chip (PEOPLE-CARE-TEAM-R-002; test: `link_pet_sheet_test.dart#pet without primary vet preselects Primary vet`).
- *Given* a vet contact, *when* the user confirms **Out-of-hours vet** for a pet, *then* `setPetSlot` runs with `outOfHoursVet` (PEOPLE-CARE-TEAM-R-002; test: `link_pet_sheet_test.dart#out-of-hours vet calls setPetSlot(outOfHoursVet)`).
- *Given* Whiskers already has a different primary vet, *when* the user confirms **Primary vet** on a vet contact, *then* the replace dialog appears; cancel performs no write and confirm calls `setPetSlot` (PEOPLE-CARE-TEAM-R-002; tests: `link_pet_sheet_test.dart#replace confirmation cancel skips setPetSlot`, `#replace confirmation confirm calls setPetSlot`).
- *Given* a non-vet contact, *when* Link to a pet opens, *then* only Provides care, Emergency contact and Other are offered (PEOPLE-CARE-TEAM-R-002; test: `link_pet_sheet_test.dart#non-vet contact keeps three relationship chips`).
- *Given* a pet is selected and no link kind is chosen, *when* the sheet is open, *then* the required-kind hint is visible and confirm is disabled (PEOPLE-CARE-TEAM-R-002; test: `link_pet_sheet_test.dart#pet selected without kind disables confirm and shows hint`).
- *Given* three owned pets where two are already linked to the contact, *when* Link to a pet opens, *then* all three pets are listed and the unlinked pet has no relationship subtitle (PEOPLE-CARE-TEAM-R-002; test: `link_pet_sheet_test.dart#lists all owned pets and omits subtitle for unlinked pet`).

### Mockup corrections

- **Filter sheet:** "Organisation" is a Kind, not a Relationship.
- **Jamie's labels:** the mockups describe Jamie in three different ways. Use one line format everywhere.
- **Desktop:**
    - Show household members as cards above the table.
    - Drop "Owner / primary carer" and "Everyday carer" as care roles.
- **Alex's detail:**
    - Replace "Admin" with what Alex owns and shares, and their role in each household.
    - Remove "Care responsibilities" and the Activity tab.
- **Edit person:**
    - Make name and photo read-only once an account is linked.
    - Use separate fields for the private note and the household note.
- **Pet profile:**
    - Show the owner quietly, e.g. "Buddy · Alex's dog".
    - Add emergency contacts, the primary vet and the out-of-hours vet.
- **Keep:** Related care on Greenhill's detail page.
- **Shipped (household-cleanup-609f, 2026-11-02):** leave household; remove pet from household (record owner, household detail); remove member with remaining-access preview; organiser tier and organiser flag editing on household detail.
- **Still missing screens:**
    - emergency contacts
    - "Invite for this absence"
    - needs-review states

## Data lifecycle and privacy

Lifecycle follows the pet and the plan, not whoever created them. Nothing depends on someone answering a prompt before data is lost.

| Event | Pets, care items, plans | Contacts | History | Plans that depend on the person |
| --- | --- | --- | --- | --- |
| Member leaves or is removed | Their own pets leave with everything attached. They lose access to other people's pets, and the remaining grants are listed | Their pets' contacts are copied automatically. Private notes go with them. Household notes stay | Stays with each pet, labelled "former member" | Needs review |
| Record owner removes a pet from the household | The pet keeps its care items, plans and relationships. Members lose access straight away and get a neutral notice (D22) | Copied automatically to the record owner (D23) | Stays with the pet | Needs review where a member was named |
| Ownership transfer | Needs both people to agree. Everything attached moves with the pet | Copied automatically to the new record owner | Moves with the pet | Unchanged |
| Household closes | Each record owner keeps their pets | Automatic copies of each pet's contacts | Stays with each pet | Needs review |
| Contact made inactive | No change | Stays visible where used, marked Inactive, with a prompt to replace it | Snapshots unchanged | Needs review |
| Contact deleted | No change | Relationships show "Contact unavailable — choose replacement" | Snapshots unchanged | Needs review |
| Account deleted | A guarded step: transfer each pet (e.g. to a household member) or confirm deleting it. Today deletion removes their pets without warning | Their private notes are deleted. Shared identities stay while relationships use them | The name stays in the snapshot, and the link to their profile is removed | Needs review |
| Export | Pets you own, with their care and plans | Your pets' contacts and your private notes | Included | — |

### Privacy

- Contacts contain personal data about other people. UK and French users are covered by GDPR.
- Private notes and household notes are separate, so commentary written in one context never leaks into another.
- "Not shown to the linked person in the app" is a UI rule. Data-subject rights may still give the person access to notes about them.

### Age (D14)

- In v1, accounts are for people aged **18 or over**. Sign-up and the household invite flow ask people to confirm this. No date of birth is collected.
- The ages of 13 (UK) and 15 (France) only matter when a service relies on a child's own consent as its lawful basis. Supporting child accounts would also bring age-assurance duties and a DPIA.
- Child profiles managed by a parent are a separate, future design.

## Phasing

The people-data layers must be settled before vets are migrated, so the data is only migrated once. Each phase builds on the previous one.

| Phase | Scope |
| --- | --- |
| 0. Model settled | Finalise identity, relationship, private note and snapshot (D11) before any migration. Define the carer-coverage "no longer available" fact |
| 1. Contacts v1 | **Interim rule:** until the phase 3 deletion guard ships, add no new `ON DELETE CASCADE` from `users` to shared data. New user foreign keys use `SET NULL` plus a snapshot. People screen for carers and professionals. Migrate `vets` into an identity plus a primary-vet pet relationship. Add the out-of-hours vet and emergency contacts. Provider on care items. Logged by, Performed by and history snapshots. The model supports linking an account, but this phase doesn't use it |
| 2. Absence integration | Primary carer chosen from contacts, replacing `note_only`, with the model allowing backup carers and date ranges. "Looked after by" on the absence plan. "Carer no longer available" as a carer-coverage fact. PDF with emergency contacts, vets and attached documents |
| 3. Households | Named households, organisers (always Full access), two tiers, one household per pet, grouping by household. The creation review step. Removal flows that show remaining grants. Automatic contact copies and needs-review states. A Who has access view with access history (a separate deliverable, capped as above). Guarded account deletion for pets other people rely on |
| 4. Temporary carer access | Invite via sign-up. Access limited to the absence's dates and pets, within the care handover scope. Confirmation before access widens. Automatic expiry and early revocation. Full access can grant it, and the record owner is notified. Local-day access windows, using the account timezone from D24. That timezone can ship earlier, on its own |
| 5. Later | Backup carers and date ranges in the UI. People linked to organisations. Features for professionals (D9). Child profiles (D14) |

## Away Planning integration (People phase 2+)

Canonical carer wire rules: [away-planning-carer-model.md](/docs/domains/pet_care/features/away-planning-carer-model.md) (`AWAY-PLANNING-CARER-R-014`, `R-015`).

**Shipped (per-pet away plans, 2026-11):** Full-access viewers (record owner, co-parent, household Full access) see and edit **that pet's away plan** only; other pets on the same absence are omitted from JSON and UI (CARE-CONTEXT-R-032, PEOPLE-D17). The declarer retains trip edit/delete and **Your absences** hub placement even when they lose Full access to a pet on the trip. Adding a pet to a saved absence runs the **guest access widen** confirmation when existing temporary carers would gain a new pet (PEOPLE-D16). Co-parents are **not** notified when an absence that includes their pet is created or edited — see [care-context.md](/docs/domains/pet_care/features/care-context.md) out of scope.

| Frozen Away decision | People amendment (in effect) |
| --- | --- |
| D-AWAY-002 readiness facts | Extended: per-pet carer fact gains `unavailable`; `carer_coverage` counts uncovered; still no stored verdict (D18) |
| D-AWAY-003 one carer per pet | Model allows primary, backup, date ranges; v1 UI still one carer per pet |
| D-AWAY-004 `note_only` | Unchanged: assignment never grants access; invite is separate (D19, D8) |
| D-AWAY-005 `shared_user` | Generalised: directory contact; linked account with `pet_access` behaves like `shared_user` |

**Migrating legacy carer rows (phase 2):** `note_only` → contact in creator's directory (dedupe same name + creator); `shared_user` → contact linked to `carer_user_id`; removed `shared_user` rows → "carer no longer available"; `pet_note` / `handover_note` unchanged; historical absences keep name snapshots.

Away UI keeps **care team** / **équipe de soins**; People surfaces never use that term ([vocabulary.md](/docs/domains/people/features/vocabulary.md)).

## Still open

No product decisions are open. Household lifecycle, management and UI gaps from the 2026-11-02 review are closed on the integration branch (`household-cleanup-609f`, phases 1–7). Remaining engineering gaps vs the broader People refactor target: [people-domain-refactor.md](../changes/people-domain-refactor.md) §4 and §9.

## Related

| Kind | Link |
| --- | --- |
| Vocabulary (EN/FR) | [vocabulary.md](/docs/domains/people/features/vocabulary.md) |
| Away Planning carer model | [away-planning-carer-model.md](/docs/domains/pet_care/features/away-planning-carer-model.md) |
| Away Planning decisions (historical pointer) | [away-planning-decisions.md](/docs/domains/pet_care/changes/away-planning-decisions.md) |
| Refactor target and gaps | [people-domain-refactor.md](../changes/people-domain-refactor.md) |
| Notifications (D21, D25) | [notifications-v2-spec §17](/docs/domains/notifications/features/notifications-v2-spec.md#17-implementation-reference) |
| BDD, existing features that will change | `away_planning.feature`, `away_plan_detail_v2.feature`, `sharing.feature`, `veterinarian_management.feature`, `notifications.feature`. Planned: `people.feature` |
| Sharing roles and API | [sharing specs](/docs/domains/sharing/features/specs.md) |
| Vets today | [vet specs](/docs/domains/vet/features/specs.md) |
| Care setting taxonomy | [care-classification-taxonomy-spec.md](/docs/domains/pet_care/changes/care-classification-taxonomy-spec.md) |
| Terminology and tone | [terminology.md](/docs/design/terminology.md), [copy-tone.md](/docs/design/copy-tone.md) |

### References

These were cited in the external review and haven't been rechecked:

- [Apple Support](https://support.apple.com/en-euro/guide/iphone/iphcbaf7e8f3/ios): Home residents and scheduled guests
- [Google Home Help](https://support.google.com/googlehome/answer/9155535?hl=fr): Admin and Member roles
- [ICO](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr/what-are-the-rules-about-an-iss-and-consent/): children, consent and online services

Other patterns (Rover, Cozi, Splitwise) are described from memory.

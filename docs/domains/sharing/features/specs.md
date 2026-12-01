---
title: Sharing specs
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-01
tags: [domain,sharing,specs]
domain: sharing
feature_id: sharing
---

# Sharing

Pet access, share links, email invites, and collaborator roles (`sharing.feature`, `sharing.spec.ts`).

## Requirements

| ID | Requirement | Status |
|----|-------------|--------|
| **SH-1** | Owners generate share links; recipients view or accept per link policy. | delivered |
| **SH-2** | Email invites with role (`carer` / `co_parent`) and `/invite/:code` landing. | delivered |
| **SH-3** | Hide shared pet from home list without revoking access. | delivered |
| **SH-4** | Invalid/expired tokens show appropriate errors. | delivered |
| **SH-5** | `POST /api/share/invites` returns the same `delivery` shape whether or not `invitee_email` is registered (no account enumeration). | delivered |
| **SH-6** | Accept/decline require the signed-in user's id (when `invitee_user_id` is set) and email on file to match the invite; JWT email alone is insufficient. | delivered |

## User journeys

### Create share link

Pet owners generate a share link for collaborators to view (and optionally accept) pet access.

### View shared pet (anonymous)

Recipients open share URLs without logging in; health entries and vet info visibility per link policy.

### Accept or decline share

Share links: recipient opens `/shared/:code` and accepts into their pet list. Email invites: members land on `/invite/:code`; accept grants `pet_access`; decline notifies inviter.

### Hide shared pet

Swipe-to-hide removes shared pets from the home list without revoking access; unhide restores visibility.

### Expired or invalid links

Invalid or expired tokens show an appropriate error state.

## Roles (`pet_access.role`)

| Wire value | User label | Capabilities |
|------------|------------|--------------|
| *(none)* | Pet Parent | Owner via `pets.user_id` — full control including transfer |
| `co_parent` | Co-parent | Profile, vet, care, sharing.manage — **no** transfer |
| `carer` | Carer | Care entries only — no profile/vet/sharing admin |
| `foster` | Foster | Foster placement axis — separate from share links |

Share links store target role in `pet_share_links.access_role` (`carer` or `co_parent`; default `carer`).

Email invites store target role in `pet_share_invites.role` (`carer` or `co_parent`).

Away Planning `carer_kind: shared_user` is unchanged; assignable users must have `pet_access` in `PET_ACCESS_ROLES` (`carer`, `co_parent`).

## Permission enforcement

Server splits management checks in `server/lib/petAccess.js`:

- `userCanManageProfile` / `userCanSharePet` — owner + co-parent (+ foster for link-only share)
- `userCanManageCare` — owner + co-parent + carer + foster

## API

### Share links (unchanged wire paths)

- `server/routes/sharing.js` — share links, hide, accept
- `server/routes/sharing/petAccessRoutes.js` — access list, role PUT, revoke, unfollow

### Email invites (PR1)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/share/invites` | Body `{ invitee_email, pet_ids, role }` — atomic 403 if any pet fails `userCanSharePet`; response `delivery` is always `{ status: 'queued' }` (SH-5) |
| GET | `/api/share/invites/code/:code` | Public preview (rate-limited) |
| POST | `/api/share/invites/code/:code/accept` | Auth required; idempotent; may upgrade `carer` → `co_parent`; invitee must match invite email on file and `invitee_user_id` when set (SH-6) |
| POST | `/api/share/invites/:id/decline` | Auth required; same invitee checks as accept (SH-6) |
| DELETE | `/api/share/invites/:id` | Cancel (inviter or owner/co-parent on pets) |
| GET | `/api/pets/:id/invites` | Pending invites for one pet |
| GET | `/api/share/access?pet_ids=` | Aggregate access + pending invites (max 20 ids) |

Services: `server/services/sharing/shareInviteService.js`, `shareLinkService.js`, `shareAccessService.js`

Jest: `server/test/sharing/invites/`, `sharing.test.js`

## UI module

`flutter_app/lib/features/sharing/` — unified `SharePetScreen` (`/pet/:petId/share`, `/pc/pets/share`), `InviteLandingScreen` (`/invite/:code`), role labels, hide affordance.

Viewer matrix:

| Viewer | Screen |
|--------|--------|
| Owner / co-parent | Full invite, links, people, transfer (owner), hide (co-parent) |
| Carer | Stop following + hide |
| Foster | Link-only (no email invite) |

## Notifications

- `shareInviteReceived` (administrative) → `/invite/:code`
- `shareInviteAccepted` / `shareInviteDeclined` (care) → inviter

## Planned: People & Care Team (agreed, not implemented)

Canonical: [people-care-team.md](/docs/domains/people/features/people-care-team.md). Capability changes compared with today:

| Access | Today | Planned |
|--------|-------|---------|
| Owner (`pets.user_id`) | Full control, including transfer | Unchanged. Also the only one who moves a pet into or out of a household |
| `co_parent` | Profile, vet, care, sharing, but no transfer | Unchanged, including onward sharing (D26). UI label: Co-parent |
| Household Full access | — | New: manage care, grant access for an absence (D19). No long-term sharing (D12) |
| `carer` | Care entries only | Unchanged in the wire value. UI label: Can log care. Scope: the care handover scope (D7) |
| Absence access | — | New: Can log care for the absence's pets and dates, through the carer's own account |
| `foster` (frozen) | Link-only sharing | Unchanged, and outside the People model |
| Hidden share (Stop following) | Removes access | Direct shares only (D27) |

Effective access is the highest of household membership, direct share and absence access, evaluated when read. Every grant and revocation is audited (this closes the audit-logging item below).

## Decision log

| ID | Decision | Status |
|----|----------|--------|
| **SH-D-001** | Invite-create `delivery` must not expose `notification` or per-channel email status (review follow-ups programme item 10). | Live |
| **SH-D-002** | `isInvitee` is strict AND: normalized invite email equals the user's stored email; when `invitee_user_id` is non-null it must equal the authenticated user id (item 11). | Live |
| **SH-D-003** | Share pet screen: invite form is primary; share-link generation is a filled action under “Share links”; transfer ownership is a separate section with consequence copy and a destructive text action (not equal weight to everyday sharing). | Live |

## Deferred

- `PetViewerRole.guardian` → `petParent` rename (viewer enum only)
- Audit logging extension for share routes — see [changes/deferred.md](../changes/deferred.md)
- PR2 (done): `shareLinkService.js` / `shareLinkQueries.js` + extended `shareAccessService` / `shareAccessQueries`; routes are thin HTTP layers. Link creation returns **403** (not 404) when `userCanSharePet` fails — aligned with access routes.

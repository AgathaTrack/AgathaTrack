# Agatha Track — Data Map

**Engineering cross-check:** Live stack inventory in [`docs/engineering/privacy/data-inventory-matrix.md`](../docs/engineering/privacy/data-inventory-matrix.md) (Wave 1 PRIV-A, 2026-12-29). User identifiers are **UUID** in PostgreSQL; API server is **Node.js** (not Dart). Where legacy tables below still show integer IDs, treat UUID as authoritative.

## 1. Personal Data Fields Collected

### 1.1 Users Table

| Field | Type | Purpose | Sensitive |
|-------|------|---------|-----------|
| `id` | UUID | Internal user identifier | No |
| `email` | VARCHAR(255) | Authentication, account identification, communication | Yes |
| `password_hash` | VARCHAR(255) | Authentication (bcrypt-hashed, never stored in plaintext) | Yes |
| `name` | VARCHAR(255) | Display name | Yes |
| `first_name` | VARCHAR(100) | User profile personalisation | Yes |
| `last_name` | VARCHAR(100) | User profile personalisation | Yes |
| `category` | VARCHAR(50) | User type classification (e.g. `pet_guardian`) | No |
| `bio` | TEXT | User-provided biography | Yes |
| `photo_url` | TEXT | Profile photo URL/path | Yes |
| `locale` | VARCHAR(10) | Language preference (`en`, `fr`) | No |
| `created_at` | TIMESTAMPTZ | Account creation timestamp | No |
| `updated_at` | TIMESTAMPTZ | Last profile update timestamp | No |

### 1.2 Pets Table

| Field | Type | Purpose | Sensitive |
|-------|------|---------|-----------|
| `id` | VARCHAR(255) | Unique pet identifier (UUID) | No |
| `user_id` | INTEGER | Owner reference | No |
| `name` | VARCHAR(255) | Pet name | Yes |
| `species` | VARCHAR(100) | Pet species | No |
| `breed` | VARCHAR(255) | Pet breed | No |
| `age` | DOUBLE PRECISION | Pet age (legacy, calculated from DOB) | No |
| `date_of_birth` | DATE | Pet date of birth | No |
| `weight` | DOUBLE PRECISION | Current weight | No |
| `weight_reference_value` | DOUBLE PRECISION | D0: optional reference/target weight | No |
| `weight_reference_authority` | VARCHAR(50) | D0: `vet_target`, `guardian_reference`, `historical_baseline` | No |
| `weight_management_context` | VARCHAR(50) | D0: active weight management context | No |
| `gender` | VARCHAR(50) | Pet gender | No |
| `bio` | TEXT | Pet biography/notes | Yes |
| `insurance` | TEXT | Insurance information | Yes |
| `neutered_date` | DATE | Neutering date | No |
| `neuter_dismissed` | BOOLEAN | Whether neuter reminder is dismissed | No |
| `identification_status` | VARCHAR(16) | Microchip fact: `yes`, `no`, `unknown` | No |
| `neuter_status` | VARCHAR(16) | Neuter fact: `yes`, `no`, `unknown` | No |
| `identification_status_source` | VARCHAR(64) | Provenance for identification status | No |
| `neuter_status_source` | VARCHAR(64) | Provenance for neuter status | No |
| `identification_status_updated_at` | TIMESTAMPTZ | Last identification status change | No |
| `neuter_status_updated_at` | TIMESTAMPTZ | Last neuter status change | No |
| `chip_id` | VARCHAR(255) | Microchip identification number | Yes |
| `chip_dismissed` | BOOLEAN | Whether chip reminder is dismissed | No |
| `photo_path` | TEXT | Pet photo file path | No |
| `vet_id` | VARCHAR(255) | Associated veterinarian | No |
| `color_value` | BIGINT | UI colour assignment | No |
| `passed_away` | BOOLEAN | Memorial status | No |
| `organization_id` | INTEGER | Associated organisation | No |
| `created_at` | TIMESTAMPTZ | Record creation timestamp | No |
| `updated_at` | TIMESTAMPTZ | Last update timestamp | No |

### 1.3 Care schedule (physical `care_items` / `care_occurrences`; API/GDPR keys `health_*`)

Scheduled care items (medications, preventive care, vet visits, procedures) per pet. PostgreSQL stores rows in **`care_items`** and **`care_occurrences`** (migrations 107–108, [#2405](https://github.com/AgathaTrack/AgathaTrack/issues/2405)). HTTP paths, DTO field names, and GDPR export JSON keys remain **`health_entries`** / **`health_occurrences`**.

#### 1.3.1 Care items (`care_items`)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Entry identifier |
| `pet_id` | VARCHAR(255) | Associated pet |
| `type` | VARCHAR | Entry type (medication, preventive, vet_visit, procedure) |
| `frequency` | VARCHAR | Scheduling frequency |
| `frequency_interval` | INTEGER | Custom frequency interval |
| `repeat_end_date` | DATE | End date for recurring entries |
| `remind_days_before` | INTEGER | Reminder lead time |
| `health_issue_id` | INTEGER | Linked health issue |

#### 1.3.2 Care occurrences (`care_occurrences`)

| Field | Type | Purpose | Sensitive |
|-------|------|---------|-----------|
| `id` | UUID | Occurrence identifier | No |
| `health_entry_id` | UUID | Parent care item (wire name unchanged) | No |
| `scheduled_date` | DATE | Scheduled calendar day | No |
| `scheduled_time` | TIME | Optional time-of-day | No |
| `status` | VARCHAR | pending / completed / skipped / not_recorded | No |
| `completed_on` | DATE | Calendar day marked complete | No |
| `notes` | TEXT | User notes on completion | Yes |
| `performed_by_user_id` | UUID | User who performed care | No |
| `performed_by_snapshot` | JSONB | Name snapshot at completion | Yes |
| `marked_by_user_id` | UUID | User who recorded completion | No |
| `marked_by_snapshot` | JSONB | Name snapshot at mark time | Yes |
| `provider_contact_id` | UUID | Linked people contact | No |
| `provider_typed_name` | TEXT | Free-text provider name | Yes |
| `provider_contact_snapshot` | JSONB | Provider snapshot | Yes |

### 1.4 Health Issues (health_issues table)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | SERIAL | Issue identifier |
| `pet_id` | VARCHAR(255) | Associated pet |
| `title` | VARCHAR(255) | Issue title |
| `description` | TEXT | Issue description |
| `start_date` | DATE | Issue start date |
| `end_date` | DATE | Issue resolution date |

### 1.5 Health Event Photos (health_event_photos table)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | SERIAL | Photo identifier |
| `event_id` | VARCHAR(255) | Associated health event |
| `photo_path` | TEXT | File path to uploaded photo |
| `caption` | TEXT | User-provided caption |

### 1.6 Weight Entries (weight_entries table)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | SERIAL | Entry identifier |
| `pet_id` | VARCHAR(255) | Associated pet |
| `date` | DATE | Measurement date |
| `weight` | DOUBLE PRECISION | Weight value |
| `measurement_source` | VARCHAR(50) | D0: `guardian`, `clinic`, `device`, `imported` (per-entry; not inferred from pet context) |
| `notes` | TEXT | User notes |
| `health_occurrence_id` | UUID | Optional FK linking observation to a completed health occurrence (CP-2) |

### 1.6a Care Establishments (care_establishments table) — Care Progression CP-3

Historical transition record when a recurring care rhythm becomes Established (V1: weight monitoring only). Not a mutable current-state row; establishment is not revoked when linked weights are deleted.

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Establishment record identifier |
| `pet_id` | UUID | Associated pet |
| `care_family` | VARCHAR(50) | Care family (e.g. `weight_monitoring`) |
| `health_entry_id` | UUID | Recurring rhythm that became established (`UNIQUE` in V1) |
| `established_at` | TIMESTAMPTZ | When establishment transition was recorded |
| `policy_version` | VARCHAR(20) | Evaluator policy version at transition |
| `created_at` | TIMESTAMPTZ | Row creation timestamp |

### 1.6b Care Milestones (care_milestones table) — Care Progression CP-4

Durable milestone records for meaningful care progression events (V1: `weight_monitoring_established`, `first_care_established`). Idempotent via `dedupe_key` per pet.

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Milestone record identifier |
| `pet_id` | UUID | Associated pet |
| `milestone_type` | VARCHAR(50) | e.g. `weight_monitoring_established`, `first_care_established` |
| `care_family` | VARCHAR(50) | Care family when family-scoped (nullable for pet-level milestones) |
| `source_entity_id` | UUID | Source rhythm or entity (e.g. `health_entry_id` for weight) |
| `care_period_key` | VARCHAR(50) | Reserved for episode-keyed milestones (V1.1+) |
| `dedupe_key` | VARCHAR(100) | Server identity for idempotent create (`UNIQUE` per pet) |
| `achieved_at` | TIMESTAMPTZ | When milestone was achieved |
| `policy_version` | VARCHAR(20) | Milestone policy version at creation |
| `bundle_id` | UUID | Groups milestones presented as one combined moment |
| `created_at` | TIMESTAMPTZ | Row creation timestamp |

### 1.6c Care Milestone Presentations (care_milestone_presentations table) — Care Progression CP-4

Per-user presentation state — records when a prominent milestone card was rendered to a guardian.

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Presentation record identifier |
| `milestone_id` | UUID | Milestone that was presented (`UNIQUE` with `user_id`) |
| `user_id` | INTEGER | Guardian who was shown the moment |
| `shown_at` | TIMESTAMPTZ | When the card was acknowledged as rendered |

### 1.6d Care Safeguards (care_safeguards table) — Phase E

**GDPR export:** included in `GET /api/auth/me/export` for pets the user owns (`server/lib/gdprUserExport.js`).

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Safeguard identifier |
| `pet_id` | UUID | Associated pet |
| `safeguard_type` | VARCHAR(50) | e.g. `weight_trend_down` |
| `safeguard_key` | VARCHAR(100) | Dedupe key per pet |
| `status` | VARCHAR(30) | `active` or `dismissed` |
| `policy_version` | VARCHAR(20) | Evaluator version |
| `copy_key` | VARCHAR(100) | l10n key for guardian copy |
| `evidence_json` | JSONB | Facts-only evidence trace |
| `dismissed_at` | TIMESTAMPTZ | When guardian dismissed |

### 1.6g Vet visits (vet_visits, vet_visit_occurrence_links) — Agatha care journey PR-14

Structured vet visit records for a pet. Occurrence links associate care schedule instances with a visit; **completing a visit does not complete linked occurrences** (guardian completes each occurrence via CSM).

**vet_visits**

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Visit identifier |
| `pet_id` | UUID | Associated pet |
| `visited_on` | DATE | Calendar day of the visit (`YYYY-MM-DD` on wire) |
| `status` | VARCHAR(32) | `open` or `completed` |
| `completed_on` | DATE | Calendar day marked complete (required when `status = completed`) |
| `notes` | TEXT | Guardian notes |
| `created_by` | UUID | User who created the row (nullable) |
| `created_at` | TIMESTAMPTZ | Row creation timestamp |
| `updated_at` | TIMESTAMPTZ | Last update timestamp |

**vet_visit_occurrence_links**

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Link row identifier |
| `vet_visit_id` | UUID | Parent visit (`ON DELETE CASCADE`) |
| `health_occurrence_id` | UUID | Linked occurrence (`UNIQUE`; `ON DELETE CASCADE`) |
| `created_at` | TIMESTAMPTZ | Link creation timestamp |

### 1.6f Pet vaccination records (pet_vaccination_records table) — Agatha care journey PR-09

Structured vaccination history for welfare evaluators (PR-10+). **No** `vaccination_status_summary` on `pets`; list responses include a **computed** `summary` object.

| Field | Type | Purpose |
|-------|------|---------|
| `id` | VARCHAR(255) | Record identifier (UUID) |
| `pet_id` | VARCHAR(255) | Associated pet |
| `vaccine_name` | VARCHAR(255) | Guardian-entered label (e.g. Rabies, DHPP) |
| `administered_on` | DATE | Calendar day administered (`YYYY-MM-DD` on wire) |
| `record_source` | VARCHAR(32) | `user` or `imported` |
| `created_by` | UUID | User who created the row (nullable) |
| `created_at` | TIMESTAMPTZ | Row creation timestamp |
| `updated_at` | TIMESTAMPTZ | Last update timestamp |

### 1.6h Welfare suggestions (welfare_suggestions table) — Agatha care journey

**GDPR export:** included in `GET /api/auth/me/export` for pets the user owns (`server/lib/gdprUserExport.js`).

Pet-scoped welfare nudges (microchip, neuter, vaccination) separate from Phase C rhythm suggestions ([CARE-INTELLIGENCE-D-020](../docs/domains/pet_care/features/care-intelligence.md)).

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Row identifier |
| `pet_id` | UUID | Associated pet |
| `subject_key` | VARCHAR(100) | Welfare subject (e.g. `microchip_welfare`) |
| `dedupe_key` | VARCHAR(200) | Stable dedupe namespace (`UNIQUE` with `pet_id`) |
| `status` | VARCHAR(30) | Presentation / completion state |
| `primary_outcome` | VARCHAR(100) | Completion outcome when status is completed |
| `rationale_key` | VARCHAR(100) | l10n key for copy |
| `engine_version` | VARCHAR(20) | Evaluator version |
| `severity` | INTEGER | Ordering / emphasis (default 0) |
| `dismissed_until` | TIMESTAMPTZ | Cooldown for dismissed rows |
| `responded_at` | TIMESTAMPTZ | When the guardian responded |
| `created_at` | TIMESTAMPTZ | Row creation timestamp |
| `updated_at` | TIMESTAMPTZ | Last update timestamp |

### 1.6e Care Recommendations (care_recommendations table) — Phase C

**GDPR export:** included in `GET /api/auth/me/export` for pets the user owns (`server/lib/gdprUserExport.js`).

Pet-scoped care-intelligence state: server-authored care rhythm suggestions
("Suggested by Agatha"). Retained with the pet (`ON DELETE CASCADE`). A suggestion
alone never changes Care Status; accepting/adjusting creates a recurring
`health_entry` linked via `health_entry_id`. Unique per
`(pet_id, care_family, suggestion_key)`.

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Recommendation identifier |
| `pet_id` | UUID | Associated pet (`ON DELETE CASCADE`) |
| `care_family` | VARCHAR(50) | Care family (e.g. `weight_monitoring`) |
| `suggestion_key` | VARCHAR(100) | Catalogue key (e.g. `weight_monitoring_rhythm`) |
| `status` | VARCHAR(30) | `pending` / `accepted` / `adjusted` / `dismissed` / `not_relevant` |
| `engine_version` | VARCHAR(20) | Engine that produced the suggestion |
| `knowledge_version` | VARCHAR(20) | Knowledge base version |
| `suggested_name` | VARCHAR(255) | Suggested rhythm name |
| `suggested_frequency` | VARCHAR(30) | Cadence label (e.g. `monthly`) |
| `suggested_frequency_interval` | INTEGER | Cadence interval |
| `suggested_health_entry_type` | VARCHAR(30) | Health entry type if accepted |
| `rationale_key` | VARCHAR(100) | l10n key for the "Why?" rationale |
| `health_entry_id` | UUID | Linked rhythm once accepted/adjusted (`ON DELETE SET NULL`) |
| `responded_at` | TIMESTAMPTZ | When the guardian responded |
| `created_at` | TIMESTAMPTZ | Row creation time |
| `updated_at` | TIMESTAMPTZ | Last update time |

### 1.6i Planned intelligence tables (Care Intelligence V2 — not shipped in 01A)

Documented for GDPR/export planning only; **no migration in #3022**.

| Table | Purpose |
|-------|---------|
| `intelligence_feedback` | Per-user personal suppression / feedback on intelligence candidates (#3025) |
| `intelligence_evaluations` | Persisted evaluation snapshots per pet/family (#3024) |

### 1.7 Veterinarian Data (stored in shared_pets / pet data)

Veterinarian contact information stored includes: name, clinic, phone, email, address, and notes.

### 1.8 Notifications (notifications table)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | SERIAL | Notification identifier |
| `user_id` | INTEGER | Recipient user |
| `pet_id` | VARCHAR(255) | Related pet |
| `health_entry_id` | VARCHAR(255) | Related health entry |
| `organization_id` | INTEGER | Related organisation |
| `title` | VARCHAR(500) | Notification title |
| `message` | TEXT | Notification body |
| `type` | VARCHAR(50) | Notification type |
| `is_read` | BOOLEAN | Read status |

### 1.9 Notification Preferences (notification_preferences table)

| Field | Type | Purpose |
|-------|------|---------|
| `user_id` | INTEGER | User reference |
| `email_reminders_enabled` | BOOLEAN | Email reminder opt-in |
| `reminder_days_before` | INTEGER | Default reminder lead time |
| `notify_completed` | BOOLEAN | Completion notification preference |
| `muted_pet_ids` | TEXT | Comma-separated list of muted pet IDs |

### 1.10 Sharing & Access (pet_access table)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | SERIAL | Access record identifier |
| `pet_id` | VARCHAR(255) | Shared pet |
| `user_id` | INTEGER | User with access |
| `role` | VARCHAR(20) | Access role (guardian, shared, pending_shared) |
| `invited_by` | INTEGER | Inviting user |
| `share_code` | VARCHAR(12) | Unique share link code |
| `target_organization_id` | INTEGER | Target organisation for shared pet |
| `hidden` | BOOLEAN | Whether shared pet is hidden from view |

### 1.11 Organisations (organizations table)

| Field | Type | Purpose |
|-------|------|---------|
| `id` | SERIAL | Organisation identifier |
| `name` | VARCHAR(255) | Organisation name |
| `type` | VARCHAR(50) | Organisation type (professional, charity) |
| `email` | VARCHAR(255) | Contact email |
| `phone` | VARCHAR(100) | Contact phone |
| `address` | TEXT | Physical address |
| `website` | VARCHAR(255) | Website URL |
| `bio` | TEXT | Organisation description |
| `photo_url` | TEXT | Logo/photo URL |
| `created_by` | INTEGER | Creator user ID |

### 1.12 Organisation Members (organization_users table)

| Field | Type | Purpose |
|-------|------|---------|
| `organization_id` | INTEGER | Organisation reference |
| `user_id` | INTEGER | Member user reference |
| `role` | VARCHAR(20) | Role (admin, super_user, member, pending_member, pending_super_user) |
| `invited_by` | INTEGER | Inviting user |
| `invite_code` | VARCHAR(20) | Invitation code |
| `invite_expires_at` | TIMESTAMPTZ | Invitation expiry |

### 1.13 Archived Pets (archived_pets table)

| Field | Type | Purpose |
|-------|------|---------|
| `organization_id` | INTEGER | Source organisation |
| `user_id` | INTEGER | Source user |
| `pet_id` | VARCHAR(255) | Original pet ID |
| `pet_name` | VARCHAR(255) | Pet name at time of archival |
| `species` | VARCHAR(100) | Species at time of archival |
| `pdf_data` | TEXT | Archived PDF report data |
| `transfer_type` | VARCHAR(50) | Type of transfer |
| `transferred_to_user_id` | INTEGER | Recipient user |
| `transferred_to_org_id` | INTEGER | Recipient organisation |
| `notes` | TEXT | Transfer notes |

### 1.14 Family Events (family_events table)

| Field | Type | Purpose |
|-------|------|---------|
| `pet_id` | VARCHAR(255) | Associated pet |
| `organization_id` | INTEGER | Associated organisation |
| `assigned_to_user_id` | INTEGER | Assigned caretaker |
| `from_date` | DATE | Event start date |
| `to_date` | DATE | Event end date |
| `notes` | TEXT | Event notes |
| `created_by` | INTEGER | Creator user |

### 1.15 Authentication Tokens

| Table | Fields | Purpose |
|-------|--------|---------|
| `refresh_tokens` | `user_id`, `token`, `expires_at` | JWT refresh token storage |
| `password_reset_tokens` | `user_id`, `code`, `expires_at`, `used` | Password reset flow |

### 1.16 Local Storage (Client-Side)

| Key | Purpose |
|-----|---------|
| SharedPreferences: pet data cache | Offline access to pet profiles |
| SharedPreferences: locale | Language preference |
| SharedPreferences: consent state | Cookie/consent banner preferences |

---

## 2. SDKs and Libraries Used

### 2.1 Server-Side (Node.js)

| Package | Version | Purpose | Data Access |
|---------|---------|---------|-------------|
| `pg` | (see `server/package.json`) | PostgreSQL database driver | Full database access |
| `jsonwebtoken` | (see `server/package.json`) | JWT token creation and verification | User identity claims |
| `bcrypt` | (see `server/package.json`) | Password hashing | Password hashes only |

### 2.2 Client-Side (Flutter)

| Package | Version | Purpose | Data Access |
|---------|---------|---------|-------------|
| `flutter_riverpod` | ^2.6.1 | State management | In-memory state only |
| `go_router` | ^14.8.1 | Navigation/routing | No data access |
| `shared_preferences` | ^2.3.4 | Local key-value storage | Local device storage |
| `image_picker` | ^1.1.2 | Photo selection from device | Device camera/gallery |
| `http` | ^1.6.0 | HTTP client for API calls | API request/response data |
| `intl` | ^0.20.2 | Internationalisation and date formatting | Locale data |
| `fl_chart` | ^0.69.2 | Chart rendering (weight tracking) | In-memory chart data |
| `pdf` | ^3.11.2 | PDF document generation | Pet report data |
| `printing` | ^5.13.4 | PDF printing/sharing | Generated PDF documents |
| `web` | ^1.1.0 | Web platform interop | Browser APIs |
| `purchases_flutter` | (see `flutter_app/pubspec.yaml`) | RevenueCat subscription SDK | Subscription/entitlement status |
| `purchases_ui_flutter` | (see `flutter_app/pubspec.yaml`) | RevenueCat paywall UI | Subscription UI |
| `posthog_flutter` | (see `flutter_app/pubspec.yaml`) | PostHog analytics (consent-gated) | Usage events when consented |
| `uuid` | ^4.5.1 | UUID generation | No personal data |
| `cupertino_icons` | ^1.0.8 | iOS-style icons | No data access |

---

## 3. Data Flow

```
┌─────────────────┐         HTTPS/REST API          ┌──────────────────┐
│                 │  ──────────────────────────────► │                  │
│  Flutter Web    │  JSON requests with JWT auth     │  Node.js API     │
│  Client         │  ◄────────────────────────────── │  Server          │
│                 │  JSON responses                  │                  │
└────────┬────────┘                                  └────────┬─────────┘
         │                                                    │
         │ Local Storage                                      │ SQL Queries
         ▼                                                    ▼
┌─────────────────┐                                  ┌──────────────────┐
│ SharedPreferences│                                  │   PostgreSQL     │
│ (device-local)  │                                  │   Database       │
└─────────────────┘                                  └──────────────────┘

         │                                                    │
         │                                                    │ File Storage
         │                                                    ▼
         │                                           ┌──────────────────┐
         │                                           │  /uploads/       │
         │                                           │  (server disk)   │
         └───────────────────────────────────────────►└──────────────────┘
                    Photo uploads via multipart POST
```

### 3.1 Authentication Flow
1. User submits email + password via HTTPS POST
2. Server hashes password with bcrypt, stores in `users` table
3. Server returns JWT access token (30 min) + refresh token (30 days)
4. Client stores tokens in memory, sends access token in `Authorization` header
5. Refresh tokens stored in `refresh_tokens` table with expiry

### 3.2 Data Storage Flow
1. Client sends JSON payloads to REST API endpoints
2. Server validates JWT, extracts `user_id` from token claims
3. Server executes parameterised SQL queries against PostgreSQL
4. Uploaded files (photos) stored on server filesystem under `/uploads/`
5. Client caches pet data locally via SharedPreferences

### 3.3 Photo Upload Flow
1. User selects photo via `image_picker` (camera or gallery)
2. Client sends multipart POST to `/api/health-entries/:id/photos` or similar
3. Server stores file in `/uploads/health/<event_id>/` directory
4. Server records file path in `health_event_photos` table
5. Client accesses photos via `/uploads/` static file serving

---

## 4. Third-Party Data Sharing

### 4.1 RevenueCat (Subscription Management)

| Aspect | Detail |
|--------|--------|
| **SDK** | `purchases_flutter` (version in `flutter_app/pubspec.yaml`) |
| **Data Shared** | Pseudonymous AgathaTrack account identifier (UUID) when the app calls `Purchases.logIn` with the signed-in account id; RevenueCat may also hold an anonymous SDK customer before login. Purchase transactions and entitlement status. |
| **Purpose** | In-app subscription management and entitlement verification |
| **Legal Basis** | Contractual necessity (Art. 6(1)(b) GDPR) |
| **Data Location** | RevenueCat servers (US, with EU data processing) |
| **Privacy Policy** | https://www.revenuecat.com/privacy |
| **DPA Available** | Unverified — no signed DPA on file in this repository |

### 4.2 PostHog (Product Analytics, Consent-Gated)

| Aspect | Detail |
|--------|--------|
| **SDK** | `posthog_flutter`; web builds may inject EU PostHog snippet when configured |
| **Data Shared** | Usage events; optional session replay when enabled and consented |
| **Purpose** | Product analytics and UX improvement |
| **Legal Basis** | Consent (Art. 6(1)(a) GDPR) |
| **Data Location** | PostHog Cloud EU (`eu.i.posthog.com`) when configured |
| **Privacy Policy** | https://posthog.com/privacy |

### 4.3 GitHub (Support Issue Workflow)

| Aspect | Detail |
|--------|--------|
| **Integration** | Support outbox creates issues in a **private** repository when `SUPPORT_GITHUB_REPO` is configured |
| **Data Shared** | Support reference, category, title, user-submitted description/bug fields, allowlisted technical context |
| **Purpose** | Customer support workflow for Agatha Track |
| **Legal Basis** | Legitimate interest / contractual support (per privacy notice) |
| **Processor** | GitHub (Microsoft) |
| **Retention / deletion** | Server retention sweep (12 months tickets); erasure triggers redaction; org owner deletes `redacted` issues within seven days (operational runbook) |

### 4.4 Other Third Parties (Not Integrated)

The application does **not** integrate advertising networks, social login providers (Google/Apple/Facebook sign-in), or third-party crash reporting SDKs. In-app notifications are server-delivered; photos are stored on Agatha Track infrastructure unless otherwise stated above.

---

## 5. Data Categories Summary

| Category | Examples | Storage | Retention |
|----------|----------|---------|-----------|
| **Account Data** | Email, name, password hash | PostgreSQL | Until account deletion |
| **Profile Data** | First/last name, bio, photo, category | PostgreSQL + filesystem | Until account deletion |
| **Pet Data** | Pet name, species, breed, DOB, chip ID, insurance | PostgreSQL | Until pet or account deletion |
| **Health Data** | Medications, vet visits, procedures, health issues | PostgreSQL | Until entry or account deletion |
| **Weight Data** | Weight measurements and dates | PostgreSQL | Until entry or account deletion |
| **Photo Data** | Health event photos, profile photos | Server filesystem | Until entry or account deletion |
| **Veterinarian Data** | Vet name, clinic, contact details | PostgreSQL | Until vet or account deletion |
| **Notification Data** | Reminders, alerts, system messages | PostgreSQL | Until read/dismissed or account deletion |
| **Organisation Data** | Org name, contact, membership | PostgreSQL | Until org deletion or membership removal |
| **Sharing Data** | Access grants, share codes | PostgreSQL | Until access revoked or account deletion |
| **Authentication Tokens** | JWT access/refresh tokens | PostgreSQL + memory | 30 min (access) / 30 days (refresh) |
| **Subscription Data** | Purchase status, entitlements | RevenueCat (third-party) | Per RevenueCat retention policy |
| **Local Preferences** | Locale, consent state, cached data | SharedPreferences (device) | Until app uninstall or manual clear |

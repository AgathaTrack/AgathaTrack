---
title: Support intake operations runbook
owner: Documentation Team
audience: both
status: active
last_updated: 2026-12-30
tags: [ops, customer_support, support-intake]
---

# Support intake operations runbook

Operator guide for **Phase 1** private support intake. Canonical product rules: [support-ticketing.md](/docs/domains/customer_support/features/support-ticketing.md). **Never store secret values in this file** — names only.

## Repositories and board

| Item | Value |
|------|--------|
| Support issues repo | **AgathaTrack/AgathaTrackPrivate** (private; support requests only) |
| Engineering repo | **AgathaTrack/AgathaTrack** (public; no user text from support) |
| Support board | [ATSupport](https://github.com/orgs/AgathaTrack/projects/1) (org project) |
| Issue feed | Built-in auto-add: repo AgathaTrackPrivate, filter `is:issue` — **confirmed**. No `actions/add-to-project` workflow and no board PAT unless auto-add later fails (record risk first). |
| Pawpet engineering board | [Pawpet](https://github.com/orgs/AgathaTrack/projects/2) — engineering issues only; support issues must not appear there |

## Server environment (names only)

| Variable | UAT | Production |
|----------|-----|------------|
| `SUPPORT_GITHUB_REPO` | `AgathaTrack/AgathaTrackPrivate` | Same slug |
| `SUPPORT_GITHUB_TOKEN` | Fine-grained PAT name: `agathatrack-support-uat` | `agathatrack-support-prod` |
| `SUPPORT_REPLY_TO` | `support@agathatrack.com` (set before receipt smoke tests) | Same |
| `APP_ENV` | `uat` → issue field Environment **UAT** | `production` → Environment **Prod** |

Tokens are **fine-grained PATs** on the **AgathaTrack** org:

| Permission | Resource | Why |
|------------|----------|-----|
| Issues — Read and write | Repository **AgathaTrackPrivate** only | Create and edit support issues; add `redacted` on erasure |
| Issues — Read | Organization **AgathaTrack** | Resolve org **issue types** (Support Bug, Support Question) on create |
| Issue fields — Read | Organization **AgathaTrack** | Resolve field ids (Support Category, Environment, Source, Website or App) by name |
| Issue fields — Read and write | Organization **AgathaTrack** | Set classification fields on create, through `issue_field_values` (R-023 worker) |

They **cannot delete issues** (redaction replaces content; an org admin deletes manually per D-014). Repository-only Issues scope without org Issue fields (and issue-type) access is insufficient for R-023 — provisioning must include the org rows above.

Do not use `NODE_ENV` as the production/uat signal — use `APP_ENV` for the Environment field. Any other value leaves Environment empty.

If the create response does not confirm the requested classification, the worker reads the issue back. If the classification still cannot be confirmed, the worker records the issue number on the ticket and fails the row without an automatic retry (SUPPORT-TICKETING-R-023). See Failure states below.

Local dev / tests: leave `SUPPORT_GITHUB_REPO` empty so GitHub outbox rows stay `disabled`.

## Enablement and ownership

| Environment | Decision | Verified state |
|-------------|----------|----------------|
| UAT | On, synthetic tickets only | Not recorded |
| Production | Hold until the [support lifecycle test](#support-lifecycle-test) passes in UAT | Not recorded |

If production is already on, do not unset `SUPPORT_GITHUB_REPO` to apply the hold: waiting create rows become `disabled` and do not recover, and redactions cannot run. Check [failed redactions](#failed-redactions-code-behaviour) and ask the operational owner.

**Operational owner:** not named yet. **Backup (org admin):** not named yet. The owner covers token expiry and rotation, blocked and failed rows, repository access reviews, and deleting redacted issues within 7 days.

Check which settings are present, without showing values, on the host from the backend folder:

```bash
node --input-type=module -e "import { loadBackendEnv } from './scripts/lib/loadBackendEnv.js'; loadBackendEnv(); for (const k of ['SUPPORT_GITHUB_REPO', 'SUPPORT_GITHUB_TOKEN', 'SUPPORT_REPLY_TO', 'APP_ENV']) console.log(k, process.env[k] ? 'set' : 'not set');"
```

This reads the shell environment and the backend `.env`. If the hosting panel injects settings into the running process instead, check their names there.

## ATSupport board columns

| Column | Meaning | Moved by |
|--------|---------|----------|
| New | New issue from auto-add | Automatic |
| Triaged | Read; correct issue type or Support Category if needed; set Priority | Operator |
| Waiting on user | Emailed for more information | Operator |
| In Progress | Handled directly or engineering link filled | Operator |
| Engineering done | Linked AgathaTrack issue closed or fix deployed; user not told yet | Operator (later phase may automate) |
| Done | User told by email; issue closed | Automatic on close |

## Issue type and fields (form submit)

Each form submit creates one private issue in AgathaTrackPrivate with the org issue type and issue fields in the table below (SUPPORT-TICKETING-R-023). The worker sends `type` and `issue_field_values` in the create request, reads the issue back if the response does not match, and applies no `category:*`, `env:*` or `source:*` labels. Field names and option values come from the AgathaTrack org catalog, resolved by name.

Two kinds of evidence are kept apart here:

- **Code behaviour** is what the repository implements. It is checked by mocked Jest tests (`cd server && npm run test:unit -- --runTestsByPath test/support/outbox.test.js`), not by a live GitHub call.
- **Environment evidence** is what an operator has seen in UAT or production. None is recorded yet. See [Environment evidence](#environment-evidence-pending).

Environment is set only when `APP_ENV` is `uat` (UAT) or `production` (Prod). For any other value the Environment field is omitted and the issue is still created.

| Form category | Issue type | Support Category | Source | Website or App | Environment |
| --- | --- | --- | --- | --- | --- |
| bug | Support Bug | empty | form | Website | UAT or Prod from `APP_ENV` |
| suggestion | Support Question | Suggestion | form | Website | same |
| account | Support Question | Account | form | Website | same |
| billing | Support Question | Billing | form | Website | same |

Support Category options also include **Other**. Source options also include **email** and **other**. Website or App also includes **App**. The form worker does not set those. App is for a later native client. Priority, Effort, Start date, and Target date stay empty for the worker. Issue types Task, Bug, and Feature are not used for intake.

The only label the worker adds is `redacted`, on erasure. Do not create `category:*`, `env:*`, or `source:*` labels for this flow.

### Failure states (code behaviour)

The following table describes failure and gating states for create-issue rows and their recovery behaviour. Successful (`sent`) rows are not listed. Recovery is automatic only where the table says so.

| Row state | When it happens | What the worker does | Recovery |
| --- | --- | --- | --- |
| `disabled` | `SUPPORT_GITHUB_REPO` is unset (local dev and tests) | No GitHub call. Pending, failed and blocked create rows are set to `disabled`. | Not automatic. The worker does not return `disabled` rows to `pending`, even after the variable is set. Recovering them needs an operator decision that this runbook does not define. |
| `blocked` (repo) | Repo metadata cannot be read, or the repo is not private. Checked on each worker run (cached for 60 seconds) and again immediately before every create | No issue creation request is sent. The reason is stored as `last_error`. | Automatic. A later check that sees a private repo returns `blocked` rows to `pending`. |
| `blocked` (catalog) | Org issue types or issue fields cannot be read, or a required type, field or option is missing | No issue creation request is sent. The reason is stored as `last_error`. | Automatic. A later successful catalog read returns rows blocked for an `issue …` reason to `pending`. |
| `failed` (retryable) | Create returns 5xx, 429 or a network error, or a success response with no numeric issue number (`github create missing issue number`) | Row is retried with backoff up to the attempt limit. | Automatic until the limit. |
| `failed` (terminal, no issue) | Create returns another 4xx, such as 401, 403 or 422 | Row fails with no retry. No issue number is stored. | Operator reviews `last_error`. No automatic retry. |
| `failed` (classification missing) | Create succeeded, but readback still lacks the requested type or a requested field | The issue number is stored on the ticket. Row fails with `github issue missing classification` and no retry. | Manual. Correct the type or fields on the GitHub issue by hand. SUPPORT-TICKETING-R-013 lets staff correct the issue type and Support Category afterwards. Do not re-submit the form or requeue the row: the ticket already holds the issue number, so the worker refuses a second create (`github issue already recorded`). |

### Failed redactions (code behaviour)

Redaction rows (`github_issue_delete`) are never abandoned. Every failure logs `support redaction failed; will retry` with the outbox id, issue number, attempt count and reason, and is retried at most 24 hours apart. They do not appear in the staff queue, because the ticket is already deleted. List the outstanding ones on the host, from the backend folder:

```bash
echo "SELECT id, github_issue_number, attempts, next_attempt_at, last_error, created_at FROM support_outbox WHERE kind = 'github_issue_delete' AND status <> 'sent' ORDER BY created_at;" | node scripts/ops/sql_readonly.js
```

An empty list means every redaction is done. Otherwise fix the cause shown in `last_error` (usually the token) and wait for the next retry. Do not unset `SUPPORT_GITHUB_REPO`, or point it at another repository, while rows are outstanding: rows store only an issue number.

Failed redactions share the worker's batches with receipts and new issues. A large backlog can delay those (about 20 minutes for 200 failing rows) but does not block them, because each failed row is rescheduled behind work already due.

### Environment evidence (pending)

No UAT or production evidence is recorded for the items below. Do not mark them done from the mocked tests above.

- The rotated `agathatrack-support-uat` token can set issue types and issue fields. The canonical doc lists this as open: [support-ticketing.md § Still open](/docs/domains/customer_support/features/support-ticketing.md#still-open).
- A synthetic form submit in UAT creates an issue with the expected type, Support Category, Environment, Source and Website or App, and with no `category:*`, `env:*` or `source:*` label.
- The Environment value on a real issue matches `APP_ENV` in that environment.

Record evidence in the checklist below as a date, a test issue number and an operator. Never record a token value.

## Support lifecycle test

Run by a person with host and org-admin access, in UAT first. Use synthetic accounts and text only.

1. Confirm AgathaTrackPrivate is private, and review every person, bot and token with access.
2. **Submit tickets** using either path; record which path in the checklist below.
   - **Two accounts:** eight tickets total (one per category from each account). Intake rate-limits at **3 submissions per hour per account** — submit three categories from each account, wait for the hourly reset (at least 61 minutes, or until new submissions no longer return HTTP 429), then submit the fourth category from each account.
   - **Four accounts:** two tickets per account so every category is filed twice without waiting. Use accounts 1–2 for the UAT retry exercise in step 6; use accounts 3–4 only for successful redaction in step 5 unless you also erase them in step 7.
3. On each issue check the type, Support Category, Environment, Source and Website or App against [Issue type and fields](#issue-type-and-fields-form-submit). Confirm there are no `category:*`, `env:*` or `source:*` labels, and no sender email, user id, IP address or screenshot.
4. Confirm a non-staff account gets 403 from `GET /api/support/staff/tickets`.
5. Erase **account 1** (and **accounts 3 and 4** when you used the four-account path). Confirm the title and body of every issue those accounts created become `[removed]` and the `redacted` label is present.
6. UAT only: replace the support token with an invalid value and restart the backend. Erase **account 2**. Confirm the log shows `support redaction failed; will retry` and the row is listed under [Failed redactions](#failed-redactions-code-behaviour). Restore the token, restart, and confirm the row completes at its next retry.
7. An org admin deletes **every** redacted issue from this test within 7 days. Confirm they are gone.

In production, skip step 6. Erase every synthetic account from step 2 in step 5 (both accounts, or all four).

| Environment | Date | Operator | Issue numbers | Result |
|-------------|------|----------|---------------|--------|
| UAT | | | | Not run |
| Production | | | | Not run |

Never record a token value.

## Saved views

| View | Filter / intent |
|------|-----------------|
| Triage | Status New or Triaged |
| Waiting on user | Column Waiting on user |
| Handed to engineering | **Engineering issue** project field is set |
| Redacted: delete | `label:redacted` — delete these issues within 7 days |
| From email | Source is **email** |

## Engineering issue template (AgathaTrack)

Create manually in **AgathaTrack/AgathaTrack** when handing work to engineering. Copy into `.github/ISSUE_TEMPLATE/` is **out of plan scope** — paste from here until a separate PR adds the file.

**Title:** `Support ref AT-XXXXXXXX — <short technical title>`

**Body:**

```markdown
## Support reference

AT-XXXXXXXX (category: <bug|suggestion|account|billing>)

## Technical summary

<!-- Operator or agent: sanitised reproduction and impact only. No reporter name, email, screenshots, or verbatim user narrative. -->

## Links

- Private support issue: **do not paste URL or body** — use the AT- reference only in AgathaTrack.
- Engineering issue URL: fill the **Engineering issue** field on the ATSupport card after creation.

## Acceptance

<!-- What “done” means for engineering. -->
```

After creation, put the AgathaTrack issue URL in the card's **Engineering issue** field on ATSupport.

## Redacted issues (D-014)

When retention or account erasure runs, the worker replaces the GitHub issue title and body with `[removed]` and adds `label:redacted`.

1. Open the **Redacted: delete** saved view.
2. **Delete each redacted issue within 7 days** (org owner or repo admin on **AgathaTrackPrivate**; support API tokens cannot delete).
3. Deletion removes issue comments and edit history — required to finish erasure on GitHub.

Until you delete the issue, original text may remain in GitHub edit history.

**Agent comments** on a support issue may contain personal data. They are removed **only when you delete the redacted issue**, not when the issue is merely redacted.

## Hand-created email issues

Email that bypasses the web form: create an issue in AgathaTrackPrivate. Set Source to **email**. Choose issue type Support Bug or Support Question. When the type is Support Question, set Support Category. Do not rely on a `source:email` label.

- No Postgres ticket row — retention is manual on a 12-month clock.
- Erasure requests for these issues: handle manually (redact + delete per D-014).
- Board auto-add still applies.

## Staff access

Grant `users.is_support_staff` only via:

```bash
cd server && node scripts/support_staff.js grant --email <account>
cd server && node scripts/support_staff.js revoke --email <account>
```

Run after the Phase 3 migration on each environment. Staff read tickets at `/staff/support` (no menu entry).

## Prerequisites checklist (operator)

- [ ] AgathaTrackPrivate private; issue types Support Bug and Support Question; fields Support Category, Environment, Source, Website or App; label `redacted` only for erasure
- [ ] ATSupport columns and workflows (item added → New; item closed → Done)
- [ ] Engineering issue text field and saved views above
- [ ] Tokens `agathatrack-support-uat` / `agathatrack-support-prod` set in each backend's own environment on its host (never in this file; no deploy workflow passes `SUPPORT_*` to the server) with org issue types + issue fields permissions per table above. UAT proof for the rotated token is not recorded (see Environment evidence).
- [ ] Synthetic UAT smoke, pending (see Environment evidence): a synthetic form submit creates an issue with the expected type and fields, and no `category:*` labels
- [ ] `pawpet-bot` collaborator on AgathaTrackPrivate
- [ ] Watching AgathaTrackPrivate issues
- [ ] Mailboxes: `support@`, `legal@`, `partnerships@` (plus existing `contact@`)
- [ ] Smoke test: manual issue → New; close → Done; pawpet board unchanged; delete test issue

## Related debt (GitHub issues)

Track implementation gaps opened during plan phase 1:

- Screenshot re-encoding / metadata stripping (`sharp`) — [#2301](https://github.com/AgathaTrack/AgathaTrack/issues/2301).

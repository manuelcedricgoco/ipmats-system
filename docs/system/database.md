# Database

> **Update (30 November 2026, migrations 033–036, all applied):** `033` adds the trigger `projects_no_delete` (projects are never deleted) and drops `project_deletion_requests`; `034` removes contractor accounts (the profile columns `contractor_id`, `requested_contractor_id`, `requested_contractor_license`, the "…: contractor read" policies and `private.contractor_company()`; sign-up accepts only `dpwh_personnel` and `auditor`; CHECK `profiles_no_contractor_role`); `035` adds `project_phases.points` (whole points, 0 to the weight; CHECKs `project_phases_whole_weight` and `project_phases_points_range`; trigger `project_phases_points` keeps `accomplishment` = points × 100 ÷ weight), `progress_updates.phase_changes` and `progress_photos.phase_id`, and stores overall progress as Σ points; `036` drops `phase_activities` and `progress_updates.activity_snapshot`. Where the sections below still describe deletion requests, contractor accounts or sub-activities, those parts are historical. **28 tables** remain in `public` before the pending materials migration.

> **Migration status (30 November 2026):** `042_phase_material_quantities.sql` is already applied to the live Supabase database and must not be rerun or edited. It adds phase material plans and dated usage entries. `043_receipt_material_itemization.sql` is the next migration: it adds receipt itemization and private site-photo evidence, plus an 8-argument RPC overload while preserving the 042 RPC. Apply 043 before deploying the updated finance/materials API and client. There are **30 public tables after 042** and **32 after 043**. Verify that 041 is also applied before deploying to another database.


The database is PostgreSQL 17, hosted by Supabase (project **IPMATS**). This page was written from the live
database on 22 November 2026, not only from the migration files, and updated on 25 November 2026 for migrations
019 and 020. The PACC parts (migrations 023–026) and the project deletion requests (027), all applied 27 November 2026, are written from the migration files, as are the contractor accounts (028, applied 27 November 2026; 029, applied 28 November 2026) and the progress rules (030: sub-activities, reference photos, verified 100%; applied 28 November 2026 at the merge of PR #16, immediately before its API was deployed), and finance liquidation (031: receipts of disbursements and expenses; additive, applied 28 November 2026, before its merge), and bidding (032: bidding rounds, bids and the award; additive, applied 28 November 2026, before its merge).
Where the two differ, the live schema wins.

- What each table is used for in the app: [features.md](features.md)
- Who may read or change each table: [roles-and-permissions.md](roles-and-permissions.md)

## Overview

- **32 tables** in the `public` schema after migration 043 (including phase materials, receipt items and site-photo metadata), plus one helper table in the `private` schema.
- **2 views** that join projects with their place, office, contractor and totals.
- **7 enum types** and several text columns limited by `CHECK` rules.
- **9 private storage buckets** after migration 043 for files (photos, evidence, documents, profile photos, citizen report proof, PACC case documents, progress report reference photos, finance receipts and phase material site photos).
- Row Level Security (RLS) is **on for every table**. All policies only allow reading. Every insert, update and
  delete is done by the Node.js API with the service-role key, after the API has checked the user's role.
- **Callable functions**, `public.award_bidding_round` (032), `public.reorder_financial_records` (041) and the service-role-only `public.record_phase_material_entry` (042, 7 arguments; 043 adds an 8-argument overload for atomic photo metadata).

## Entity-relationship diagram

The diagram shows the business entities only. The "who did it" links to `profiles` (created by, uploaded by,
reviewed by…) are listed in [Foreign keys](#foreign-keys-and-what-they-mean) instead, so the diagram stays readable.

```mermaid
erDiagram
  MUNICIPALITIES ||--o{ BARANGAYS : "has"
  MUNICIPALITIES ||--o{ PROJECTS : "location of"
  BARANGAYS |o--o{ PROJECTS : "location of"
  AGENCIES ||--o{ PROJECTS : "implements"
  AGENCIES |o--o{ PROFILES : "employs"
  CONTRACTORS |o--o{ PROJECTS : "builds"
  CONTRACTORS |o--o{ PROFILES : "represented by (029)"
  PROJECTS ||--o{ PROJECT_PHASES : "divided into"
  PROJECT_PHASES ||--o{ PHASE_ACTIVITIES : "split into (030)"
  PROJECTS ||--o{ PROGRESS_UPDATES : "reported in"
  PROGRESS_UPDATES ||--o{ PROGRESS_PHOTOS : "shown by (030)"
  PROJECTS ||--o{ COMPLETION_VERIFICATIONS : "verified in (030)"
  PROJECTS ||--o{ FINANCIAL_RECORDS : "paid through"
  FINANCIAL_RECORDS ||--o{ FINANCE_RECEIPTS : "liquidated by (031)"
  PROJECTS ||--o{ BIDDING_ROUNDS : "bid out in (032)"
  BIDDING_ROUNDS ||--o{ BIDS : "receives (032)"
  CONTRACTORS ||--o{ BIDS : "bids in (032)"
  BIDDING_ROUNDS |o--o| BIDS : "awarded to (032)"
  PROJECTS ||--o{ SITE_IMAGES : "photographed in"
  PROJECTS ||--o{ PROJECT_DOCUMENTS : "documented by"
  PROJECTS ||--o{ FLAG_HISTORY : "evaluated in"
  PROJECTS ||--o{ FLAG_REVIEWS : "reviewed in"
  PROJECTS ||--o{ AUDIT_FINDINGS : "audited in"
  PROJECTS |o--o{ ACTIVITY_LOGS : "mentioned in"
  PROJECTS |o--o{ PROJECT_DELETION_REQUESTS : "deletion asked in"
  PROJECT_PHASES |o--o{ FINANCIAL_RECORDS : "allocated to"
  PROJECT_PHASES |o--o{ SITE_IMAGES : "photo of"
  PROJECT_PHASES |o--o{ PROJECT_DOCUMENTS : "document of"
  PROJECT_PHASES |o--o{ AUDIT_FINDINGS : "finding about"
  PROFILES ||--o{ FLAG_REVIEWS : "auditor decides"
  PROFILES ||--o{ AUDIT_FINDINGS : "auditor records"
  PROFILES |o--o{ AUDIT_FINDINGS : "assigned to"
  PROFILES |o--o{ ACTIVITY_LOGS : "actor"
  PROJECTS ||--o{ CITIZEN_REPORTS : "reported by the public"
  CITIZEN_REPORTS ||--o{ CITIZEN_REPORT_FILES : "proof"
  PROJECTS ||--o{ PACC_CASES : "investigated in"
  CONTRACTORS |o--o{ PACC_CASES : "respondent in"
  PACC_CASES |o--o{ CITIZEN_REPORTS : "covers"
  PACC_CASES ||--o{ PACC_CASE_NOTES : "noted in"
  PACC_CASES ||--o{ PACC_CASE_DOCUMENTS : "documented by"
  PROJECTS |o--o{ PACC_ACTIVITY : "mentioned in"
  PROFILES |o--o{ PACC_ACTIVITY : "actor"
```

`SYSTEM_SETTINGS` has no relationship to other tables except `updated_by → profiles`.

## Tables

Notation: **Null** = whether the column may be empty. "—" in Default means no default.
`timestamptz` = date and time with time zone. `jsonb` = structured data (JSON).

### municipalities
The 11 municipalities of Occidental Mindoro. A fixed lookup list, loaded by the seed.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | smallint | no | — | Primary key |
| name | text | no | — | Municipality name (unique) |
| is_capital | boolean | no | false | True for the provincial capital |
| latitude | numeric | no | — | Centre point, used to pre-fill a project's location |
| longitude | numeric | no | — | Centre point |
| created_at | timestamptz | no | now() | When the row was added |

### barangays
Barangays of each municipality. A lookup list.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | integer | no | — | Primary key |
| municipality_id | smallint | no | — | Municipality it belongs to. Name is unique within a municipality |
| name | text | no | — | Barangay name |
| latitude | numeric | yes | — | Centre point, if known |
| longitude | numeric | yes | — | Centre point, if known |
| created_at | timestamptz | no | now() | When the row was added |

### agencies
Implementing offices ("Offices & Agencies" in the app), for example a District Engineering Office.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | smallint | no | — | Primary key |
| code | text | no | — | Short code, e.g. `DPWH-OMDEO` (unique) |
| name | text | no | — | Full office name |
| office_type | text | no | — | `district_engineering_office`, `field_office` or `other` |
| address | text | yes | — | Office address |
| created_at | timestamptz | no | now() | When the row was added |
| updated_at | timestamptz | no | now() | Last change (set by a trigger) |
| is_active | boolean | no | true | False = suspended: not offered for new projects; existing links stay |

### profiles
One row per user account. Linked one-to-one to the Supabase Auth user (`auth.users`).

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | — | Same id as the Auth user. Deleting the Auth user deletes the profile |
| email | text | no | — | Sign-in email |
| full_name | text | no | `''` | Display name |
| role | user_role | yes | — | Staff role, `pacc` or `contractor` (029). **Empty until the account is approved** |
| agency_id | smallint | yes | — | Office the person works for |
| position | text | yes | — | Job title |
| is_active | boolean | no | true | False = deactivated or suspended; the API refuses every request |
| requested_role | user_role | yes | — | Role asked for at registration (`dpwh_personnel`, `auditor` or, 029, `contractor` only) |
| approval_status | text | no | `'approved'` | `pending`, `approved` or `rejected`. Self-registered accounts get `pending` or `rejected` from the sign-up trigger, not this default |
| requested_at | timestamptz | yes | — | When the access request was made |
| reviewed_by | uuid | yes | — | Administrator who approved or declined |
| reviewed_at | timestamptz | yes | — | When it was reviewed |
| review_note | text | yes | — | Reason given when declining |
| avatar_path | text | yes | — | Profile photo file in the `avatars` bucket |
| created_at | timestamptz | no | now() | When the account was created |
| updated_at | timestamptz | no | now() | Last change (trigger) |
| suspended_at | timestamptz | yes | — | When the account was suspended |
| suspended_by | uuid | yes | — | Administrator who suspended it |
| suspension_reason | text | yes | — | Required reason, 5–500 characters |
| contractor_id | uuid | yes | — | The contractor company a `contractor` account represents (029). Required for that role; empty for every other role. One company can have several accounts |
| requested_contractor_id | uuid | yes | — | Company chosen at registration by a "Contractor representative" (029; must exist, else the request is declined by the sign-up trigger). The Admin confirms or corrects it on approval |
| requested_contractor_license | text | yes | — | PCAB licence number typed at registration, at most 50 characters (029). User Management shows whether it matches the company's licence (ignoring case and spaces) |

Rules: a role can only be set when `approval_status = 'approved'` (`profiles_role_requires_approval`). A `contractor` account must have a company (`profiles_contractor_has_company`: `role is distinct from 'contractor' or contractor_id is not null`, 029).

### contractors
Construction contractors and their PCAB licence.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| name | text | no | — | Company name (unique) |
| pcab_license_no | text | yes | — | PCAB licence number (unique) |
| classification | text | yes | — | PCAB classification |
| address | text | yes | — | Business address |
| contact_person | text | yes | — | Contact person |
| contact_number | text | yes | — | Phone number |
| email | text | yes | — | Email |
| is_active | boolean | no | true | False = suspended / inactive |
| created_by | uuid | yes | — | Who added it |
| created_at | timestamptz | no | now() | When it was added |
| updated_at | timestamptz | no | now() | Last change (trigger) |

### projects
The infrastructure projects: the centre of the system.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_code | text | no | — | Project ID, e.g. `26OM0332`. **Assigned by the database** on insert and cannot be changed |
| name | text | no | — | Project title |
| description | text | yes | — | Scope of work |
| project_type | project_type | no | — | Road, bridge, flood control… |
| agency_id | smallint | no | — | Implementing office |
| contractor_id | uuid | yes | — | Contractor; empty = not yet awarded |
| contract_ref_no | text | yes | — | Contract reference number (staff only) |
| municipality_id | smallint | no | — | Municipality |
| barangay_id | integer | yes | — | Barangay |
| latitude | numeric | no | — | Site location; must be 12.0–14.05 |
| longitude | numeric | no | — | Site location; must be 119.85–121.3 |
| approved_budget | numeric | no | — | Approved Budget for the Contract (ABC), ≥ 0 |
| contract_amount | numeric | yes | — | Awarded contract amount, ≥ 0 |
| notice_to_proceed | date | yes | — | Notice to Proceed (NTP) date = start of works |
| duration_days | integer | yes | — | Contract duration in calendar days, > 0 |
| target_completion_date | date | yes | — | NTP + duration (computed by the API if not given); not before the NTP |
| actual_completion_date | date | yes | — | Date the works finished; not before the NTP |
| fund_source | text | yes | — | Source of funds (staff only) |
| status | project_status | no | `'not_started'` | Lifecycle status, set automatically (see [workflows](workflows.md#project-lifecycle)) |
| created_by | uuid | yes | — | Who registered it |
| updated_by | uuid | yes | — | Who changed it last |
| created_at | timestamptz | no | now() | When it was registered |
| updated_at | timestamptz | no | now() | Last change (trigger; a change to only the PACC status columns does not count, 027) |
| overall_progress | numeric | no | 0 | Physical progress 0–100 % (weighted phase accomplishment), as stored and shown: **at most 99 %** until `completion_verified_at` is set (030; the API caps every write, and 030 capped the existing rows) |
| completion_status | completion_status | no | `'not_completed'` | Completed only when every completion requirement is met |
| planned_progress | numeric | no | 0 | Where the schedule says the project should be today, 0–100 % |
| auto_flag | flag_color | yes | — | Latest automatic flag |
| auto_flag_reasons | jsonb | no | `'[]'` | The reasons behind the automatic flag |
| auto_flag_evaluated_at | timestamptz | yes | — | When the automatic check last ran |
| current_flag | flag_color | yes | — | The flag users see: automatic, or the auditor's decision |
| flag_review_status | flag_review_status | no | `'pending'` | Whether an auditor confirmed or overrode the current flag |
| reviewed_flag | flag_color | yes | — | The auditor's last decision. The flag shown never drops below it automatically |
| public_flag | flag_color | yes | generated | Flag shown on the public portal: `current_flag` when `flag_review_status` is `confirmed` or `overridden`, otherwise null ("Under review"). Generated by the database (021); the only flag column anon may read |
| audit_status | audit_status | no | `'not_audited'` | Audit progress of the project |
| pacc_public_status | text | yes | — | PACC case status shown on the public portal: `under_investigation` or `case_filed` when the project's non-closed case has "show to public" on, otherwise null. Kept by a trigger on `pacc_cases` (024), never written directly; anon may read it |
| completed_at | timestamptz | yes | — | When the project last became Completed (030). Set by the API's automatic evaluation when the status becomes `completed`, cleared when it leaves. A completion verification counts only when it was made after it. 030 set it to the migration time for projects already Completed. No anon grant |
| completion_verified_at | timestamptz | yes | — | When both the Auditor and PACC had verified the completion (030). Until set, a Completed project shows at most 99 % ("Completed – awaiting verification"); once set, 100 % ("Completed – verified") and its progress reports, phase plan and 360° photos are locked (API). Cleared with `completed_at` if the project leaves Completed. anon may read it (the public label) |

### project_phases
Construction phases of a project (weights of one project total 100 %).

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| sequence_no | smallint | no | — | Order, > 0, unique per project |
| name | text | no | — | Phase name, at least 2 characters |
| weight | numeric | no | — | Share of the whole project, > 0 and ≤ 100 |
| planned_start | date | yes | — | Planned start |
| planned_end | date | yes | — | Planned end, not before the planned start |
| actual_start | date | yes | — | Actual start |
| actual_end | date | yes | — | Actual end; only allowed at 100 % accomplishment |
| accomplishment | numeric | no | 0 | Percent done, 0–100. With sub-activities (030) it is their weighted accomplishment, kept by the API (it cannot be set directly) |
| remarks | text | yes | — | Notes |
| created_at | timestamptz | no | now() | — |
| updated_at | timestamptz | no | now() | Last change (trigger) |

### phase_materials (042)
Planned quantity of a named, specified material for one construction phase. Units are stored as supplied (for example `pcs`, `kg`, `m`, `bags`); repeated identical material/specification/unit rows in one phase are refused.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| phase_id | uuid | no | — | Phase; deletion is restricted to preserve quantity history |
| name | text | no | — | Material name, 2–100 characters |
| specification | text | no | `''` | Optional item detail, at most 120 characters |
| unit | text | no | — | Unit, 1–24 characters |
| planned_quantity | numeric(14,3) | no | — | Target quantity, greater than zero |
| created_by | uuid | yes | — | Personnel who added the material (set null if account is removed) |
| created_at | timestamptz | no | now() | When it was planned |

### phase_material_entries (042)
Append-only dated installed/used quantity history. Positive usage entries add to the total; signed adjustments require a reason and cannot make the total negative. Only the `created_by` attribution may be set to null when a profile is deleted. Staff can read; only the service-role API can write.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| material_id | uuid | no | — | Planned phase material; deletion is restricted |
| entry_date | date | no | — | Date of the quantity update |
| entry_type | text | no | — | `usage` or `adjustment` |
| quantity_delta | numeric(14,3) | no | — | Signed change; non-zero |
| note | text | yes | — | Optional usage note; adjustment reason 5–500 characters |
| created_by | uuid | yes | — | Personnel who recorded it (set null if account is removed) |
| created_at | timestamptz | no | now() | When it was recorded |

### finance_receipt_items (043)
Purchased material lines attached to an individual finance receipt and an existing phase material plan. The database enforces that both belong to the same project and calculates each line total. The Auditor still reviews the parent receipt; the line subtotal difference is a warning, not an automatic decision. Staff can read these rows; they are not included in the public liquidation response.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| receipt_id | uuid | no | — | Finance receipt; cascades when that receipt is deleted |
| phase_material_id | uuid | no | — | Planned material; deletion is restricted |
| purchase_quantity | numeric(14,3) | no | — | Purchased amount, greater than zero |
| unit_price | numeric(15,4) | no | — | Price per unit, greater than zero |
| line_total | numeric(25,2) | no | generated | Rounded purchase quantity × unit price |
| created_at | timestamptz | no | now() | When the item was recorded |

### phase_material_photos (043)
Private site-photo metadata for a dated installed/used quantity entry. The associated image file is in the private `phase-material-photos` bucket; staff see short-lived signed links. Up to three photos may be attached to one entry.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| entry_id | uuid | no | — | Dated quantity entry; cascades with the entry |
| project_id | uuid | no | — | Project used for the private storage path |
| storage_path | text | no | — | Unique private-bucket object path; never sent to the client |
| size_bytes | integer | no | — | Image size |
| uploaded_by | uuid | yes | — | Personnel who uploaded it (set null if account is removed) |
| created_at | timestamptz | no | now() | When it was uploaded |

### phase_activities
Sub-activities of a construction phase (030), defined by DPWH Personnel in the phase plan. The weights of
one phase total 100 (± 0.01, checked by the API); the phase's accomplishment is then
Σ(weight × accomplishment) ÷ 100, to 2 decimals. A phase without sub-activities keeps its own %.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| phase_id | uuid | no | — | Phase (deleted with it) |
| project_id | uuid | no | — | Project (deleted with it) |
| sequence_no | smallint | no | — | Order within the phase, unique per phase (`phase_activities_sequence_unique`) |
| name | text | no | — | 2–120 characters; different names within a phase (API) |
| weight | numeric | no | — | Share of the phase, > 0 and ≤ 100 |
| accomplishment | numeric | no | 0 | Percent done, 0–100 (set by progress reports) |
| created_at | timestamptz | no | now() | — |
| updated_at | timestamptz | no | now() | Last change (trigger) |

### progress_updates
History of progress reports. One row each time personnel submit an update.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| report_date | date | no | — | "As of" date of the report |
| overall_progress | numeric | no | — | Overall progress after this report, 0–100 |
| phase_snapshot | jsonb | no | `'[]'` | Every phase's accomplishment at that moment |
| activity_snapshot | jsonb | no | `'[]'` | Every sub-activity's accomplishment at that moment (030): `[{ activity_id, phase_id, sequence_no, name, weight, accomplishment }]` |
| description | text | yes | — | What was done (030), at most 2000 characters. The API requires 10–2000 characters on every new report; reports from before 030 have NULL |
| remarks | text | yes | — | Explanation from the reporter |
| submitted_by | uuid | yes | — | Who submitted it |
| created_at | timestamptz | no | now() | When it was saved |

### progress_photos
Reference photos of a progress report (030): 1–5 per new report (API), JPEG, PNG or WebP, at most 10 MB each,
stored as uploaded in the private `progress-photos` bucket.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| progress_update_id | uuid | no | — | Report (deleted with it) |
| project_id | uuid | no | — | Project (deleted with it) |
| storage_path | text | no | — | `<project_id>/<progress_update_id>/<uuid>.<ext>` in `progress-photos`, unique |
| size_bytes | integer | no | — | File size, > 0 |
| uploaded_by | uuid | yes | — | Who uploaded it (set null) |
| created_at | timestamptz | no | now() | — |

### completion_verifications
Every Auditor and PACC decision on a project's completion (030). Append-only (`prevent_modification`).

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project (deleted with it) |
| verifier_role | text | no | — | `auditor` or `pacc` |
| decision | text | no | — | `verified`, or `not_yet` (then `note` of at least 5 characters is required, CHECK `completion_verifications_not_yet_note`) |
| note | text | yes | — | Reason, at most 500 characters |
| verified_by | uuid | yes | — | The auditor who decided (set null). Always NULL on a PACC row |
| verifier_name | text | yes | — | The auditor's name, copied so the history stays readable. Always `PACC` on a PACC row: the project's contractor (possibly the investigated party) reads this history, so no PACC member is named here; the member is recorded in `pacc_activity` only (CHECK `completion_verifications_pacc_anonymous`) |
| created_at | timestamptz | no | now() | When it was decided |

A decision counts only when it was made after `projects.completed_at`. The current decision of each side is
its latest counting one; when both are `verified` and the project has no open PACC case, the API sets
`projects.completion_verified_at` and the overall progress becomes 100 %. With an open case the decision is
recorded and the project is verified when the case is closed.

### financial_records
Money events of a project.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| record_type | text | no | — | `variation_order`, `obligation`, `disbursement` or `expense` |
| amount | numeric | no | — | Never 0. Only a variation order may be negative |
| reference_no | text | yes | — | Voucher or document number |
| record_date | date | no | — | Date of the transaction |
| description | text | yes | — | Notes |
| created_by | uuid | yes | — | Who recorded it |
| created_at | timestamptz | no | now() | When it was recorded |
| phase_id | uuid | yes | — | Construction phase it belongs to (optional) |
| display_order | integer | no | 0 | Project-wide position in the financial records list (041); new records are placed first |

### finance_receipts
Receipts that show where a disbursement or expense went (031). One record can have several. Files are stored as
uploaded in the private `finance-receipts` bucket (PDF, JPEG, PNG or WebP, at most 15 MB; the API checks the actual
bytes). Uploaded by DPWH Personnel (any project) or the project's contractor (own company's projects); accepted or
returned by the Auditor. Only **accepted** receipts count as liquidated and only they are shown to the public
(through the API).

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| financial_record_id | uuid | no | — | The disbursement or expense (deleted with it) |
| project_id | uuid | no | — | Project (deleted with it); must be the record's project (trigger) |
| storage_path | text | no | — | `<project_id>/<financial_record_id>/<uuid>.<ext>` in `finance-receipts`, unique. Never sent to the client |
| file_name | text | no | — | Original file name, 1–200 characters (never shown to the public) |
| mime_type | text | no | — | `application/pdf`, `image/jpeg`, `image/png` or `image/webp`, from the file's bytes |
| size_bytes | integer | no | — | File size, > 0 |
| amount | numeric(15,2) | no | — | Amount on the receipt, > 0 |
| receipt_date | date | no | — | Date on the receipt (the API refuses a future date) |
| description | text | yes | — | What was bought or paid, at most 500 characters |
| status | text | no | `'submitted'` | `submitted`, `accepted` or `returned` |
| review_note | text | yes | — | The Auditor's reason, at most 500 characters; at least 5 (trimmed) when `returned` (CHECK `finance_receipts_returned_note`) |
| reviewed_by | uuid | yes | — | The Auditor who decided (set null) |
| reviewed_at | timestamptz | yes | — | When decided; set exactly when the status is not `submitted` (CHECK `finance_receipts_reviewed_at`) |
| uploaded_by | uuid | yes | — | Who uploaded it (set null) |
| uploaded_by_role | text | yes | — | `dpwh_personnel` or `contractor` |
| created_at, updated_at | timestamptz | no | now() | `updated_at` kept by `set_updated_at` |

A record's liquidated amount is the sum of its accepted receipts, shown capped at the record amount (the excess is
reported as "over-liquidated by"). The project's unliquidated amount is (disbursed + expenses) − liquidated, never
below 0. These are computed by the API (`server/src/services/liquidation.js`), not stored.

### bidding_rounds
Rounds of bidding of a project's contract (032). A project registered "Not yet awarded" (no contractor) is bid out
in rounds 1, 2, …; a failed round (failure of bidding) is followed by a new one, and every round stays on record.
Status: `open` → `evaluated` → `awarded`, or `failed` (from open or evaluated). Awarded and failed rounds are
**final** (trigger `bidding_rounds_guard`). Recorded by DPWH Personnel through the API.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project (deleted with it); never changes |
| round_no | integer | no | — | 1, 2, …, unique per project (`bidding_rounds_project_round_no`); never changes |
| status | text | no | `'open'` | `open`, `evaluated`, `awarded` or `failed`. At most one `open`/`evaluated` round per project (partial unique index `bidding_rounds_one_active_per_project`) and at most one `awarded` round (`bidding_rounds_one_awarded_per_project`) |
| opening_date | date | no | — | Date of the opening of bids; editable while open |
| abc | numeric(15,2) | no | — | Approved Budget for the Contract: the project's `approved_budget` when the round was opened (snapshot, ≥ 0); never changes |
| notes | text | yes | — | Staff notes, at most 1000 characters; editable while open; never public |
| failure_reason | text | yes | — | Why bidding failed, at most 500 characters; at least 5 (trimmed) when `failed` (CHECK `bidding_rounds_failed_reason`), only on a failed round |
| awarded_bid_id | uuid | yes | — | The winning bid (set null, only when everything is deleted); only on an awarded round |
| awarded_at | timestamptz | yes | — | Set exactly when `awarded` (CHECK `bidding_rounds_awarded_at`) |
| awarded_by | uuid | yes | — | Who awarded (set null) |
| created_by | uuid | yes | — | Who opened the round (set null) |
| created_at, updated_at | timestamptz | no | now() | `updated_at` kept by `set_updated_at` |

### bids
Bids of registered contractors (picked from `contractors`) in a bidding round (032), one per contractor per round
(`bids_one_per_contractor`). Rank is not stored: the API ranks the passed bids by amount (lowest = 1, equal amounts
share a rank; `server/src/services/bidding.js`).

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| round_id | uuid | no | — | The round (deleted with it); never changes |
| project_id | uuid | no | — | The round's project (trigger), for RLS; never changes |
| contractor_id | uuid | no | — | The bidder (restrict: a contractor with bids cannot be deleted); never changes |
| amount | numeric(15,2) | no | — | Bid amount, > 0; changes only while the round is open |
| eligibility | text | no | `'pending'` | `pending`, `passed` or `failed`. A bid above the round's ABC cannot be `passed`; an evaluated round's bids stay `passed` or `failed` |
| eligibility_note | text | yes | — | At most 500 characters; at least 5 (trimmed) when `failed` (CHECK `bids_failed_note`) |
| created_by | uuid | yes | — | Who recorded it (set null) |
| created_at, updated_at | timestamptz | no | now() | `updated_at` kept by `set_updated_at` |

The award (`award_bidding_round`) goes only to the **unique lowest passed bid** of an **evaluated** round, at most the
ABC and the project's current approved budget, of an active contractor, and only while the project has **no
contractor**. In the same transaction it sets the round `awarded` and the project's `contractor_id` and
`contract_amount` (the winning amount). After an award the API refuses to change the project's contractor or contract
amount (409 "The contractor and contract amount were set by the bidding award."), and so does the trigger
`projects_award_lock`; contract changes go through variation orders.

### site_images
360° (and regular) site photos. The files are in the private `panoramas` bucket.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| phase_id | uuid | yes | — | Phase shown in the photo |
| storage_path | text | no | — | File location in the bucket (unique) |
| file_hash | text | no | — | SHA-256 of the uploaded file, used to detect reused photos |
| phash | text | yes | — | 64-bit difference hash (16 hex characters), used to detect near-duplicate photos |
| mime_type | text | no | `'image/jpeg'` | File type |
| size_bytes | bigint | yes | — | Stored file size |
| width | integer | yes | — | Pixels |
| height | integer | yes | — | Pixels |
| caption | text | yes | — | Caption |
| latitude | numeric | yes | — | Where the photo was taken |
| longitude | numeric | yes | — | Where the photo was taken |
| gps_source | text | no | `'none'` | `exif` (from the file), `manual` (typed) or `none` |
| captured_at | timestamptz | yes | — | Capture time from the file |
| inspection_date | date | no | — | Site inspection date |
| is_final | boolean | no | false | True = final "as-built" photo (needed for completion) |
| validation | jsonb | no | `'{}'` | Results of the GPS, time and reuse checks |
| uploaded_by | uuid | yes | — | Who uploaded it |
| created_at | timestamptz | no | now() | When it was uploaded |
| is_public | boolean | no | true | Shown on the public portal. Always true since 022 (photos are public on upload) |
| public_reviewed_by | uuid | yes | — | Auditor or Admin who approved or hid it under the old approval step (before 022) |
| public_reviewed_at | timestamptz | yes | — | When (before 022) |

### project_documents
Supporting documents of a project. The files are in the private `project-documents` bucket.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| phase_id | uuid | yes | — | Phase (optional) |
| title | text | no | — | 3–200 characters |
| doc_type | text | no | — | See [lookup values](#text-columns-with-a-fixed-list-of-values) |
| description | text | yes | — | Up to 2000 characters |
| document_date | date | yes | — | Date on the document |
| storage_path | text | no | — | File location (unique) |
| file_name | text | no | — | Original file name |
| mime_type | text | no | — | File type |
| size_bytes | integer | no | — | Size, > 0 |
| uploaded_by | uuid | yes | — | Who uploaded it |
| created_at | timestamptz | no | now() | When |

### system_settings
Configuration values. The live database has one row: `flag_rules`, the thresholds of the automatic flags.
A second key, `report_signatories` (`{ checked_by: { name, title }, approved_by: { name, title } }`, the Checked by /
Approved by of the PDF reports), is created by the API the first time the Admin saves it (upsert, no migration);
until then the API reads it as empty names and titles.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| key | text | no | — | Primary key, e.g. `flag_rules` |
| value | jsonb | no | — | The settings |
| description | text | yes | — | What the setting is |
| updated_at | timestamptz | no | now() | Last change (trigger) |
| updated_by | uuid | yes | — | Administrator who changed it |

Current `flag_rules` values: slippage Green up to 5 %, Yellow up to 15 %; photo older than 30 days; photo GPS
more than 500 m (Yellow) or 2000 m (Red) from the site; payments 10 % (Yellow) or 25 % (Red) ahead of the work;
completion lateness tolerance 0 days; photo date tolerance 7 days.

### flag_history
Every automatic evaluation and every auditor decision. **Append-only**: a trigger refuses updates and deletes.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| source | text | no | — | `auto` or `auditor` |
| trigger_event | text | no | — | What caused it, e.g. `progress_update`, `daily_check`, `review_override` |
| flag | flag_color | no | — | Resulting flag |
| completion_status | completion_status | no | — | At that moment |
| project_status | project_status | no | — | At that moment |
| reasons | jsonb | no | `'[]'` | Reasons found |
| metrics | jsonb | no | `'{}'` | Numbers used (progress, slippage, amounts…) |
| created_by | uuid | yes | — | Person who triggered it; empty for the scheduled check |
| created_at | timestamptz | no | now() | When |

### flag_reviews
An auditor confirms or overrides a project's automatic flag. **Append-only.**

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| decision | text | no | — | `confirm` or `override` |
| auto_flag | flag_color | no | — | Automatic flag at the time |
| final_flag | flag_color | no | — | Flag decided. Must equal `auto_flag` for confirm and differ for override |
| reason | text | no | — | At least 10 characters |
| evidence_path | text | yes | — | Evidence file in `audit-evidence`. **Required for an override** |
| auditor_id | uuid | no | — | Who decided |
| created_at | timestamptz | no | now() | When |

### audit_findings
Audit findings and their corrective actions.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | no | — | Project |
| phase_id | uuid | yes | — | Phase concerned |
| title | text | no | — | At least 5 characters |
| description | text | no | — | At least 10 characters |
| severity | text | no | `'medium'` | `low`, `medium`, `high` or `critical` |
| recommendation | text | yes | — | Auditor's recommendation |
| corrective_action | text | yes | — | What is being done about it |
| action_status | text | no | `'open'` | `open`, `in_progress`, `resolved` or `closed` |
| due_date | date | yes | — | Deadline for the corrective action |
| evidence_path | text | yes | — | Evidence file in `audit-evidence` |
| auditor_id | uuid | no | — | Auditor who recorded it |
| created_at | timestamptz | no | now() | — |
| updated_at | timestamptz | no | now() | Last change (trigger) |
| is_public | boolean | no | false | Marked for disclosure (see [features: not yet implemented](features.md#not-yet-implemented)) |
| published_by | uuid | yes | — | Who changed the disclosure |
| published_at | timestamptz | yes | — | When |
| assigned_to | uuid | yes | — | DPWH personnel responsible for the corrective action |
| assigned_at | timestamptz | yes | — | When it was assigned |
| action_updated_by | uuid | yes | — | Who last reported on the action |
| action_updated_at | timestamptz | yes | — | When |

### activity_logs
Who did what, and when. **Append-only.** Name and role are copied in, so an entry stays readable later.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| actor_id | uuid | yes | — | Person; empty for automatic system jobs |
| actor_name | text | yes | — | Name at that time ("System" for jobs) |
| actor_role | text | yes | — | Role at that time (`system` for jobs) |
| action | text | no | — | `area.verb`, e.g. `project.create`, `flag.override` |
| entity_type | text | no | — | Kind of record, e.g. `project`, `user` |
| entity_id | text | yes | — | Id of that record |
| project_id | uuid | yes | — | Related project |
| summary | text | no | — | One readable sentence, 3–500 characters |
| details | jsonb | no | `'{}'` | Extra facts (changed fields, amounts…) |
| created_at | timestamptz | no | now() | When |

### project_pacc_status
The status of a project's non-closed PACC case, **whether or not** PACC shows it to the public (029). It replaces the
column `projects.pacc_case_status` of 027, which is dropped: contractor accounts can read their own projects' rows,
and they are the investigated party, so the status had to leave `projects`. Readable only by staff and PACC (RLS);
anon has no grant. One row per project with such a case; kept by `private.sync_pacc_public_status()`, never written
directly. Shown to staff as `v_project_summary.pacc_case_status`.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| project_id | uuid | no | — | Primary key; the project (deleted with it) |
| case_status | text | no | — | `under_investigation` or `case_filed` |

### project_deletion_requests
DPWH Personnel's requests to delete a project, approved or declined by the System Administrator (027). An approval is
valid for 7 days, can be used once, and only by the Personnel account that asked (checked by the API). At most one
**open** request (`pending`, or `approved` and not yet used or expired) per project: partial unique index
`project_deletion_requests_one_open_per_project`. The request keeps the project code and name and stays when the
project is deleted. Readable by staff; written only by the API.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | yes | — | The project; empty once the project is deleted |
| project_code | text | no | — | Project ID when the request was made (snapshot) |
| project_name | text | no | — | Project name when the request was made (snapshot) |
| requested_by | uuid | yes | — | DPWH Personnel account that asked |
| reason | text | no | — | Why, 10–500 characters |
| status | text | no | `'pending'` | `pending`, `approved`, `declined`, `cancelled` (by the requester, or when the Admin deletes the project directly), `used` (the project was deleted with it) or `expired` (approval ran out unused) |
| decided_by | uuid | yes | — | Administrator who approved or declined |
| decided_at | timestamptz | yes | — | When |
| decision_note | text | yes | — | Administrator's note, up to 500 characters |
| approval_expires_at | timestamptz | yes | — | Set on approval: 7 days later |
| used_at | timestamptz | yes | — | When the approval was used to delete the project |
| created_at | timestamptz | no | now() | When the request was made |
| updated_at | timestamptz | no | now() | Last change |

### citizen_reports
Anonymous problem reports ("Magsumbong") from the public portal (024). **Readable only by PACC.** No account, IP,
device or exact time is stored: there is **no `timestamptz` column**, only the submission date. A report survives a
project delete: `project_id` becomes empty and the project code and name stay.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | yes | — | Project the report is about; empty once the project is deleted |
| project_code | text | no | — | Project ID at submission (snapshot taken by the API) |
| project_name | text | no | — | Project title at submission (snapshot) |
| category | text | no | — | See [lookup values](#text-columns-with-a-fixed-list-of-values) |
| description | text | no | — | 20–2000 characters |
| status | text | no | `'received'` | `received`, `under_review` or `closed` |
| outcome | text | yes | — | `valid`, `invalid` or `duplicate`; only on a closed report |
| case_id | uuid | yes | — | PACC case the report is attached to. Closing that case closes the report (trigger, 025) |
| tracking_hash | text | no | — | HMAC-SHA256 (64 hex characters) of the tracking code; the code itself is never stored (unique) |
| submitted_on | date | no | — | Submission date (Asia/Manila), never the time |

### citizen_report_files
Proof photos of a citizen report, re-encoded by the API without metadata. The files are in the private
`citizen-reports` bucket. **Readable only by PACC.** No original file name and no time are stored.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| report_id | uuid | no | — | Report |
| storage_path | text | no | — | `<report_id>/<uuid>.jpg` in the bucket (unique) |
| size_bytes | integer | no | — | Stored file size, > 0 |

### pacc_cases
Cases PACC records on a project (024). **Readable only by PACC.** A project has at most one non-closed case
(`under_investigation` or `case_filed`): a partial unique index refuses a second one. A case survives a project
delete: `project_id` becomes empty and the project code and name stay.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| project_id | uuid | yes | — | Project under investigation; empty once the project is deleted |
| project_code | text | no | — | Project ID when the case was opened (snapshot taken by the API) |
| project_name | text | no | — | Project title when the case was opened (snapshot) |
| contractor_id | uuid | yes | — | Contractor named as respondent; empty once the contractor is deleted |
| contractor_name | text | yes | — | Contractor's name, up to 300 characters (snapshot set by the API when the case is opened or its contractor changed; kept when the contractor is deleted; 026) |
| other_respondents | text | yes | — | Officials or others named as respondents, up to 1000 characters |
| charges | text | no | — | Charges / allegations, 10–4000 characters |
| status | text | no | `'under_investigation'` | `under_investigation`, `case_filed`, `resolved` or `dismissed` |
| show_public | boolean | no | false | True = the status (only) is shown on the public portal while the case is open |
| opened_by | uuid | yes | — | PACC member who opened it |
| created_at | timestamptz | no | now() | When it was opened |
| updated_at | timestamptz | no | now() | Last change (trigger) |
| closed_at | timestamptz | yes | — | When it was resolved or dismissed |

### pacc_case_notes
Notes on a case. **Append-only.** **Readable only by PACC.**

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| case_id | uuid | no | — | Case |
| body | text | no | — | 1–4000 characters |
| author_id | uuid | no | — | PACC member who wrote it |
| created_at | timestamptz | no | now() | When |

### pacc_case_documents
Documents of a case. The files are in the private `pacc-case-documents` bucket. **Readable only by PACC.**

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| case_id | uuid | no | — | Case |
| title | text | no | — | 3–200 characters |
| storage_path | text | no | — | File location (unique) |
| file_name | text | no | — | File name |
| mime_type | text | no | — | File type |
| size_bytes | integer | no | — | Size, > 0 |
| uploaded_by | uuid | yes | — | Who uploaded it |
| created_at | timestamptz | no | now() | When |

### pacc_activity
PACC's own activity log: who in PACC did what, and when. **Append-only.** **Readable only by PACC.** PACC actions
are never written to `activity_logs`, which Admins and Auditors can read.

| Column | Type | Null | Default | Description |
|---|---|---|---|---|
| id | uuid | no | gen_random_uuid() | Primary key |
| actor_id | uuid | yes | — | PACC member; empty for entries written by the system |
| actor_name | text | yes | — | Name at that time ("System" when the API writes `project.deleted`: a project with a non-closed case was deleted, 027) |
| action | text | no | — | `area.verb`, e.g. `case.create` |
| entity_type | text | no | — | Kind of record, e.g. `case`, `report` |
| entity_id | text | yes | — | Id of that record |
| project_id | uuid | yes | — | Related project |
| summary | text | no | — | One readable sentence, 3–500 characters |
| details | jsonb | no | `'{}'` | Extra facts |
| created_at | timestamptz | no | now() | When |

### private.project_code_counters
A hidden helper table, not reachable through the API. It keeps the last Project ID number used per year, so
two projects saved at the same moment never get the same ID. Created by migration 008.

## Views

Both views use `security_invoker`, so the reader's own permissions (RLS) apply.

| View | Read by | What it adds |
|---|---|---|
| `v_project_summary` | Staff (authenticated) | Every project column plus names of its municipality, barangay, office and contractor; phase count; variation orders, revised contract amount, totals obligated / disbursed / spent, remaining balance and financial progress (computed live from `financial_records`); photo count and latest inspection date; `pacc_case_status` (027; since 029 taken from `project_pacc_status`, so it is empty for a contractor account); then `completed_at` and `completion_verified_at` (030, the last columns) |
| `v_public_projects` | Public visitors (anon) | Only public columns: code, name, description, type, status, contract amount, dates, location, progress, place / office / contractor names, and the count and latest date of **public** photos, and `public_flag` (the flag only after auditor review, 021), and `pacc_public_status` (a PACC case status PACC chose to show, 024), and `completion_verified_at` (030, the last column: a Completed project is "Completed – verified" when set, otherwise "Completed – awaiting verification" at 99 %). No budget, automatic flag or reasons, finance totals or internal references |

## Foreign keys and what they mean

"On delete" says what happens to this row when the row it points to is deleted.

| From | To | On delete | Meaning |
|---|---|---|---|
| barangays.municipality_id | municipalities | restrict | A barangay is inside one municipality |
| projects.municipality_id | municipalities | restrict | The project's municipality; a municipality in use cannot be deleted |
| projects.barangay_id | barangays | set null | The project's barangay |
| projects.agency_id | agencies | restrict | The implementing office; an office in use cannot be deleted |
| projects.contractor_id | contractors | set null | The contractor building it |
| profiles.id | auth.users | cascade | Every account has one profile |
| profiles.agency_id | agencies | set null | The office a staff member works for |
| profiles.contractor_id | contractors | restrict | The company a contractor account represents (029); a company with accounts cannot be deleted (the API answers 409 first) |
| profiles.requested_contractor_id | contractors | set null | The company asked for at registration (029) |
| project_phases.project_id | projects | cascade | Phases belong to one project |
| phase_materials.phase_id | project_phases | restrict | A phase with planned materials cannot be removed (042), preserving its material history |
| phase_material_entries.material_id | phase_materials | restrict | Material entries cannot be removed (042), preserving the append-only quantity history |
| finance_receipt_items.receipt_id | finance_receipts | cascade | Material lines are removed with their receipt (043) |
| finance_receipt_items.phase_material_id | phase_materials | restrict | A phase material with receipt items cannot be removed (043) |
| phase_material_photos.entry_id | phase_material_entries | cascade | Photo metadata is removed with its quantity entry (043) |
| phase_material_photos.project_id | projects | cascade | Photo metadata belongs to the project (043) |
| progress_updates.project_id | projects | cascade | Reports belong to one project |
| financial_records.project_id | projects | cascade | Records belong to one project |
| financial_records.phase_id | project_phases | set null | Optional phase allocation |
| site_images.project_id | projects | cascade | Photos belong to one project |
| site_images.phase_id | project_phases | set null | Phase shown in the photo |
| project_documents.project_id | projects | cascade | Documents belong to one project |
| project_documents.phase_id | project_phases | set null | Phase of the document |
| flag_history.project_id | projects | cascade | History of one project |
| flag_reviews.project_id | projects | cascade | Reviews of one project |
| audit_findings.project_id | projects | cascade | Findings on one project |
| audit_findings.phase_id | project_phases | set null | Phase the finding is about |
| activity_logs.project_id | projects | set null | The log entry stays when the project is deleted |
| citizen_reports.project_id | projects | set null | The report stays (with the project code and name) when the project is deleted |
| citizen_reports.case_id | pacc_cases | set null | The case a report is attached to |
| citizen_report_files.report_id | citizen_reports | cascade | Proof belongs to one report |
| pacc_cases.project_id | projects | set null | The case stays (with the project code and name) when the project is deleted |
| pacc_cases.contractor_id | contractors | set null | Contractor named as respondent (the case keeps `contractor_name`) |
| pacc_case_notes.case_id, pacc_case_documents.case_id | pacc_cases | cascade | Notes and documents belong to one case |
| pacc_activity.project_id | projects | set null | The log entry stays when the project is deleted |
| phase_activities.phase_id | project_phases | cascade | Sub-activities belong to one phase (030) |
| phase_activities.project_id, progress_photos.project_id, completion_verifications.project_id | projects | cascade | Belong to one project (030) |
| progress_photos.progress_update_id | progress_updates | cascade | Reference photos belong to one report (030) |
| finance_receipts.financial_record_id | financial_records | cascade | Receipts belong to one disbursement or expense; deleting the record (Admin) removes them, accepted ones too (031) |
| finance_receipts.project_id | projects | cascade | Receipts belong to one project (031) |
| bidding_rounds.project_id, bids.project_id | projects | cascade | Rounds and bids belong to one project (032) |
| bids.round_id | bidding_rounds | cascade | Bids belong to one round (032); a final round's bids go only with the project |
| bids.contractor_id | contractors | restrict | A contractor with bids on record cannot be deleted (the API answers 409; deactivate it instead) (032) |
| bidding_rounds.awarded_bid_id | bids | set null | The winning bid (032) |
| project_deletion_requests.project_id | projects | set null | The request stays (with the project code and name) when the project is deleted |
| pacc_case_notes.author_id | profiles | restrict | A PACC member with notes cannot be deleted |
| flag_reviews.auditor_id, audit_findings.auditor_id | profiles | restrict | An auditor with decisions or findings cannot be deleted |
| audit_findings.assigned_to | profiles | set null | Person responsible for the corrective action |
| "Who did it" columns: `*.created_by`, `updated_by`, `submitted_by`, `uploaded_by`, `reviewed_by`, `suspended_by`, `public_reviewed_by`, `published_by`, `action_updated_by`, `activity_logs.actor_id`, `system_settings.updated_by`, `pacc_cases.opened_by`, `pacc_case_documents.uploaded_by`, `pacc_activity.actor_id`, `project_deletion_requests.requested_by`, `project_deletion_requests.decided_by`, `progress_photos.uploaded_by`, `completion_verifications.verified_by` (030), `finance_receipts.uploaded_by` and `reviewed_by` (031), `bidding_rounds.created_by` and `awarded_by`, `bids.created_by` (032) | profiles | set null | Records who acted |

Deleting a project removes its phases, sub-activities, reports and their reference photos, finances and their receipts, bidding rounds and bids (awarded and failed ones too), photos, documents, flag history, reviews, findings and completion verifications
(cascade). Its citizen reports, PACC cases and deletion requests are kept: they lose the link but keep the project code and name. When a non-closed PACC case exists, the API first writes one `pacc_activity` entry (actor "System") naming who deleted the project (027). The append-only trigger allows this only as part of such a cascade. The API additionally refuses to
delete a user who has any of these records ([roles-and-permissions](roles-and-permissions.md)).

## Enums and lookup values

### Enum types

| Type | Allowed values |
|---|---|
| user_role | `admin`, `dpwh_personnel`, `auditor`, `pacc` (023), `contractor` (028) |
| project_type | `road`, `bridge`, `flood_control`, `building`, `water_supply`, `other` |
| project_status | `not_started`, `ongoing`, `delayed`, `completed`, `suspended`, `terminated` |
| completion_status | `completed`, `not_completed` |
| flag_color | `green`, `yellow`, `red` |
| flag_review_status | `pending`, `confirmed`, `overridden` |
| audit_status | `not_audited`, `under_review`, `verified`, `for_investigation`, `closed` |

### Text columns with a fixed list of values
These are `text` columns limited by a `CHECK` rule, not enum types.

| Column | Allowed values |
|---|---|
| agencies.office_type | `district_engineering_office`, `field_office`, `other` |
| profiles.approval_status | `pending`, `approved`, `rejected` |
| profiles.requested_role | `dpwh_personnel`, `auditor`, `contractor` (029) (or empty) |
| financial_records.record_type | `variation_order`, `obligation`, `disbursement`, `expense` |
| site_images.gps_source | `exif`, `manual`, `none` |
| flag_history.source | `auto`, `auditor` |
| flag_reviews.decision | `confirm`, `override` |
| audit_findings.severity | `low`, `medium`, `high`, `critical` |
| audit_findings.action_status | `open`, `in_progress`, `resolved`, `closed` |
| project_documents.doc_type | `contract`, `program_of_work`, `progress_report`, `inspection_report`, `variation_order`, `payment_document`, `as_built_plan`, `other` |
| projects.pacc_public_status | `under_investigation`, `case_filed` (or empty) |
| project_pacc_status.case_status | `under_investigation`, `case_filed` (029) |
| project_deletion_requests.status | `pending`, `approved`, `declined`, `cancelled`, `used`, `expired` |
| citizen_reports.category | `photo_mismatch`, `substandard_materials`, `overpricing_or_ghost`, `work_not_done`, `other` |
| citizen_reports.status | `received`, `under_review`, `closed` |
| citizen_reports.outcome | `valid`, `invalid`, `duplicate` (or empty; only when closed) |
| pacc_cases.status | `under_investigation`, `case_filed`, `resolved`, `dismissed` |
| completion_verifications.verifier_role | `auditor`, `pacc` (030) |
| completion_verifications.decision | `verified`, `not_yet` (030) |
| finance_receipts.status | `submitted`, `accepted`, `returned` (031) |
| finance_receipts.mime_type | `application/pdf`, `image/jpeg`, `image/png`, `image/webp` (031) |
| finance_receipts.uploaded_by_role | `dpwh_personnel`, `contractor` (031) |
| bidding_rounds.status | `open`, `evaluated`, `awarded`, `failed` (032) |
| bids.eligibility | `pending`, `passed`, `failed` (032) |
| projects.project_code | Format `YY` + `OM` + 4 or more digits, e.g. `26OM0332` |

### Lookup tables
`municipalities`, `barangays` and `agencies` are the lookup lists. They are loaded by the seed
(`database/seed/seed.sql`); offices are managed in the app by the System Administrator.

## Database logic (triggers and functions)

| Name | On | What it does |
|---|---|---|
| `handle_new_user` | after a new Auth user is created | Creates the profile with **no role**. A requested role of DPWH Personnel or Auditor makes the account `pending`; so does Contractor (029) when `requested_contractor_id` is an existing company (saved with the typed licence, at most 50 characters); anything else makes it `rejected` (a contractor request without an existing company too, with the note "The contractor company was not found. Choose your company again.") |
| `projects_assign_code` | before a project insert | Assigns the next Project ID for the year (Asia/Manila time) |
| `projects_lock_code` | before a project update | Refuses any change to the Project ID |
| `prevent_modification` | before update or delete on `flag_history`, `flag_reviews`, `activity_logs`, `pacc_case_notes`, `pacc_activity`, `completion_verifications` (030) | Makes them append-only (deletes allowed only through a cascade (project or case)) |
| `set_updated_at` | before update on tables with `updated_at`, except `projects` | Sets `updated_at = now()` |
| `private.finance_receipts_guard()` | before insert, update or delete on `finance_receipts` (031) | A receipt belongs to a disbursement or expense of the same project ("Receipts can only be added to disbursements and expenses."); the status moves only `submitted` → `accepted` / `returned`; an **accepted** receipt is never updated ("An accepted receipt cannot be changed.") or deleted ("An accepted receipt cannot be deleted."). Cascades (deleting the record or project) and the set-null of a removed account run at trigger depth > 1 and are allowed |
| `private.bidding_rounds_guard()` | before insert, update or delete on `bidding_rounds` (032) | A round starts `open`; the status moves only `open` → `evaluated` / `failed` and `evaluated` → `awarded` / `failed`; an **awarded** or **failed** round is never changed or deleted ("This bidding round is closed."); project, number and ABC never change; only an open round's opening date and notes are edited; `evaluated` needs at least one bid and none `pending` ("Set every bid to passed or failed before evaluating."); `awarded` needs `awarded_bid_id` to be the unique lowest `passed` bid of the round, at most the ABC ("Only the lowest passed bid can be awarded."). Cascades and set-null run at trigger depth > 1 and are allowed |
| `private.bids_guard()` | before insert, update or delete on `bids` (032) | Locks the bid's round (`FOR SHARE`, so a concurrent evaluate or award waits); no change on a final round ("This bidding round is closed."); insert, delete and amount changes only while the round is open ("Bids can only be added, changed or removed while the round is open."); an evaluated round's bids stay passed or failed; round, project (= the round's project) and contractor never change; a bid above the ABC cannot pass ("A bid above the ABC cannot pass."). Cascades run at trigger depth > 1 and are allowed |
| `private.projects_award_lock()` | before update of `contractor_id` or `contract_amount` on `projects` (trigger `projects_award_lock`, 032) | Once the project has an awarded round, its contractor and contract amount can only be the winning bid's ("The contractor and contract amount were set by the bidding award."): the award itself sets exactly those values and passes, any other change is refused (the API answers 409 first; this closes the race with an edit read just before the award). Cascades run at trigger depth > 1 and are allowed |
| `public.award_bidding_round(p_round_id, p_bid_id, p_actor_id)` | called by the API (`POST /bidding/rounds/:roundId/award`), service role only (EXECUTE revoked from public, anon and authenticated) (032) | The award in **one transaction**: locks the round (`FOR UPDATE`) and then the project, re-checks every rule (evaluated round, project without a contractor, unique lowest passed bid, equal to `p_bid_id` when given, ≤ ABC and ≤ approved budget, active contractor), sets the round `awarded` (bid, time, actor) and the project's `contractor_id`, `contract_amount` and `updated_by`, and returns `{ round_id, project_id, bid_id, contractor_id, amount, awarded_at }`. Any refusal raises (P0001 with the reason; P0002 for an unknown round) and nothing changes |
| `private.projects_set_updated_at()` | before update on `projects` (trigger `projects_updated_at`, 027) | Sets `updated_at = now()`, unless only `pacc_public_status` changed (the list also names `pacc_case_status`, which 029 moved out of `projects`) (the generated `public_flag` is not compared); then `updated_at` is kept. anon can read `updated_at`, so a hidden PACC case must not move it |
| `private.app_role()` | used by RLS | The caller's role, only if the account is active **and approved** |
| `private.is_staff()` | used by RLS | True when `app_role()` is admin, DPWH personnel or auditor |
| `private.is_pacc()` | used by RLS | True when `app_role()` is `pacc` (024). PACC is **not** staff |
| `private.can_investigate()` | helper | True for staff or PACC (024) |
| `private.contractor_company()` | used by RLS | Security definer, stable (029). The caller's `contractor_id` when the account is an active, approved `contractor` account **and** its company is active; otherwise NULL (so an inactive company's accounts read nothing). Contractor is **not** staff |
| `private.sync_pacc_public_status()` | after insert, delete, or update of `project_id`, `status` or `show_public` on `pacc_cases` | Security definer. Sets `projects.pacc_public_status` to the status of the project's non-closed case with `show_public` on, or null, and (029, before that `projects.pacc_case_status`) keeps the `project_pacc_status` row: the status of the non-closed case whether or not it is public, or no row; writes only when a value changes |
| `private.close_pacc_case_reports()` | after update of `status` on `pacc_cases` | Security definer (025). When a case becomes `resolved` or `dismissed`, closes its attached reports that are not yet closed, in the same transaction: outcome `valid` for resolved, `invalid` for dismissed. Reports PACC already closed keep their outcome |
| `private.next_project_code()` | used by the code trigger | Increments the yearly counter and returns the next free code |

## Row Level Security

RLS is enabled on all 32 tables after migration 043. There are **no insert, update or delete policies**, and the `anon` and
`authenticated` roles have only `SELECT` privileges. So nothing can be written with the browser's key: every write
goes through the API, which uses the service-role key (it bypasses RLS) after checking the user.

`anon` = a visitor without an account (the publishable key). `authenticated` = any signed-in account.
"Staff" = `private.is_staff()` is true: an active, approved admin, DPWH personnel or auditor.
"PACC" = `private.is_pacc()` is true: an active, approved `pacc` account. PACC is not staff.
"Contractor" = `private.contractor_company()` is not NULL: an active, approved `contractor` account of an active company (029). Contractor is not staff; "own company's projects" = projects whose `contractor_id` is that company.

| Table | Policy | For | Allows reading |
|---|---|---|---|
| municipalities, barangays, agencies | reference: read all | anon, authenticated | Every row |
| projects | projects: public read | anon | Every row, **but only 22 public columns** (column grants: the 19 of 016, `public_flag` from 021, `pacc_public_status` from 024 and `completion_verified_at` from 030) |
| projects | projects: staff read | authenticated | Every row and column, staff only |
| contractors | contractors: public read | anon | Every row, **only `id` and `name`** |
| contractors | contractors: staff read | authenticated | Every row and column, staff only |
| site_images | images: public read | anon | Rows with `is_public = true` (every photo since 022), 7 columns (no GPS, hash, uploader) |
| site_images | images: staff read | authenticated | Every row, staff only |
| profiles | profiles: own or staff | authenticated | Your own profile; staff read all profiles |
| project_phases, progress_updates, financial_records, project_documents, flag_history, flag_reviews, audit_findings, system_settings | "…: staff read" | authenticated | Every row, staff only |
| phase_materials, phase_material_entries | "phase materials: staff read", "phase material entries: staff read" (042) | authenticated | Every row, staff only; no anon grant; writes through the service-role API |
| finance_receipt_items, phase_material_photos | corresponding "…: staff read" policies (043) | authenticated | Every row, staff only; no anon grant; writes through the service-role API / atomic RPC |
| activity_logs | activity: admin and auditor read | authenticated | Only admins and auditors |
| project_deletion_requests | deletion requests: staff read (027) | authenticated | Every row, staff only; anon has no grant |
| projects, contractors, project_phases, progress_updates, financial_records, site_images, project_documents, flag_history, flag_reviews, audit_findings, system_settings, profiles | "…: pacc read" (024) | authenticated | Every row, PACC only (read only) |
| activity_logs | activity: pacc read (024) | authenticated | Rows with a `project_id`, PACC only |
| citizen_reports, citizen_report_files, pacc_cases, pacc_case_notes, pacc_case_documents, pacc_activity | reports / report files / cases / case notes / case documents / pacc activity: pacc read (024) | authenticated | Every row, **PACC only**. Admin, Auditor and DPWH Personnel have no policy, and anon has no grant |
| projects | projects: contractor read (029) | authenticated | The contractor's own company's projects, every column (no PACC case status: it is in `project_pacc_status`) |
| project_pacc_status | pacc status: staff and pacc read (029) | authenticated | Every row, staff and PACC only; contractors have no policy and anon has no grant |
| contractors | contractors: contractor read (029) | authenticated | The contractor's own company's row |
| project_phases, progress_updates, financial_records, site_images, flag_history, flag_reviews, audit_findings, project_documents | "…: contractor read" (029) | authenticated | Rows of the contractor's own company's projects. Contractors have no policy on activity_logs, system_settings, deletion requests or any PACC table, and read only their own profile |
| phase_activities, progress_photos, completion_verifications | "activities / progress photos / verifications: staff read", "…: pacc read" and "…: contractor read" (030) | authenticated | Every row for staff and PACC; the contractor's own company's projects for a contractor. anon has no grant |
| finance_receipts | "receipts: staff read", "receipts: pacc read" and "receipts: contractor read" (031) | authenticated | Every row for staff and PACC; the contractor's own company's projects for a contractor. anon has no grant: the public liquidation (summary and accepted receipts only) is computed by the API with the service role |
| bidding_rounds, bids | "bidding rounds: staff read" / "bids: staff read", "…: pacc read" and "…: contractor read" (032) | authenticated | Every row for staff and PACC; the rounds and bids of the contractor's own company's projects for a contractor (so a company sees the bidding of the projects it was awarded, every bidder included). anon has no grant: the public abstract of bids is computed by the API with the service role, without ids, round notes or anyone's identity (failure reasons and each bid's eligibility note are shown, as in a published Abstract of Bids), and an open round's bids are not shown |

`anon` may also read the `v_public_projects` view. It cannot read any other table or view.
A signed-in account that is pending or declined is not staff, so it can read only its own profile and the lookup
tables, the same as a visitor.

`v_project_summary` (security invoker) shows a contractor only its own company's projects, through the policies above.
Its `pacc_case_status` comes from `project_pacc_status`, which a contractor cannot read, so it is always empty for a
contractor, even when queried directly with its own token (029). The API also strips every `pacc_*` field from the
project rows it sends to a contractor account. A contractor account whose company is inactive (or that is pending,
suspended or deactivated) reads no project data at all: `private.contractor_company()` is then NULL.

## File storage

All nine buckets are **private**, and there are no storage policies. Only the API (service role) can read or
write files. It hands out signed links that expire (1 hour by default, `SIGNED_URL_TTL`).

| Bucket | Holds | Size limit | File types |
|---|---|---|---|
| `panoramas` | 360° and regular site photos | 30 MB | JPEG, PNG, WebP |
| `audit-evidence` | Evidence for flag overrides and findings | 20 MB | PDF, JPEG, PNG, WebP |
| `project-documents` | Supporting documents | 25 MB | PDF, JPEG, PNG, WebP, Word, Excel |
| `avatars` | Profile photos | 2 MB | JPEG, PNG, WebP |
| `citizen-reports` | Proof photos of citizen reports, re-encoded without metadata (024) | 10 MB | JPEG |
| `pacc-case-documents` | PACC case documents (024) | 25 MB | PDF, JPEG, PNG, WebP |
| `progress-photos` | Reference photos of progress reports, stored as uploaded (030); shown to staff, PACC and the project's contractor | 10 MB | JPEG, PNG, WebP |
| `finance-receipts` | Receipts of disbursements and expenses, stored as uploaded (031); shown to staff, PACC and the project's contractor, and **accepted** ones to the public (10-minute links) | 15 MB | PDF, JPEG, PNG, WebP |
| `phase-material-photos` | Private photos attached to dated phase-material entries (043); staff only | 10 MB | JPEG, PNG, WebP |

> **Drift between the files and the live database:** only `avatars` (003), `citizen-reports` and
> `pacc-case-documents` (024), `progress-photos` (030) and `finance-receipts` (031) are created by a migration. Migrations 007 and 010 only *update* the limits of `panoramas`, `audit-evidence` and `project-documents`; no file in the
> repository creates those three buckets. They exist in the live project, so they were created another way
> (probably the Supabase dashboard — not verified). A new database built from the migration files alone would not
> have them.

## Migrations

- `033` no project delete · `034` contractor accounts removed · `035` phase points · `036` sub-activities dropped (29 November 2026).

The migration files are in `database/migrations/`. Migration 042 is confirmed applied to the live Supabase database; do not rerun it or modify its deployed contents. Migration 043 is the next migration to apply there. The status of 041 still needs verification, especially before deploying to another database. The live database's migration history was previously documented as listing 001–032 as applied, in that order (019 and 020 on 25 November
2026; 021 and 022 on 27 November 2026, each before the matching API was deployed; 023, 024, 025 and 026 on 27 November
2026 for the PACC portal; 027 on 27 November 2026 for project deletion requests and the staff-visible PACC case status; 028, the `contractor` role value, on its own on 27 November 2026; 029, contractor accounts, on 28 November 2026; 030, progress rules, on 28 November 2026 at merge time (PR #16); 031, finance liquidation, on 28 November 2026 before its merge; 032, bidding, on 28 November 2026 before its merge). On a fresh database, 023 must be applied on its own before 024, because a new enum value
must be committed before it can be used, and 025 must be applied after 024 and before the API that closes cases is
deployed. Apply 026 after 025 and before deploying the API that writes `pacc_cases.contractor_name`
(without it, opening or editing a case fails). Apply 027 after 026 and before deploying
the API that reads `project_deletion_requests` and `v_project_summary.pacc_case_status` (without it, the project list fails).
On a fresh database, apply 028 on its own first (a new enum value must be committed before it is used), then 029. The PR #15 API must never
run before 029: it selects `profiles.contractor_id` on every signed-in request, so every one fails without it. 029
moves the staff-visible PACC case status from `projects.pacc_case_status` to the new table `project_pacc_status`, so
the older API (PRs #13/#14) fails between applying 029 and deploying #15 on `GET /projects/:id/deletion-request`
(every project page for DPWH Personnel and the Admin) and `GET /deletion-requests` (the Admin's sidebar badge and
page). Deploy #15 right after 029.
030 (progress rules) was applied **at merge time, immediately before** the API of the
progress-rules PR was deployed (that API reads every new table and column, so it fails without 030). On another database, do not apply it
early: the API before it re-writes overall progress up to 100% (uncapped), never sets `completed_at`, and the data
updates of 030 change `projects.updated_at`. Deploy order: 030 → the API → the client.
031 (finance liquidation) is additive: the API before it never reads `finance_receipts` or the `finance-receipts`
bucket, so it was applied **before its merge** (to the IPMATS project on 28 November 2026); the finance-liquidation API needs it (every finance
page reads the receipts). Deploy order: 031 → the API → the client.
032 (bidding) is additive too: it only adds `bidding_rounds`, `bids`, their guard triggers and read policies, and the
function `award_bidding_round` and the `projects_award_lock` trigger (which acts only on a project with an awarded round, and there is none before the bidding API), which the API before it never touches, so it was applied **before its merge** (to the
IPMATS project on 28 November 2026). The bidding API needs it: the project edit reads `bidding_rounds` whenever the
contractor or contract amount is sent, and the PACC project view reads the rounds. Deploy order: 032 → merge → the
API → the client.

Rules the project follows:
- An applied migration is never edited or deleted. A mistake is undone by a new migration (013 → 014, 006 → 016).
- Numbers are never reused or renumbered.
- Seed data is separate, in `database/seed/` (`seed.sql`, `seed_week2.sql` and the scripts that generate them).

| No. | File | What it does |
|---|---|---|
| 001 | week1_core_schema | Lookup tables, offices, profiles, contractors, projects; first enums |
| 002 | week1_access_control | Private role helpers, RLS policies, read grants, `v_project_summary` |
| 003 | week1_profile_photos | `avatars` bucket |
| 004 | week2_phases_finance | Phases, progress reports, financial records; financial totals in the summary view |
| 005 | public_portal | First public (anon) read access with column grants |
| 006 | public_requires_login | Removed anonymous access to project data (later reversed by 016) |
| 007 | week3_images_flags_audit | Site photos, flag rules, flag history, flag reviews, audit findings; append-only triggers; flag columns on projects |
| 008 | project_code_generation | Project ID assigned and locked by the database |
| 009 | location_bounds | Latitude / longitude range matches the province |
| 010 | gap_fixes | Activity logs, project documents, public approval of photos and findings, finance per phase, finding assignment, evidence required for overrides |
| 011 | user_suspension | Suspension columns on profiles |
| 012 | agency_status | `agencies.is_active` |
| 013 | data_provenance | Columns marking real vs. sample data (reversed by 014) |
| 014 | revert_data_provenance | Removes everything 013 added and restores the two views as they were |
| 015 | office_restructure | New office list (OMDEO, San Jose and Lubang field offices) and office types `district_engineering_office` / `field_office` / `other`; projects and users moved before old offices were removed |
| 016 | open_public_portal | Reverses 006: anon may read projects (public columns), contractor names, approved photos and `v_public_projects`. Phases, progress and finances stay staff-only |
| 017 | remove_public_role | Removes the `public` role from `user_role`; role empty until approved; `app_role()` requires approval; new sign-up trigger; former public accounts deactivated |
| 018 | fix_deactivated_ban | Replaces the "infinite" sign-in ban set by 017 (it broke sign-in) with a 100-year ban |
| 019 | sticky_flag_reviews | Adds `projects.reviewed_flag`: the auditor's decision, which the shown flag never drops below automatically |
| 020 | image_perceptual_hash | Adds `site_images.phash` for near-duplicate photo detection |
| 021 | public_reviewed_flag | Adds the generated `projects.public_flag` (flag only after auditor review), grants anon that one column, and appends it to `v_public_projects` |
| 022 | photos_public_on_upload | `site_images.is_public` defaults to true and every hidden photo is made public: photos are public on upload, with no approval step |
| 023 | pacc_role | Adds `pacc` to `user_role` (only that, so it is committed before 024 uses it) |
| 024 | pacc_portal | `private.is_pacc()` / `can_investigate()`; tables `citizen_reports`, `citizen_report_files`, `pacc_cases` (one open case per project), `pacc_case_notes`, `pacc_case_documents`, `pacc_activity`, readable only by PACC (cases and reports keep the project code and name and survive a project delete); PACC read policies on project records; `projects.pacc_public_status` with an anon column grant, kept by a trigger and appended to `v_public_projects`; buckets `citizen-reports` and `pacc-case-documents` |
| 025 | pacc_case_closes_reports | Trigger `pacc_cases_close_reports` (`private.close_pacc_case_reports()`): closing a case (resolved or dismissed) closes its attached open reports in the same transaction, outcome `valid` or `invalid` |
| 026 | pacc_case_contractor_name | Adds `pacc_cases.contractor_name` (snapshot of the contractor's name, backfilled for existing cases), so deleting a contractor no longer erases a case's respondent |
| 027 | project_authority | Table `project_deletion_requests` (one open request per project, staff read, API writes); `projects.pacc_case_status` (no anon grant, backfilled), kept by `private.sync_pacc_public_status()`, which now sets both PACC status columns; `pacc_case_status` appended to `v_project_summary`; projects trigger `projects_updated_at` now uses `private.projects_set_updated_at()`, so a PACC status change alone does not move `projects.updated_at` |
| 028 | contractor_role | Adds `contractor` to `user_role` (only that, so it is committed before 029 uses it) |
| 029 | contractor_accounts | `profiles.contractor_id` (restrict) with CHECK `profiles_contractor_has_company`; `profiles.requested_contractor_id` (set null) and `requested_contractor_license` (at most 50 characters); `profiles_requested_role_check` allows `contractor`; `handle_new_user` accepts a contractor request with an existing company (role stays empty until approval); `private.contractor_company()`; "…: contractor read" policies on projects, contractors and eight project tables; table `project_pacc_status` (staff and PACC read, backfilled from the open cases) kept by a replaced `private.sync_pacc_public_status()`; `projects.pacc_case_status` dropped and `v_project_summary` recreated with `pacc_case_status` from the new table (same columns and grants) |
| 030 | progress_rules | Table `phase_activities` (sub-activities of a phase; name 2–120, weight > 0 and ≤ 100, accomplishment 0–100, unique per phase and sequence); `progress_updates.description` (≤ 2000) and `activity_snapshot`; table `progress_photos` (reference photos of a report); `projects.completed_at` and `completion_verified_at` (anon column grant on the latter); append-only table `completion_verifications` (`auditor` / `pacc`, `verified` / `not_yet` with a reason; a PACC row names no member); staff, PACC and contractor read policies on the three new tables (no anon grant); `completion_verified_at` appended to `v_public_projects`, `completed_at` and `completion_verified_at` to `v_project_summary`; bucket `progress-photos` (private, 10 MB, JPEG / PNG / WebP); existing Completed projects get `completed_at`, and stored overall progress above 99 % (projects and report history) becomes 99 % |
| 031 | finance_liquidation | Table `finance_receipts` (receipts of disbursements and expenses: file, amount > 0, receipt date, description ≤ 500, status `submitted` / `accepted` / `returned`, a reason of 5–500 characters when returned, reviewer, uploader and role); trigger `finance_receipts_guard` (`private.finance_receipts_guard()`: only disbursements and expenses of the same project, submitted → accepted / returned only, an accepted receipt never changed or deleted except by cascade); staff, PACC and contractor read policies (no anon grant); bucket `finance-receipts` (private, 15 MB, PDF / JPEG / PNG / WebP). Additive only |
| 032 | bidding | Tables `bidding_rounds` (round number unique per project, status `open` / `evaluated` / `awarded` / `failed`, opening date, ABC snapshot, notes ≤ 1000, failure reason 5–500 when failed, award bid / time / actor; at most one open-or-evaluated and one awarded round per project) and `bids` (one per contractor per round, amount > 0, eligibility `pending` / `passed` / `failed` with a note of 5–500 when failed; contractor restrict); triggers `bidding_rounds_guard` and `bids_guard` (status order, final rounds and their bids never changed, bids only while open, no pass above the ABC, evaluate only with every bid decided, award only to the unique lowest passed bid) and `projects_award_lock` (after an award the project's contractor and contract amount stay as awarded); function `public.award_bidding_round` (service role only: round awarded + project contractor and contract amount in one transaction); staff, PACC and contractor read policies (no anon grant). Additive only |
| 041 | financial_record_order | Adds `financial_records.display_order` for the saved, shared project-wide finance record order |
| 042 | phase_material_quantities | Adds per-phase material plans and append-only dated usage/adjustment entries; staff-read RLS and service-role-only atomic entry RPC; prevents deleting phases/materials with history |
| 043 | receipt_material_itemization | Adds same-project item lines, private site-photo metadata and bucket; staff-read RLS; adds an 8-argument service-role RPC overload while retaining the 042 overload. Upload validation requires item lines when a receipt is marked as a material purchase |

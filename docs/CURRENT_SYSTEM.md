# Reliance Dialysis Center Inc. — Current System Overview

**As of:** latest live check after migration `dashboard_kpis` (Supabase version `20261201004824`)
**Repository:** `reliance-app`, HEAD `efb6cda`, with uncommitted changes listed in §16
**Live database:** Supabase project *MINI CAPSTONE* (`aoeexkzhdottbepqfmfv`, ap-southeast-1)

> This document describes the system as it is built and deployed. It does not contain any credentials. Environment variable names are listed, but their values are not.

---

## 1. What the system is

A web application for Reliance Dialysis Center Inc. in Mabini, Batangas. It has:

- a **public website** (landing page, About, Services, How to Book, sign-in and sign-up),
- a **Patient Panel** (profile, booking, records, appointment tracking),
- a **Staff Panel** (appointment management, machines, patient records),
- an **Administrator Panel** (dashboard, users, staff roles, system configuration, analytics and reports, audit logs).

It runs on one centralized Supabase project for authentication, PostgreSQL, private file storage, Row Level Security (RLS), database functions and one Edge Function.

---

## 2. Technology

| Layer | Implementation |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript ES modules only. No React, Vue, Angular, Next.js, Bootstrap or Tailwind. |
| Supabase client | Local ESM bundle `js/vendor/supabase.esm.js` (`@supabase/supabase-js` 2.58.0). No CDN. |
| Runtime config | `/api/config` (Vercel function `api/config.js`; local `server.mjs` serves the same route). Delivers only the publishable key. |
| Backend | Supabase Auth, PostgreSQL, Storage (private buckets), RLS, `SECURITY DEFINER` RPC functions, Edge Function `admin-accounts`. |
| Hosting | Vercel for the frontend. Supabase for the backend. |
| Tests | `npm test` runs `tests/smoke.mjs`: required files, secret scan of frontend files, table count, migration count, JavaScript syntax checks. |
| Node | 18 or newer. |

**Environment variables (names only):** `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (Vercel, read by `/api/config`). `SUPABASE_ANON_KEY` is accepted as a fallback. The Edge Function also uses `SUPABASE_SERVICE_ROLE_KEY`. The service-role key is never sent to the browser.

---

## 3. Repository layout

```text
public/                 Landing page (index.html) and sign-in/sign-up (auth.html)
patient/, staff/, super-admin/   Panel shells (index.html)
css/                    base.css (shared, chatbot, language switch), landing.css, panel.css, auth.css
js/core/                Shared modules: supabase client, auth, dom, ui, forms, calendar,
                        charts, documents, reports, profile, layout, config, i18n, chatbot
js/public/              Landing (landing.js) and auth pages (auth.js)
js/patient/panel.js     Patient Panel
js/staff/panel.js       Staff Panel
js/super-admin/panel.js Administrator Panel
js/vendor/              Local Supabase ESM bundle and license
api/config.js           Runtime config endpoint (Vercel)
server.mjs              Local preview server
sql/                    Modular schema (00–06), constraints, RLS, functions, storage, seed guidance
sql/migrations/         Ordered migrations 202611180001 … 202611180025 (see §12)
supabase/functions/admin-accounts/index.ts   Account administration Edge Function
docs/                   ARCHITECTURE.md, DEPLOYMENT.md, TESTING.md, this file
tests/smoke.mjs         Smoke checks
```

---

## 4. Roles and access

Roles come from protected `staff` and `patients` records, not from the browser. The database role values are `patient`, `staff` and `super_admin`. The screen label for `super_admin` is **Administrator**.

| Role | Access |
|---|---|
| Patient | Own profile, documents, appointments, and released records and sessions only. |
| Staff | Operational records, limited by permissions such as `manage_appointments`, `record_sessions`, `manage_machines` and `verify_documents`. |
| Administrator | System-wide access, including configuration, user and staff management, analytics and audit logs. Receives audit logs, not staff-panel notifications. |

**Security controls**

- RLS is enabled on all ten application tables.
- Sensitive writes go through `SECURITY DEFINER` RPC functions.
- Storage buckets are private. Documents are read through short-lived signed URLs.
- Audit logs are append-only for ordinary users.
- Patient-sensitive fields are protected by triggers (`protect_patient_sensitive_fields`, `protect_staff_role_changes`, `protect_notification_update`).

---

## 5. Public website

- **Pages:** Home, About, Mission and Vision, Services (Hemodialysis Care and Patient Support only), How to Book, Log In, Book Your Appointment Now.
- **Language:** English and Tagalog switch in the header (EN / TL), stored under the key `reliance-lang`. Applied to the public pages, the sign-in and sign-up pages, and the chatbot. Approved center copy (About, Services, Mission and Vision, How to Book) stays in English. The patient, staff and administrator panels are not yet translated.
- **Chatbot:** shown on the public landing page only, for visitors. Hidden in the Patient Panel. It answers in the language of the EN/TL header setting. It has ordered rules, a fallback, Taglish keywords, one-letter typo tolerance, yes/no follow-ups and a typing indicator. Medical questions are refused and routed to staff. A single quick-reply bar sits above the input. Bot messages show a 🤖 avatar. The header has a green dot before the title.
- **Cost questions:** the approved answer says costs depend on PhilHealth eligibility and covered services, and that staff confirm before the first session. Dialysis is not described as free.
- **Sign-up:** two steps (Step 1 personal, Step 2 account). The intro sentence and the 1/2/3 step indicator were removed. The headings and the "Step 1" and "Step 2" titles remain.

---

## 6. Patient Panel

Sections: **Dashboard**, **Book Appointment**, **My Records**.

**Dashboard:** greeting with a Book a session button, the next confirmed session (or the open request, with Reschedule and Cancel), a "Before your first session" checklist (profile plus each required document, with progress), recent updates from appointment status history, and the latest released session. There are no KPI cards.

### 6.1 Profile
- Personal profile, in this order: full name, gender (Female or Male only), birthdate with the calculated age beside it, contact number, then the Address group with **municipality** and **barangay** dropdowns (required for new profiles). The free-text home address box was removed. The stored address is built from municipality and barangay as "Barangay, Municipality, Batangas" (or "Outside Batangas").
- Municipality: 34 Batangas municipalities and cities plus "Outside Batangas". Existing patients were backfilled where the address made it clear, and those rows are flagged for staff to confirm. Staff confirm with `confirm_patient_municipality`.
- Barangay: the list depends on the municipality (1,078 barangays from the PSGC list, in `js/core/barangays.js`). It is hidden for Outside Batangas. Existing patients keep their old address text; they must choose a barangay when they next save their personal profile, and until then the profile is incomplete and booking stays locked.
- Medical profile (required for booking): **Height (cm)**, **Weight (kg)**, **Blood type** (dropdown with "I don't know", stored as `Unknown`), and **Kidney condition**, chosen from a dropdown (stored in `diagnosis`): CKD stages 1–5 (stage 5 = end-stage kidney disease), acute kidney injury, or Others with a typed description.
- The other medical fields (allergies, existing conditions, surgeries, medications, attending nephrologist, prescribed dialysis frequency, dialysis start date, previous dialysis center) were removed in migration 024: the columns and their stored values are gone, and they are no longer on the form or required. Their stored values are kept and are not overwritten by saving.
- The patient no longer enters recurring days or preferred time. Staff enter them in the staff panel recurring suggestions form (see §8.2), and they are stored on the medical profile.
- **Removed:** emergency contact (all fields) and civil status. Their database columns were dropped and the stored values deleted.
- **Mandatory onboarding:** personal and medical profiles must be complete before booking.

### 6.2 Booking
Order: **Date → Shift → Documents → Done.** Date stays locked until the profile is complete.
- Documents required for booking: **Nephrologist's Endorsement** and **Valid Identification** (`required_document_types` in system configuration). Medical Abstract and Latest Laboratory Results can still be uploaded, but are optional.
- **Booking steps:** Schedule (calendar and shift side by side), Documents, then Done (review and Request schedule). The Documents step has one row per required document with Take photo / Choose file, or Replace once uploaded. Uploads go straight through on selection. Removing an uploaded document is not offered: patients can replace it, and staff handle withdrawals.
- Uploads: private storage, 5 MB limit, file type checks.
- Creating a request calls `create_appointment_request`, which checks the profile, the documents, capacity and the booking date rules.
- **Booking gate:** if a patient has an open appointment request, the booking steps are hidden. The tracker, Request reschedule and My appointments remain. Patients with an active recurring schedule are also gated.

### 6.3 My Records
- Appointment history and status.
- Documents: an appointment-detail **Replace** action is available for pending or rejected documents. The My Records documents table does not yet have Replace (decision pending).
- Released dialysis session records.

---

## 7. Staff Panel

Sections: **Dashboard**, **Appointment Management**, **Machine Management**, **Patient Record**.

- **Appointment Management:** monthly calendar, request list with filters (status, date, reschedule or cancellation pending), appointment detail, confirmation with machine assignment, reschedule and cancellation processing, document verification and correction requests, printable appointment reports.
- **Attendance:** the appointment outcome can be **Attended**, **Missed** (stored as `No-Show`) or **Cancelled**. Cancelled marks the appointment cancelled and releases its machine slot. Session recording (`record_dialysis_session`) offers Attended, Missed and Scheduled.
- **Recurring suggestions:** staff enter recurring days and preferred time, and tick a verification box before generating requests. See §8.2.
- **Machine Management:** machines and their status. Staff can open or close unbooked slots (`set_machine_slot_status`: Available or Maintenance only). Schedule availability is managed here, not in the Administrator Panel.
- **Patient Record:** patient information, municipality confirmation, documents, sessions, release controls for records and sessions.
- **Dashboard:** counts from `get_staff_dashboard_stats`.

---

## 8. Core workflows

### 8.1 Appointment lifecycle
Main statuses are only **Pending**, **Under Review**, **Confirmed**, **Rejected**. There is no main status for Cancelled, Completed or Rescheduled. Cancellation and rescheduling are separate request histories. Completed dialysis is recorded in `dialysis_sessions`.

Flow: patient request (Pending) → staff document review → Under Review → confirmation with machine assignment (Confirmed), or Rejected. Unconfirmed requests (Pending or Under Review) change date directly through `change_request_date`. Confirmed appointments reschedule through `request_reschedule` and `process_reschedule_request`. Cancellation goes through `request_cancellation` and `process_cancellation_request`.

### 8.2 Recurring dialysis schedules (current rules)
- The recurring days and time are kept on the patient's medical profile. Patient-entered values are not used for generation until staff verify them.
- `generate_recurring_appointments` requires the `manage_appointments` permission. When staff run it, it records the verification (`schedule_verified_by`, `schedule_verified_at`) and writes the days and time to the profile with a change-history entry.
- It creates **Pending** requests only. Staff must still verify documents and assign machines before confirmation.
- **Rolling window:** from today up to 28 days ahead (4 weeks). The date range is at most 28 days, and the start date cannot be in the past.
- **Schedule change:** when days or time change, future unconfirmed (Pending) recurring requests from the old schedule are withdrawn with a status-history note. Confirmed ones are kept.
- **Patient edit:** the patient form no longer has recurring fields. The trigger `trg_clear_schedule_verification` still clears staff verification if the stored days or time change.
- **No automatic top-up:** there is no scheduled job (`pg_cron` is not installed). Staff press Generate to refill the window.
- **Cancelled** releases the slot.
- Conflicts (same patient, date and time, with Pending, Under Review or Confirmed status) and full slots are skipped and reported.

### 8.3 Machines and capacity
- Operating days: Monday–Saturday. Sunday closed.
- Reference hours: 8:00 AM–5:00 PM.
- Default time slots: Morning 8–11 AM, Midday 11 AM–2 PM, Afternoon 2–5 PM (configurable).
- One patient per machine per time window. Capacity is 1 per machine per slot, and the limit is checked and locked in the database to prevent overbooking (`lock_schedule_slot`, `slot_remaining_capacity`, `internal_ensure_capacity`).
- Machine slots are generated for every active Available or Occupied machine on operating days.

### 8.4 Documents
- Private storage buckets: `patient-documents`, `authorized-medical-files`.
- Staff verify each document: Pending, Verified, Needs Correction, Rejected.
- A replacement creates a new version; the old one is marked outdated.
- Patients see only released documents.

### 8.5 Notifications and audit
- Notifications with deep links to panel sections (`notify_patient`, `notify_all_staff`).
- Staff notifications go only to active staff. The Administrator receives audit logs instead of staff-panel notifications (migration 014).
- `audit_logs` records changes (`log_audit_event`, `audit_row_change`) with actor, role, activity, module and details. Append-only for ordinary users.

---

## 9. Administrator Panel

Sections: **Dashboard**, **User Management**, **Staff Management and Roles**, **System Configuration**, **Analytics and Reports**, **Audit Logs**.

**Removed:** Machine and Schedule Configuration. It is gone from navigation and routes, and its data is kept. Schedule availability is managed by staff in Machine Management.

### 9.1 Dashboard
Three cards, from `get_admin_dashboard_stats`:
- **Registered Accounts:** patient and staff accounts.
- **Completed Appointments:** appointments with a completed dialysis session.
- **Missed Appointments:** appointments recorded as No-Show.

The Pending / Under Review / Confirmed / Rejected status row is not shown. Definitions are awaiting the Administrator's confirmation (see §17).

### 9.2 Account administration
- Goes through the Edge Function `admin-accounts`. Actions: `list_users`, `create_staff`, `set_status`, `update_staff`, `set_role`.
- The function checks the caller's JWT and their staff role, then calls the Auth Admin API with the service-role key on the server.
- The user-facing label for the top role is **Administrator**. The live deployed function still shows the old wording until it is redeployed (see §17).

### 9.3 System configuration
`update_system_config` and `validate_system_config` hold operating days, time slots, the required document list, and rules such as whether verified documents are required before confirmation.

### 9.4 Analytics and Reports
One page with a **category selector**. The Print / PDF and CSV actions sit under the selector. The Reports tab has been merged into Analytics. The "Measurement period and definitions" card has been removed.

Each of the five categories has one headline KPI, its charts and table, a filter bar, and one Recommendations card. Filters are independent per category. All KPI cards, charts, tables and statistics in a category update from that category's filters. Each category has a reset option. Filters combine, and each added filter shows as a removable chip. A dropdown selects the filter type, and its value control sits beside it.

| Category | Headline KPI | Filters |
|---|---|---|
| 4.1 Monthly Appointment Trends and Completed Dialysis Sessions | Appointments in range | Date range, month, year |
| 4.2 Patient Demographics | Patients matching | Age group, sex, municipality |
| 4.3 Patient Attendance, Cancellations and Missed Appointments | Attendance rate | Date range, appointment status (Completed, Cancelled, Missed), month, year |
| 4.4 Dialysis Machine Utilization and Availability | Machine utilization | Machine, machine status (Available, Occupied, Unavailable), date range, month, year |
| 4.5 Recurring Treatment Schedules and Appointment Demand | Total requests | Day of week, time slot, date range, month, year |

Rules:
- **Month or Year overrides a date range** when both are chosen.
- **4.3 "Completed"** means an appointment with a dialysis session whose status is Completed. It is not attendance.
- **Appointment date** is the confirmed date, falling back to the requested date. 4.5 uses the requested date.
- **Machine status "Unavailable"** covers Maintenance, Offline and Unavailable.
- **Trend granularity:** Day, Week and Month. Yearly is not built.
- **Default window:** the last 30 days (Asia/Manila).

**Definitions**
- Utilization = occupied ÷ available slots.
- No-show = No-Show ÷ (Attended + No-Show).
- Missed rate = Missed ÷ (Attended + Missed).
- Cancellation rate = Cancelled ÷ recorded outcomes.

**Recommendations** are rule-based and use only the category's own data. They are recalculated from the filtered data whenever a filter changes, and they are never fixed text. Thresholds: at least 10 recorded outcomes before a rate is judged; missed 15%; cancellation 20%; high utilization 85%; low utilization 30%; at least 10 available slots.

**Not built yet:** Yearly granularity, completed sessions per machine, utilization over time, stacked occupied versus available, and expected versus generated recurring requests.

### 9.5 Audit Logs
Read-only view of `audit_logs` for the Administrator.

---

## 10. Data model

Exactly ten custom application tables:

| Table | Purpose | Notable columns |
|---|---|---|
| `patients` | Personal details, linked to `auth.users` | `patient_id`, `user_id`, `full_name`, `date_of_birth`, `sex`, `address`, `municipality`, `barangay`, `municipality_source`, `contact_number`, `email`. Emergency contact and civil status removed. |
| `staff` | Staff accounts and roles | `staff_id`, `user_id`, `email`, `role`, `account_status`, `permissions` |
| `patient_medical_profiles` | Medical profile and recurring schedule | `recurring_days`, `preferred_time`, `change_history`, `schedule_verified_by`, `schedule_verified_at`, `profile_completed_at` |
| `patient_documents` | Uploaded documents and versions | `document_type`, `verification_status`, `is_current`, `version`, `replaces_document_id`, `is_released_to_patient`, `correction_requested`, `is_outdated` |
| `appointments` | Requests and appointments | `appointment_status`, `requested_date`, `requested_time`, `confirmed_date`, `attendance_flag`, `is_recurring`, `recurrence_group_id`, `is_cancelled`, `cancellation_reason`, `machine_slot_id`, `status_history` |
| `dialysis_machines` | Machines | machine code, status |
| `machine_slots` | Bookable slots per machine and time window | `slot_status`, `slot_key`, `capacity_source`, `appointment_id` |
| `dialysis_sessions` | Recorded dialysis sessions | `appointment_id`, `machine_id`, `treatment_date`, `session_status`, `is_released_to_patient` |
| `notifications` | In-app notifications | recipient, message, destination |
| `audit_logs` | Append-only activity log | `actor_email`, `actor_name`, `actor_role`, `activity`, `affected_module`, `affected_record_id`, `severity`, `details` |

Check constraints define the allowed values:
- `appointments.attendance_flag`: `Scheduled`, `Attended`, `No-Show`, `Cancelled`.
- `appointments.appointment_status`: `Pending`, `Under Review`, `Confirmed`, `Rejected`.
- `dialysis_sessions.session_status`: `In Progress`, `Completed`, `Terminated Early`.
- `dialysis_machines.machine_status`: `Available`, `Occupied`, `Maintenance`, `Offline`, `Unavailable`.
- `machine_slots.slot_status`: `Available`, `Reserved`, `Booked`, `Completed`, `Maintenance`, `Cancelled`.
- `patients.municipality_source`: `Patient entered`, `Matched from address - staff to confirm`, `Staff confirmed`.

---

## 11. Database functions (RPC)

The live `public` schema has about 278 functions, including helpers and trigger functions. The main groups:

- **Access and identity:** `current_actor`, `current_patient_id`, `current_staff_id`, `is_active_staff`, `is_super_admin`, `has_staff_permission`, `assert_record_access`.
- **Configuration:** `get_system_config`, `update_system_config`, `validate_system_config`, `default_system_config`, `config_slot`, `app_today`.
- **Appointments:** `create_appointment_request`, `change_request_date`, `request_reschedule`, `process_reschedule_request`, `request_cancellation`, `process_cancellation_request`, `set_appointment_status`, `assign_machine_and_confirm_appointment`, `record_appointment_attendance`, `generate_recurring_appointments`, `get_appointment_availability`, `get_appointment_detail`, `append_status_history`.
- **Capacity:** `lock_schedule_slot`, `slot_remaining_capacity`, `ensure_capacity_slots`, `internal_ensure_capacity`, `get_machine_availability`, `get_schedule_availability`, `upsert_machine`, `release_machine_slot`, `set_machine_slot_status`.
- **Documents and sessions:** `register_patient_document`, `verify_document`, `request_document_correction`, `set_document_release`, `missing_verified_documents`, `record_dialysis_session`, `set_session_release`, `register_authorized_medical_file`.
- **Records and profile:** `get_patient_record`, `record_profile_change`, `confirm_patient_municipality`, `clear_schedule_verification` (trigger).
- **Notifications and audit:** `notify_patient`, `notify_all_staff`, `write_notification`, `log_audit_event`, `audit_row_change`, `protect_audit_logs`.
- **Analytics and dashboards:** `get_analytics_bundle` (used by the page), `get_analytics_trends`, `get_analytics_demographics`, `get_analytics_attendance`, `get_analytics_machines`, `get_analytics_demand` (each has an admin-only wrapper and a `*_core` function), `get_admin_dashboard_stats`, `get_staff_dashboard_stats`.
- **Accounts:** `admin_assign_user_role`, `admin_set_account_status`, `handle_new_auth_user` (sign-up trigger).

Sensitive RPCs are granted to `authenticated` and `service_role` only, and revoked from `PUBLIC` and `anon`. Internal helpers are granted to `service_role` only.

---

## 12. Database migrations

**Repository files** (`sql/migrations/`, applied in order):

| # | File | Purpose |
|---|---|---|
| 001 | `schema_constraints` | Schema and constraints |
| 002 | `rls_storage` | RLS and storage policies |
| 003 | `config_capacity` | Configuration and capacity |
| 004 | `appointment_core` | Appointment core |
| 005 | `appointment_workflows` | Reschedule, cancellation, status workflows |
| 006 | `records_sessions` | Records, documents, sessions |
| 007 | `admin_analytics` | Analytics |
| 008 | `patient_civil_status` | Added, then removed by 012 |
| 009 | `emergency_contact_relationship` | Added, then removed by 011 |
| 010 | `remove_emergency_contact_requirement` | Booking and portal no longer require emergency contact |
| 011 | `drop_emergency_contact_columns` | Dropped stored emergency contact columns |
| 012 | `drop_patient_civil_status` | Dropped stored civil status column |
| 013 | `recurring_schedule_verification` | Staff-verified schedule columns, trigger, Cancelled attendance, rolling generator |
| 014 | `staff_notifications_exclude_admin` | Staff notifications go only to active staff |
| 015 | `municipality_slots_insights` | Patient municipality, slot open/close, insight rules |
| 016 | `rename_administrator_messages` | User-visible wording only; function names and roles unchanged |
| 017 | `analytics_category_filters` | Per-category analytics functions |
| 018 | `analytics_trends_granularity_fix` | Trend granularity uses `day`, `week`, `month` |
| 019 | `analytics_filter_decisions` | Filter decisions (Month/Year override, confirmed-date fallback, Unavailable grouping) |
| 020 | `analytics_attendance_completed_session` | 4.3 "Completed" = Completed dialysis session |
| 021 | `dashboard_kpis` | Three administrator dashboard keys |
| 022 | `patient_barangay` | `patients.barangay` column for the barangay dropdown (live as `patient_barangay`) |
| 025 | `change_request_date` | Patients change the date and shift of an unconfirmed request (Pending or Under Review) directly, with no staff review. The new slot must have capacity and the patient must not already have a request for it. Confirmed appointments still use `request_reschedule`, which goes to staff review. Staff are notified and the change is audited. |
| 024 | `drop_clinical_fields` | Permanently removes allergies, existing medical conditions, previous surgeries, current medications, attending nephrologist, prescribed dialysis frequency, dialysis start date and previous dialysis center from `patient_medical_profiles`. The recurring-schedule generator no longer reads the frequency. |
| 023 | `booking_requirements_simplified` | Booking and portal gate need only Height, Weight, Blood type and Kidney condition; required documents are Nephrologist's Endorsement and Valid Identification (live as `booking_requirements_simplified`) |

**Live migration history** (`list_migrations`) records 23 entries. Migrations 010–015 and 017–021 are recorded live under the same names as the files above. 008 and 009 are recorded as `add_patient_civil_status` and `add_emergency_contact_relationship`. Two gaps to be aware of:
- **016** was applied as SQL through the SQL editor, not recorded as a migration.
- **Earlier fixes** were applied live under their own names and do not appear as separate files in `sql/migrations/`: `init_reliance_dialysis_core_schema`, `init_reliance_dialysis_rls_and_rpcs`, `notification_dispatch_helper`, `analytics_date_trunc_fix`, `grant_authenticated_execute`, `fix_admin_create_staff_account`, `lock_self_service_roles`, `audit_report_downloads`, `patient_portal_access_gate`, `fix_patient_portal_access_docs_source`, `fix_portal_access_column_names`, `enforce_portal_gate_in_booking_rpcs` and `drop_unused_gate_helper`. Their effects are live. Whether each is reflected in the `sql/` modular files has not been checked.

**Fresh install:** `sql/00_apply_all.sql` applies the modular files in one run. Use the migrations for an existing database.

---

## 13. Edge Function: `admin-accounts`

- Accepts POST only, with CORS for the app origin.
- Verifies the caller's Supabase JWT, checks the staff role with the service-role key, then performs one action.
- Actions: `list_users`, `create_staff`, `set_status`, `update_staff`, `set_role`.
- **Live deployment:** version 1, active, still shows the old "Administrator" wording in its messages. The local file has the updated wording and needs redeployment.
- Deploy with `supabase functions deploy admin-accounts --no-verify-jwt`. The function verifies the JWT itself.

---

## 14. Deployment

1. Apply the migrations in `sql/migrations/` in order to the Supabase project (or confirm they are already applied, see §12).
2. Confirm the two private Storage buckets exist.
3. Deploy the Edge Function and set its secrets in the Supabase dashboard.
4. Push to GitHub and import into Vercel. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
5. Set the Supabase Auth Site URL and redirect URLs to the production domain.

Frontend pushes do not change the database schema. Database changes must be applied to Supabase separately. `docs/DEPLOYMENT.md` has the full guide.

---

## 15. Testing

- **Automated:** `npm test` (smoke checks). Last run: passing. It checks 28 secret-scanned files, 10 custom tables, 21 migration files and 23 JavaScript syntax checks.
- **Manual checklists:** `docs/TESTING.md` (sign-up, sign-in, reset password, booking, staff workflows, administrator workflows).
- **Not yet verified in a browser:** the Administrator dashboard cards, the Analytics filters per category, booking order (Date → Shift → Documents → Done), How to Book, the footer, the chatbot UI, the language switch on sign-in and sign-up, and the recurring schedule workflow end to end.
- **Database checks:** the schedule-verification trigger was tested on live data and rolled back. The Analytics category functions were tested through their core functions. The recurring generator has not been run against live data, because it needs a staff session.

---

## 16. Recent changes (newest first)

| Commit | Change |
|---|---|
| `efb6cda` | Recurring dialysis: staff-verified schedules, 4-week rolling generation, schedule history, Attended / Missed / Cancelled attendance |
| `61d8d3e` | Municipality on patient profile (matched from address, staff-confirmed); staff open and close unbooked machine slots; administrator analytics insights and rule-based recommendations (migration 015) |
| `ab639e5` | Administrator: Machine and Schedule Configuration removed from navigation and routes (data kept) |
| `278fb6e` | Staff notifications go only to active staff; administrator receives audit logs instead (migration 014) |
| `db115ce` | Chatbot toggle icon |
| `b6cae26` | Chatbot UI: visitors only, single quick-reply bar, bot avatar, header dot, CSS |
| `21f95b3` | Chatbot restarts the transcript on language switch |
| `2818981` | EN/TL language switch on public pages and chatbot |
| `5a4b040` | Chatbot: Taglish keywords, typo tolerance, yes/no follow-ups, typing indicator |
| `99e9a2b` | Drop stored civil status column (migration 012) |
| `e5bee2d` | Remove civil status from the app |
| `4cc8423` | Drop stored emergency contact columns (migration 011) |
| `01a0417` | Remove emergency contact from all modules |
| `05d3fef` | Appointment documents: Replace action for pending or rejected documents |

**Uncommitted at the time of writing:** the rename wording pass; migrations 015–021 files; the i18n and chatbot work; the Analytics category filters, one-KPI-per-category layout, Print / PDF and CSV merge, and the removal of the measurement-period card; the Administrator dashboard cards; `sql/04f_analytics_category_filters.sql`; and the demo-data cleanup script.

---

## 17. Known issues and open items

**Live data**
- **Demo data is in the live database:** 68 demo patients with emails ending `@demo.invalid`, plus 3 machines `DEMO-M01` to `DEMO-M03`, their appointments, sessions and generated slots. Real rows were not changed. The cleanup script `sql/demo_sample_data_cleanup.sql` is written but has not been run. Its audit-log column names must be checked against the schema before it is run.
- **Dashboard counts** at the latest check: Registered Accounts 83, Completed Appointments 61, Missed Appointments 10. These include the demo data.

**From `BUG_SCAN_REPORT.md` (scan date 2026-11-18). Status not re-verified in this document:**
- `formatTime()` in `js/core/dom.js` shows times 8 hours late (UTC used for Manila times). Affects confirmed appointment times, session times and printed reports.
- Search inputs re-render the whole container on each keystroke, so focus is lost after one character (staff appointment search, machine search, and three administrator searches).

**Open decisions and work:**
- **Administrator dashboard definitions:** whether Registered Accounts should exclude inactive staff, or count patients only. The three-card layout is kept.
- **Analytics:** the category filters and the one-KPI-per-category layout need confirmation in the browser. Yearly granularity and the charts listed in §9.4 are not built.
- **Cost wording** on the chatbot: the approved wording stays until the user confirms it.
- **Chatbot:** the Taglish rewrites and the language-mirroring suggestions have not been applied. The choice between Replace, Borrow wording and Review is pending. Browser check of the new UI is pending.
- **Language switch:** patient, staff and administrator panels are not yet translated.
- **Replace action** for the My Records documents table: pending decision.
- **Booking documents:** the required document list needs confirmation.
- **Landing page:** the split hero and footer map dialog are not done.
- **Registration:** storage and email confirmation mode not decided.
- **Recurring schedules:** no automatic top-up (no scheduled job available). Patient-side display of Missed in older reports still shows `No-Show` in places.
- **Edge Function:** redeploy `admin-accounts` so the live wording matches the repository.
- **Stale copies:** `sql/04_database_functions.sql` still has older function bodies. The apply order overrides them, but the copy should be cleaned up.
- **README:** the booking sequence described in `README.md` (five steps) is older than the current order (Date → Shift → Documents → Done).
- **Migration history:** see §12 for the migrations applied live without a matching repository file.

---

## 18. File map (key files)

| File | Role |
|---|---|
| `public/index.html`, `js/public/landing.js` | Landing page and chatbot entry |
| `public/auth.html`, `js/public/auth.js` | Sign-in, sign-up, forgot, reset |
| `js/core/auth.js` | Session, role resolution, patient select |
| `js/core/forms.js` | Profile field definitions and required-field checks |
| `js/core/documents.js` | Upload validation, document readiness |
| `js/core/i18n.js` | EN/TL strings and language switch |
| `js/core/chatbot.js` | Chatbot rules, typo handling, rendering |
| `js/patient/panel.js` | Patient Panel: booking, tracker, records |
| `js/staff/panel.js` | Staff Panel: appointments, attendance, recurring form, machines |
| `js/super-admin/panel.js` | Administrator Panel: dashboard, users, roles, configuration, analytics, audit |
| `js/core/reports.js` | Printable reports |
| `sql/01_schema.sql` | Table definitions |
| `sql/03_rls.sql` | RLS policies and sign-up trigger |
| `sql/04b_appointments.sql` | Appointment functions, recurring generator, attendance |
| `sql/04d_admin_analytics.sql`, `sql/04f_analytics_category_filters.sql` | Analytics functions and category filters |
| `sql/00_apply_all.sql` | Full fresh-install script |
| `sql/migrations/` | Ordered migrations 001–025 |
| `supabase/functions/admin-accounts/index.ts` | Account administration |
| `tests/smoke.mjs` | Smoke checks |
| `BUG_SCAN_REPORT.md` | Bug scan findings (historical) |

-- Reliance Dialysis Center Inc. — initial schema (exactly ten custom application tables)
-- Run this file first in the Supabase SQL Editor on a new project.
-- auth.users is Supabase's built-in authentication table and is intentionally not counted here.
-- Circular foreign keys are added in 02_constraints.sql after all tables exist.

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.patients (
  patient_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text NOT NULL,
  date_of_birth date,
  sex text,
  sex_other text,
  address text,
  barangay text,
  contact_number text,
  account_status text NOT NULL DEFAULT 'Active',
  profile_completed_at timestamptz,
  change_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff (
  staff_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text NOT NULL,
  position text NOT NULL DEFAULT 'Dialysis Nurse',
  role text NOT NULL DEFAULT 'staff',
  contact_number text,
  account_status text NOT NULL DEFAULT 'Active',
  permissions jsonb NOT NULL DEFAULT '{"verify_documents":true,"manage_appointments":true,"manage_machines":true,"record_sessions":true,"release_records":true}'::jsonb,
  last_login_at timestamptz,
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.patient_medical_profiles (
  medical_profile_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL UNIQUE REFERENCES public.patients(patient_id) ON DELETE CASCADE,
  height numeric,
  weight numeric,
  blood_type text,
  allergy_other text,
  diagnosis text,
  condition_other text,
  surgery_other text,
  frequency_other text,
  recurring_days text[] NOT NULL DEFAULT '{}'::text[],
  preferred_time text,
  preferred_time_other text,
  correction_request_notes text,
  change_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  profile_updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  profile_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.patient_documents (
  document_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(patient_id) ON DELETE CASCADE,
  document_type text NOT NULL,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size bigint,
  mime_type text,
  storage_bucket text NOT NULL DEFAULT 'patient-documents',
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verification_status text NOT NULL DEFAULT 'Pending',
  reviewed_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  remarks text,
  is_released_to_patient boolean NOT NULL DEFAULT true,
  is_current boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  replaces_document_id uuid REFERENCES public.patient_documents(document_id) ON DELETE SET NULL,
  correction_requested boolean NOT NULL DEFAULT false,
  correction_notes text,
  correction_requested_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL,
  correction_requested_at timestamptz,
  is_outdated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dialysis_machines (
  machine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_code text NOT NULL UNIQUE,
  machine_name text NOT NULL,
  machine_status text NOT NULL DEFAULT 'Available',
  description text,
  maintenance_remarks text,
  schedule_config jsonb,
  daily_capacity integer NOT NULL DEFAULT 3,
  is_active boolean NOT NULL DEFAULT true,
  maintenance_started_at timestamptz,
  maintenance_ends_at timestamptz,
  last_service_date date,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.machine_slots (
  machine_slot_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_id uuid NOT NULL REFERENCES public.dialysis_machines(machine_id) ON DELETE CASCADE,
  schedule_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  slot_status text NOT NULL DEFAULT 'Available',
  slot_key text NOT NULL DEFAULT 'Legacy',
  slot_label text,
  appointment_id uuid UNIQUE,
  capacity_source text NOT NULL DEFAULT 'Generated',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.appointments (
  appointment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(patient_id) ON DELETE CASCADE,
  machine_slot_id uuid UNIQUE,
  processed_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL,
  requested_date date NOT NULL,
  requested_time text NOT NULL,
  requested_start_time time,
  requested_end_time time,
  confirmed_date date,
  confirmed_start_time time,
  confirmed_end_time time,
  appointment_status text NOT NULL DEFAULT 'Pending',
  staff_remarks text,
  recurrence_group_id uuid,
  is_recurring boolean NOT NULL DEFAULT false,
  is_cancelled boolean NOT NULL DEFAULT false,
  cancelled_at timestamptz,
  cancellation_reason text,
  cancelled_by_role text,
  reschedule_requested boolean NOT NULL DEFAULT false,
  reschedule_notes text,
  attendance_flag text NOT NULL DEFAULT 'Scheduled',
  attendance_recorded_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL,
  attendance_recorded_at timestamptz,
  status_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  request_type text NOT NULL DEFAULT 'New',
  original_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  reschedule_request jsonb NOT NULL DEFAULT '{}'::jsonb,
  cancellation_request jsonb NOT NULL DEFAULT '{}'::jsonb,
  correction_request jsonb NOT NULL DEFAULT '{}'::jsonb,
  machine_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dialysis_sessions (
  session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid UNIQUE REFERENCES public.appointments(appointment_id) ON DELETE SET NULL,
  patient_id uuid NOT NULL REFERENCES public.patients(patient_id) ON DELETE CASCADE,
  machine_id uuid NOT NULL REFERENCES public.dialysis_machines(machine_id) ON DELETE RESTRICT,
  recorded_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL,
  treatment_date date NOT NULL,
  actual_start_time time NOT NULL,
  actual_end_time time NOT NULL,
  pre_dialysis_weight numeric,
  post_dialysis_weight numeric,
  blood_pressure_pre text,
  blood_pressure_post text,
  ultrafiltration_volume numeric,
  session_status text NOT NULL DEFAULT 'Completed',
  is_released_to_patient boolean NOT NULL DEFAULT false,
  released_at timestamptz,
  released_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL,
  released_remarks text,
  patient_visible_notes text,
  treatment_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  notification_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  notification_type text NOT NULL DEFAULT 'System',
  related_appointment_id uuid REFERENCES public.appointments(appointment_id) ON DELETE SET NULL,
  related_document_id uuid REFERENCES public.patient_documents(document_id) ON DELETE SET NULL,
  related_session_id uuid REFERENCES public.dialysis_sessions(session_id) ON DELETE SET NULL,
  related_patient_id uuid REFERENCES public.patients(patient_id) ON DELETE SET NULL,
  destination jsonb NOT NULL DEFAULT '{}'::jsonb,
  action_label text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  actor_name text,
  actor_role text,
  activity text NOT NULL,
  affected_module text NOT NULL,
  affected_record_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  severity text NOT NULL DEFAULT 'Info',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Reliance Dialysis Center Inc. — idempotent column, relationship, constraint and index upgrade
-- This file preserves existing rows. Run after 01_schema.sql.

-- Add columns that extend the ten approved tables without creating an eleventh table.
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS sex_other text;
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS profile_completed_at timestamptz;
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS change_history jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS deactivated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS deactivated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.staff ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS allergy_other text;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS condition_other text;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS surgery_other text;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS frequency_other text;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS preferred_time_other text;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS change_history jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS profile_updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.patient_medical_profiles ADD COLUMN IF NOT EXISTS profile_completed_at timestamptz;

ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS storage_bucket text NOT NULL DEFAULT 'patient-documents';
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS is_current boolean NOT NULL DEFAULT true;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS replaces_document_id uuid;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS correction_requested boolean NOT NULL DEFAULT false;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS correction_notes text;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS correction_requested_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS correction_requested_at timestamptz;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS is_outdated boolean NOT NULL DEFAULT false;
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.patient_documents ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS requested_start_time time;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS requested_end_time time;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS attendance_recorded_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS attendance_recorded_at timestamptz;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS request_type text NOT NULL DEFAULT 'New';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS original_details jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS reschedule_request jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS cancellation_request jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS correction_request jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS machine_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS daily_capacity integer NOT NULL DEFAULT 3;
ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS maintenance_started_at timestamptz;
ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS maintenance_ends_at timestamptz;
ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS last_service_date date;
ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.dialysis_machines ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.machine_slots ADD COLUMN IF NOT EXISTS slot_key text NOT NULL DEFAULT 'Legacy';
ALTER TABLE public.machine_slots ADD COLUMN IF NOT EXISTS slot_label text;
ALTER TABLE public.machine_slots ADD COLUMN IF NOT EXISTS appointment_id uuid UNIQUE;
ALTER TABLE public.machine_slots ADD COLUMN IF NOT EXISTS capacity_source text NOT NULL DEFAULT 'Generated';

ALTER TABLE public.dialysis_sessions ADD COLUMN IF NOT EXISTS released_at timestamptz;
ALTER TABLE public.dialysis_sessions ADD COLUMN IF NOT EXISTS released_by uuid REFERENCES public.staff(staff_id) ON DELETE SET NULL;
ALTER TABLE public.dialysis_sessions ADD COLUMN IF NOT EXISTS released_remarks text;
ALTER TABLE public.dialysis_sessions ADD COLUMN IF NOT EXISTS patient_visible_notes text;
ALTER TABLE public.dialysis_sessions ALTER COLUMN is_released_to_patient SET DEFAULT false;

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_document_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_session_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_patient_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS destination jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS action_label text;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS read_at timestamptz;

ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_email text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_name text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_role text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'Info';

-- Backfill structured columns from existing records.
UPDATE public.patient_documents d
SET uploaded_by = p.user_id,
    storage_bucket = COALESCE(d.storage_bucket, 'patient-documents'),
    is_current = COALESCE(d.is_current, true),
    version = COALESCE(d.version, 1)
FROM public.patients p
WHERE p.patient_id = d.patient_id AND d.uploaded_by IS NULL;

UPDATE public.appointments a
SET submitted_by = p.user_id,
    request_type = COALESCE(a.request_type, 'New'),
    requested_start_time = CASE a.requested_time
      WHEN 'Morning' THEN '08:00'::time WHEN 'Midday' THEN '11:00'::time
      WHEN 'Afternoon' THEN '14:00'::time ELSE a.requested_start_time END,
    requested_end_time = CASE a.requested_time
      WHEN 'Morning' THEN '11:00'::time WHEN 'Midday' THEN '14:00'::time
      WHEN 'Afternoon' THEN '17:00'::time ELSE a.requested_end_time END
FROM public.patients p
WHERE p.patient_id = a.patient_id AND a.submitted_by IS NULL;

UPDATE public.appointments a
SET original_details = jsonb_build_object(
  'requested_date', a.requested_date, 'requested_time', a.requested_time,
  'confirmed_date', a.confirmed_date, 'confirmed_start_time', a.confirmed_start_time,
  'confirmed_end_time', a.confirmed_end_time, 'machine_slot_id', a.machine_slot_id
)
WHERE a.original_details = '{}'::jsonb;

UPDATE public.machine_slots
SET slot_key = CASE
      WHEN start_time = '08:00'::time AND end_time = '11:00'::time THEN 'Morning'
      WHEN start_time = '11:00'::time AND end_time = '14:00'::time THEN 'Midday'
      WHEN start_time = '14:00'::time AND end_time = '17:00'::time THEN 'Afternoon'
      ELSE 'Custom' END,
    slot_label = CASE
      WHEN start_time = '08:00'::time AND end_time = '11:00'::time THEN '8:00 AM – 11:00 AM'
      WHEN start_time = '11:00'::time AND end_time = '14:00'::time THEN '11:00 AM – 2:00 PM'
      WHEN start_time = '14:00'::time AND end_time = '17:00'::time THEN '2:00 PM – 5:00 PM'
      ELSE to_char(start_time, 'HH12:MI AM') || ' – ' || to_char(end_time, 'HH12:MI AM') END,
    capacity_source = 'Legacy'
WHERE slot_key = 'Legacy';

UPDATE public.machine_slots ms
SET appointment_id = a.appointment_id
FROM public.appointments a
WHERE a.machine_slot_id = ms.machine_slot_id AND ms.appointment_id IS NULL;

UPDATE public.appointments a
SET machine_snapshot = jsonb_build_object('machine_code', m.machine_code, 'machine_name', m.machine_name, 'schedule_date', ms.schedule_date)
FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id = ms.machine_id
WHERE a.machine_slot_id = ms.machine_slot_id AND a.machine_snapshot = '{}'::jsonb;

-- Refresh check constraints while retaining the four allowed appointment statuses only.
ALTER TABLE public.patients DROP CONSTRAINT IF EXISTS patients_sex_check;
ALTER TABLE public.patients ADD CONSTRAINT patients_sex_check CHECK (sex IS NULL OR sex IN ('Male','Female','Prefer not to say','Other'));

ALTER TABLE public.dialysis_machines DROP CONSTRAINT IF EXISTS dialysis_machines_machine_status_check;
ALTER TABLE public.dialysis_machines ADD CONSTRAINT dialysis_machines_machine_status_check CHECK (machine_status IN ('Available','Occupied','Maintenance','Offline','Unavailable'));
ALTER TABLE public.dialysis_machines DROP CONSTRAINT IF EXISTS dialysis_machines_daily_capacity_check;
ALTER TABLE public.dialysis_machines ADD CONSTRAINT dialysis_machines_daily_capacity_check CHECK (daily_capacity > 0);

ALTER TABLE public.machine_slots DROP CONSTRAINT IF EXISTS machine_slots_slot_status_check;
ALTER TABLE public.machine_slots ADD CONSTRAINT machine_slots_slot_status_check CHECK (slot_status IN ('Available','Reserved','Booked','Completed','Maintenance','Cancelled'));
ALTER TABLE public.machine_slots DROP CONSTRAINT IF EXISTS chk_slot_time_order;
ALTER TABLE public.machine_slots ADD CONSTRAINT chk_slot_time_order CHECK (end_time > start_time);
ALTER TABLE public.machine_slots DROP CONSTRAINT IF EXISTS excl_machine_slot_no_overlap;
ALTER TABLE public.machine_slots ADD CONSTRAINT excl_machine_slot_no_overlap
  EXCLUDE USING gist (
    machine_id WITH =,
    schedule_date WITH =,
    tsrange(('2000-01-01'::date + start_time), ('2000-01-01'::date + end_time), '[)') WITH &&
  ) WHERE (slot_status IN ('Available','Reserved','Booked','Maintenance'));

ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_appointment_status_check;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_appointment_status_check CHECK (appointment_status IN ('Pending','Under Review','Confirmed','Rejected'));
ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_attendance_flag_check;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_attendance_flag_check CHECK (attendance_flag IN ('Scheduled','Attended','No-Show','Cancelled'));
ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_request_type_check;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_request_type_check CHECK (request_type IN ('New','Reschedule'));

ALTER TABLE public.patient_documents DROP CONSTRAINT IF EXISTS patient_documents_document_type_check;
ALTER TABLE public.patient_documents ADD CONSTRAINT patient_documents_document_type_check CHECK (document_type IN ('Nephrologist''s Endorsement','Medical Abstract','Latest Laboratory Results','Valid Identification','Authorized Medical Record'));
ALTER TABLE public.patient_documents DROP CONSTRAINT IF EXISTS patient_documents_verification_status_check;
ALTER TABLE public.patient_documents ADD CONSTRAINT patient_documents_verification_status_check CHECK (verification_status IN ('Pending','Verified','Needs Correction','Rejected'));
ALTER TABLE public.patient_documents DROP CONSTRAINT IF EXISTS patient_documents_version_check;
ALTER TABLE public.patient_documents ADD CONSTRAINT patient_documents_version_check CHECK (version > 0);

ALTER TABLE public.dialysis_sessions DROP CONSTRAINT IF EXISTS dialysis_sessions_session_status_check;
ALTER TABLE public.dialysis_sessions ADD CONSTRAINT dialysis_sessions_session_status_check CHECK (session_status IN ('In Progress','Completed','Terminated Early'));

ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_role_check;
ALTER TABLE public.staff ADD CONSTRAINT staff_role_check CHECK (role IN ('staff','super_admin'));
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_account_status_check;
ALTER TABLE public.staff ADD CONSTRAINT staff_account_status_check CHECK (account_status IN ('Active','Inactive'));
ALTER TABLE public.patients DROP CONSTRAINT IF EXISTS patients_account_status_check;
ALTER TABLE public.patients ADD CONSTRAINT patients_account_status_check CHECK (account_status IN ('Active','Inactive'));
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_severity_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_severity_check CHECK (severity IN ('Info','Warning','Critical'));

-- Circular / optional foreign keys (safe for both fresh and upgraded databases).
DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='appointments_machine_slot_id_fkey') THEN
    ALTER TABLE public.appointments ADD CONSTRAINT appointments_machine_slot_id_fkey FOREIGN KEY (machine_slot_id) REFERENCES public.machine_slots(machine_slot_id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='machine_slots_appointment_id_fkey') THEN
    ALTER TABLE public.machine_slots ADD CONSTRAINT machine_slots_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES public.appointments(appointment_id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='patient_documents_replaces_document_id_fkey') THEN
    ALTER TABLE public.patient_documents ADD CONSTRAINT patient_documents_replaces_document_id_fkey FOREIGN KEY (replaces_document_id) REFERENCES public.patient_documents(document_id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='notifications_related_document_id_fkey') THEN
    ALTER TABLE public.notifications ADD CONSTRAINT notifications_related_document_id_fkey FOREIGN KEY (related_document_id) REFERENCES public.patient_documents(document_id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='notifications_related_session_id_fkey') THEN
    ALTER TABLE public.notifications ADD CONSTRAINT notifications_related_session_id_fkey FOREIGN KEY (related_session_id) REFERENCES public.dialysis_sessions(session_id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='notifications_related_patient_id_fkey') THEN
    ALTER TABLE public.notifications ADD CONSTRAINT notifications_related_patient_id_fkey FOREIGN KEY (related_patient_id) REFERENCES public.patients(patient_id) ON DELETE SET NULL;
  END IF;
END $fk$;

-- Uniqueness and performance indexes.
CREATE UNIQUE INDEX IF NOT EXISTS appointments_one_active_request_per_patient_slot
  ON public.appointments (patient_id, requested_date, requested_time)
  WHERE is_cancelled = false AND appointment_status IN ('Pending','Under Review','Confirmed');
CREATE UNIQUE INDEX IF NOT EXISTS patient_documents_one_current_per_type
  ON public.patient_documents (patient_id, document_type)
  WHERE is_current = true AND document_type <> 'Authorized Medical Record';
CREATE UNIQUE INDEX IF NOT EXISTS machine_slots_one_capacity_per_machine_slot
  ON public.machine_slots (machine_id, schedule_date, slot_key) WHERE slot_status <> 'Cancelled';
CREATE INDEX IF NOT EXISTS idx_appointments_date_time ON public.appointments (requested_date, requested_time);
CREATE INDEX IF NOT EXISTS idx_appointments_status_date ON public.appointments (appointment_status, requested_date);
CREATE INDEX IF NOT EXISTS idx_appointments_reschedule ON public.appointments (reschedule_requested) WHERE reschedule_requested = true;
CREATE INDEX IF NOT EXISTS idx_appointments_cancellation ON public.appointments (is_cancelled, cancelled_at);
CREATE INDEX IF NOT EXISTS idx_machine_slots_date_key ON public.machine_slots (schedule_date, slot_key, slot_status);
CREATE INDEX IF NOT EXISTS idx_machines_active_status ON public.dialysis_machines (is_active, machine_status);
CREATE INDEX IF NOT EXISTS idx_documents_current_type ON public.patient_documents (patient_id, document_type, is_current);
CREATE INDEX IF NOT EXISTS idx_documents_verification ON public.patient_documents (verification_status, reviewed_at);
CREATE INDEX IF NOT EXISTS idx_sessions_release_date ON public.dialysis_sessions (is_released_to_patient, treatment_date DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_destination ON public.notifications USING gin (destination jsonb_path_ops);
CREATE INDEX IF NOT EXISTS idx_notifications_type ON public.notifications (notification_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON public.audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_activity ON public.audit_logs (activity);
CREATE INDEX IF NOT EXISTS idx_audit_logs_config ON public.audit_logs (created_at DESC) WHERE affected_module = 'System Configuration';
CREATE INDEX IF NOT EXISTS idx_patients_name ON public.patients (full_name);
CREATE INDEX IF NOT EXISTS idx_staff_status_role ON public.staff (account_status, role);

-- Reliance Dialysis Center Inc. — protected role helpers, audit triggers, RLS policies and table privileges
-- Run after 02_constraints.sql.

CREATE OR REPLACE FUNCTION public.app_today()
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT (now() AT TIME ZONE 'Asia/Manila')::date; $$;

CREATE OR REPLACE FUNCTION public.current_patient_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT patient_id FROM public.patients WHERE user_id = auth.uid() AND account_status = 'Active' LIMIT 1; $$;

CREATE OR REPLACE FUNCTION public.current_staff_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT staff_id FROM public.staff WHERE user_id = auth.uid() AND account_status = 'Active' LIMIT 1; $$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND account_status = 'Active' AND role IN ('staff','super_admin')); $$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND account_status = 'Active' AND role = 'super_admin'); $$;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT COALESCE((SELECT (permissions ->> p_permission)::boolean FROM public.staff WHERE user_id = auth.uid() AND account_status = 'Active' AND role IN ('staff','super_admin')), false) OR public.is_super_admin(); $$;

CREATE OR REPLACE FUNCTION public.current_actor()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'user_id', u.id, 'email', u.email,
      'name', COALESCE(NULLIF(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1)),
      'role', COALESCE((SELECT role FROM public.staff s WHERE s.user_id = u.id), 'patient')
    ) FROM auth.users u WHERE u.id = auth.uid()
  ), jsonb_build_object('user_id', auth.uid(), 'email', null, 'name', 'System', 'role', 'service'));
$$;

CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_activity text, p_module text, p_record_id text DEFAULT NULL, p_details jsonb DEFAULT '{}'::jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_id uuid; v_actor jsonb := public.current_actor();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role', p_activity, p_module, p_record_id, COALESCE(p_details, '{}'::jsonb))
  RETURNING audit_id INTO v_id;
  RETURN v_id;
END $$;

DROP FUNCTION IF EXISTS public.notify_all_staff(text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.notify_all_staff(
  p_title text, p_message text, p_type text DEFAULT 'Appointment',
  p_appointment_id uuid DEFAULT NULL, p_destination jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.notifications (recipient_user_id, title, message, notification_type, related_appointment_id, destination, action_label)
  SELECT s.user_id, p_title, p_message, p_type, p_appointment_id,
         CASE WHEN p_destination = '{}'::jsonb AND p_appointment_id IS NOT NULL
              THEN jsonb_build_object('panel','staff','section','appointment-management','appointment_id',p_appointment_id)
              ELSE COALESCE(p_destination,'{}'::jsonb) END,
         'Open appointment'
  FROM public.staff s WHERE s.account_status = 'Active' AND s.role = 'staff';
END $$;

CREATE OR REPLACE FUNCTION public.write_notification(
  p_recipient uuid, p_title text, p_message text, p_type text DEFAULT 'System',
  p_appointment_id uuid DEFAULT NULL, p_document_id uuid DEFAULT NULL,
  p_session_id uuid DEFAULT NULL, p_patient_id uuid DEFAULT NULL,
  p_destination jsonb DEFAULT '{}'::jsonb, p_action_label text DEFAULT 'Open record'
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.notifications (
    recipient_user_id, title, message, notification_type, related_appointment_id,
    related_document_id, related_session_id, related_patient_id, destination, action_label
  ) VALUES (
    p_recipient, p_title, p_message, p_type, p_appointment_id,
    p_document_id, p_session_id, p_patient_id, COALESCE(p_destination,'{}'::jsonb), p_action_label
  ) RETURNING notification_id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $$
DECLARE v_role text; v_name text; v_staff_id uuid;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data ->> 'intended_role', 'patient');
  v_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));

  IF v_role = 'patient' THEN
    INSERT INTO public.patients (user_id, email, full_name)
    VALUES (NEW.id, NEW.email, v_name) ON CONFLICT (user_id) DO NOTHING;

    PERFORM public.write_notification(
      NEW.id, 'Welcome to Reliance Dialysis Center Inc.',
      'Your patient account has been created. Complete your Personal and Medical Profile before booking.',
      'Welcome', NULL, NULL, NULL, NULL,
      jsonb_build_object('panel','patient','section','dashboard'), 'Open dashboard'
    );

    INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
    VALUES (NEW.id, NEW.email, v_name, 'patient', 'Patient Account Registered', 'Authentication', NEW.id::text,
            jsonb_build_object('email', NEW.email, 'full_name', v_name));
  ELSIF v_role IN ('staff','super_admin') THEN
    INSERT INTO public.staff (
      user_id, email, full_name, position, role, contact_number, account_status, permissions, created_by
    ) VALUES (
      NEW.id, NEW.email, v_name,
      COALESCE(NEW.raw_user_meta_data ->> 'position', 'Dialysis Nurse'), v_role,
      NEW.raw_user_meta_data ->> 'contact_number', 'Active',
      COALESCE((NEW.raw_user_meta_data -> 'permissions')::jsonb,
               '{"verify_documents":true,"manage_appointments":true,"manage_machines":true,"record_sessions":true,"release_records":true}'::jsonb),
      NEW.id
    ) ON CONFLICT (user_id) DO UPDATE SET
      email = EXCLUDED.email, full_name = EXCLUDED.full_name,
      position = EXCLUDED.position, role = EXCLUDED.role,
      contact_number = EXCLUDED.contact_number, account_status = 'Active'
    RETURNING staff_id INTO v_staff_id;

    INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
    VALUES (NEW.id, NEW.email, v_name, v_role, 'Account Created', 'Authentication', NEW.id::text,
            jsonb_build_object('email', NEW.email, 'full_name', v_name, 'role', v_role));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.record_profile_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_before jsonb; v_after jsonb; v_entry jsonb;
BEGIN
  v_before := to_jsonb(OLD) - 'updated_at' - 'change_history';
  v_after := to_jsonb(NEW) - 'updated_at' - 'change_history';
  v_entry := jsonb_build_object('timestamp', now(), 'actor_user_id', auth.uid(), 'before', v_before, 'after', v_after);
  NEW.change_history := COALESCE(OLD.change_history, '[]'::jsonb) || jsonb_build_array(v_entry);
  NEW.updated_at := now();
  IF TG_TABLE_NAME = 'patient_medical_profiles' THEN NEW.profile_updated_by := auth.uid(); END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.audit_row_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_actor jsonb := public.current_actor(); v_module text; v_record text; v_before jsonb;
BEGIN
  v_module := CASE TG_TABLE_NAME WHEN 'patients' THEN 'Patient Information' WHEN 'patient_medical_profiles' THEN 'Medical Profile' ELSE 'Records' END;
  v_before := CASE WHEN TG_OP = 'INSERT' THEN NULL::jsonb ELSE to_jsonb(OLD) - 'change_history' END;
  v_record := COALESCE((to_jsonb(NEW) ->> 'patient_id'), (to_jsonb(NEW) ->> 'medical_profile_id'));
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (
    auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    TG_OP || ' ' || v_module, v_module, v_record,
    jsonb_build_object('before', v_before, 'after', to_jsonb(NEW) - 'change_history', 'table', TG_TABLE_NAME)
  );
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.protect_patient_sensitive_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_active_staff() THEN
    NEW.patient_id := OLD.patient_id; NEW.user_id := OLD.user_id; NEW.email := OLD.email;
    NEW.account_status := OLD.account_status; NEW.created_at := OLD.created_at;
    NEW.deactivated_at := OLD.deactivated_at; NEW.deactivated_by := OLD.deactivated_by;
    NEW.last_login_at := OLD.last_login_at; NEW.change_history := OLD.change_history;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.protect_staff_role_changes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.staff_id IS DISTINCT FROM OLD.staff_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Protected staff identity fields cannot be changed.';
  END IF;
  IF NEW.user_id = auth.uid() AND (
    NEW.role IS DISTINCT FROM OLD.role OR NEW.account_status IS DISTINCT FROM OLD.account_status OR NEW.permissions IS DISTINCT FROM OLD.permissions
  ) THEN
    RAISE EXCEPTION 'You cannot change your own role, account status, or permissions.';
  END IF;
  IF NOT public.is_super_admin() AND (
    NEW.role IS DISTINCT FROM OLD.role OR NEW.account_status IS DISTINCT FROM OLD.account_status OR NEW.permissions IS DISTINCT FROM OLD.permissions
  ) THEN
    RAISE EXCEPTION 'Only an Administrator can modify staff roles, status, or permissions.';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.protect_notification_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.recipient_user_id = auth.uid() THEN
    NEW.recipient_user_id := OLD.recipient_user_id; NEW.title := OLD.title; NEW.message := OLD.message;
    NEW.notification_type := OLD.notification_type; NEW.related_appointment_id := OLD.related_appointment_id;
    NEW.related_document_id := OLD.related_document_id; NEW.related_session_id := OLD.related_session_id;
    NEW.related_patient_id := OLD.related_patient_id; NEW.destination := OLD.destination;
    NEW.action_label := OLD.action_label; NEW.created_at := OLD.created_at;
    IF NEW.is_read AND NOT OLD.is_read THEN NEW.read_at := now(); END IF;
    IF NOT NEW.is_read THEN NEW.read_at := NULL; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.protect_audit_logs()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Audit logs are append-only and cannot be modified.';
  END IF;
  RETURN NULL;
END $$;

DO $triggers$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['patients','staff','patient_medical_profiles','patient_documents','appointments','dialysis_machines','machine_slots','dialysis_sessions'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t, t);
  END LOOP;
  DROP TRIGGER IF EXISTS trg_patients_record_change ON public.patients;
  CREATE TRIGGER trg_patients_record_change BEFORE UPDATE ON public.patients FOR EACH ROW EXECUTE FUNCTION public.record_profile_change();
  DROP TRIGGER IF EXISTS trg_medical_profiles_record_change ON public.patient_medical_profiles;
  CREATE TRIGGER trg_medical_profiles_record_change BEFORE UPDATE ON public.patient_medical_profiles FOR EACH ROW EXECUTE FUNCTION public.record_profile_change();
  DROP TRIGGER IF EXISTS trg_patients_audit ON public.patients;
  CREATE TRIGGER trg_patients_audit AFTER UPDATE ON public.patients FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();
  DROP TRIGGER IF EXISTS trg_medical_profiles_audit ON public.patient_medical_profiles;
  CREATE TRIGGER trg_medical_profiles_audit AFTER INSERT OR UPDATE ON public.patient_medical_profiles FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();
  DROP TRIGGER IF EXISTS trg_protect_patient ON public.patients;
  CREATE TRIGGER trg_protect_patient BEFORE UPDATE ON public.patients FOR EACH ROW EXECUTE FUNCTION public.protect_patient_sensitive_fields();
  DROP TRIGGER IF EXISTS trg_protect_staff_role ON public.staff;
  CREATE TRIGGER trg_protect_staff_role BEFORE UPDATE ON public.staff FOR EACH ROW EXECUTE FUNCTION public.protect_staff_role_changes();
  DROP TRIGGER IF EXISTS trg_protect_notification ON public.notifications;
  CREATE TRIGGER trg_protect_notification BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.protect_notification_update();
  DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
  CREATE TRIGGER trg_audit_logs_immutable BEFORE UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.protect_audit_logs();
END $triggers$;

-- Replace all public-table policies with the final least-privilege policy set.
DO $policies$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $policies$;

ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_medical_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dialysis_machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dialysis_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY patients_select ON public.patients FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_active_staff());
CREATE POLICY patients_update ON public.patients FOR UPDATE TO authenticated
  USING ((user_id = auth.uid() AND account_status = 'Active') OR public.is_active_staff())
  WITH CHECK ((user_id = auth.uid() AND account_status = 'Active') OR public.is_active_staff());

CREATE POLICY staff_select ON public.staff FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_active_staff());
CREATE POLICY staff_update ON public.staff FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_super_admin());

CREATE POLICY medical_profiles_select ON public.patient_medical_profiles FOR SELECT TO authenticated
  USING (patient_id = public.current_patient_id() OR public.is_active_staff());
CREATE POLICY medical_profiles_insert ON public.patient_medical_profiles FOR INSERT TO authenticated
  WITH CHECK (patient_id = public.current_patient_id() OR public.is_active_staff());
CREATE POLICY medical_profiles_update ON public.patient_medical_profiles FOR UPDATE TO authenticated
  USING (patient_id = public.current_patient_id() OR public.is_active_staff())
  WITH CHECK (patient_id = public.current_patient_id() OR public.is_active_staff());

CREATE POLICY documents_select ON public.patient_documents FOR SELECT TO authenticated
  USING ((patient_id = public.current_patient_id() AND is_released_to_patient = true) OR public.is_active_staff());

CREATE POLICY appointments_select ON public.appointments FOR SELECT TO authenticated
  USING (patient_id = public.current_patient_id() OR public.is_active_staff());

CREATE POLICY machines_select ON public.dialysis_machines FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY machine_slots_select ON public.machine_slots FOR SELECT TO authenticated
  USING (public.is_active_staff());

CREATE POLICY sessions_select ON public.dialysis_sessions FOR SELECT TO authenticated
  USING ((patient_id = public.current_patient_id() AND is_released_to_patient = true) OR public.is_active_staff());

CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (recipient_user_id = auth.uid() OR public.is_super_admin());
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE TO authenticated
  USING (recipient_user_id = auth.uid()) WITH CHECK (recipient_user_id = auth.uid());

CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_super_admin() OR user_id = auth.uid());

-- Table privileges: all writes that require business rules go through SECURITY DEFINER RPCs.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
GRANT SELECT ON public.patients, public.staff, public.patient_medical_profiles, public.patient_documents,
  public.appointments, public.dialysis_machines, public.machine_slots, public.dialysis_sessions,
  public.notifications, public.audit_logs TO authenticated;
GRANT UPDATE ON public.patients TO authenticated;
GRANT INSERT, UPDATE ON public.patient_medical_profiles TO authenticated;
GRANT UPDATE ON public.notifications TO authenticated;

-- Internal helpers are not directly callable by ordinary users.
REVOKE EXECUTE ON FUNCTION public.notify_all_staff(text,text,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.write_notification(uuid,text,text,text,uuid,uuid,uuid,uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.current_actor() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.audit_row_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_profile_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_patient_sensitive_fields() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_staff_role_changes() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_notification_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_audit_logs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_all_staff(text,text,text,uuid,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.write_notification(uuid,text,text,text,uuid,uuid,uuid,uuid,jsonb,text) TO service_role;

DO $grants$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'app_today()','current_patient_id()','current_staff_id()','is_active_staff()','is_super_admin()',
    'has_staff_permission(text)','log_audit_event(text,text,text,jsonb)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
END $grants$;

-- Reliance Dialysis Center Inc. — private Supabase Storage buckets and object policies
-- No public URLs are used. The frontend uses short-lived signed URLs after these policies authorize access.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('patient-documents', 'patient-documents', false, 10485760, ARRAY['application/pdf','image/jpeg','image/png','image/webp']),
  ('authorized-medical-files', 'authorized-medical-files', false, 10485760, ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.can_read_storage_object(p_bucket text, p_object_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF p_bucket = 'patient-documents' THEN
    RETURN public.is_active_staff()
      OR (public.current_patient_id() IS NOT NULL AND (storage.foldername(p_object_name))[1] = auth.uid()::text);
  ELSIF p_bucket = 'authorized-medical-files' THEN
    RETURN public.is_active_staff() OR EXISTS (
      SELECT 1
      FROM public.patient_documents d JOIN public.patients p ON p.patient_id = d.patient_id
      WHERE d.storage_bucket = 'authorized-medical-files' AND d.file_path = p_object_name
        AND d.is_released_to_patient = true AND p.user_id = auth.uid() AND p.account_status = 'Active'
    );
  END IF;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.can_write_patient_storage_object(p_bucket text, p_object_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF p_bucket <> 'patient-documents' THEN RETURN false; END IF;
  IF public.is_active_staff() THEN RETURN true; END IF;
  RETURN public.current_patient_id() IS NOT NULL
    AND p_object_name NOT LIKE '%..%'
    AND (storage.foldername(p_object_name))[1] = auth.uid()::text;
END $$;

CREATE OR REPLACE FUNCTION public.can_write_authorized_storage_object(p_bucket text, p_object_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $$
DECLARE v_folder text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF p_bucket <> 'authorized-medical-files' OR NOT public.is_active_staff() THEN RETURN false; END IF;
  v_folder := (storage.foldername(p_object_name))[1];
  RETURN p_object_name NOT LIKE '%..%'
    AND EXISTS (SELECT 1 FROM public.patients p WHERE p.user_id::text = v_folder);
END $$;

CREATE OR REPLACE FUNCTION public.can_delete_storage_object(p_bucket text, p_object_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $$
BEGIN
  RETURN auth.uid() IS NOT NULL
    AND p_bucket IN ('patient-documents','authorized-medical-files')
    AND public.is_active_staff();
END $$;

-- Supabase enables RLS on storage.objects by default. Creating policies is supported;
-- changing ownership or toggling RLS on the managed table is not required.

DROP POLICY IF EXISTS patient_docs_storage_select ON storage.objects;
DROP POLICY IF EXISTS patient_docs_storage_insert ON storage.objects;
DROP POLICY IF EXISTS patient_docs_storage_update ON storage.objects;
DROP POLICY IF EXISTS patient_docs_storage_delete ON storage.objects;
DROP POLICY IF EXISTS reliance_private_docs_select ON storage.objects;
DROP POLICY IF EXISTS reliance_private_docs_insert ON storage.objects;
DROP POLICY IF EXISTS reliance_private_docs_update ON storage.objects;
DROP POLICY IF EXISTS reliance_private_docs_delete ON storage.objects;

CREATE POLICY reliance_private_docs_select ON storage.objects FOR SELECT TO authenticated
  USING (public.can_read_storage_object(bucket_id, name));

CREATE POLICY reliance_private_docs_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    public.can_write_patient_storage_object(bucket_id, name)
    OR public.can_write_authorized_storage_object(bucket_id, name)
  );

CREATE POLICY reliance_private_docs_update ON storage.objects FOR UPDATE TO authenticated
  USING (
    public.can_write_patient_storage_object(bucket_id, name)
    OR public.can_write_authorized_storage_object(bucket_id, name)
  )
  WITH CHECK (
    public.can_write_patient_storage_object(bucket_id, name)
    OR public.can_write_authorized_storage_object(bucket_id, name)
  );

CREATE POLICY reliance_private_docs_delete ON storage.objects FOR DELETE TO authenticated
  USING (public.can_delete_storage_object(bucket_id, name));

DO $grants$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'can_read_storage_object(text,text)','can_write_patient_storage_object(text,text)',
    'can_write_authorized_storage_object(text,text)','can_delete_storage_object(text,text)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
END $grants$;

-- Reliance Dialysis Center Inc. — system configuration, generated capacity and atomic availability
-- Design note: system configuration is stored as an append-only snapshot in AUDIT_LOGS.details.
-- This preserves the exactly-ten-table rule and gives a complete configuration audit trail.

CREATE OR REPLACE FUNCTION public.default_system_config()
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'version', 1,
    'timezone', 'Asia/Manila',
    'operating_days', jsonb_build_array(1,2,3,4,5,6),
    'operating_hours', jsonb_build_object('open','08:00','close','17:00'),
    'time_slots', jsonb_build_array(
      jsonb_build_object('id','Morning','label','Morning','display','8:00 AM – 11:00 AM','start_time','08:00','end_time','11:00','capacity_per_machine',1),
      jsonb_build_object('id','Midday','label','Midday','display','11:00 AM – 2:00 PM','start_time','11:00','end_time','14:00','capacity_per_machine',1),
      jsonb_build_object('id','Afternoon','label','Afternoon','display','2:00 PM – 5:00 PM','start_time','14:00','end_time','17:00','capacity_per_machine',1)
    ),
    'required_document_types', jsonb_build_array('Nephrologist''s Endorsement','Valid Identification'),
    'patients_per_machine_per_day', 3,
    'require_staff_machine_assignment', true,
    'require_verified_documents_for_confirmation', true,
    'max_advance_days', 90,
    'min_lead_days', 1,
    'allow_same_day', false,
    'allow_multiple_open_requests', true,
    'max_open_requests', 6
  );
$$;

CREATE OR REPLACE FUNCTION public.get_clinic_schedule_config()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_cfg jsonb; v_default jsonb := public.default_system_config(); v_slots jsonb;
BEGIN
  SELECT details INTO v_cfg FROM public.audit_logs
  WHERE activity = 'System Configuration Updated' AND affected_module = 'System Configuration'
  ORDER BY created_at DESC, audit_id DESC LIMIT 1;

  IF v_cfg IS NULL OR v_cfg = '{}'::jsonb THEN
    SELECT schedule_config INTO v_cfg FROM public.dialysis_machines
    WHERE schedule_config IS NOT NULL ORDER BY machine_code ASC LIMIT 1;
  END IF;

  -- Normalize legacy/custom slot definitions so every configured slot has one patient per machine.
  v_slots := COALESCE(v_cfg -> 'time_slots', v_default -> 'time_slots');
  SELECT COALESCE(jsonb_agg(
    COALESCE((
      SELECT value FROM jsonb_array_elements(v_default -> 'time_slots')
      WHERE value ->> 'id' = slot ->> 'id' LIMIT 1
    ), '{}'::jsonb) || slot || jsonb_build_object('capacity_per_machine', 1)
    ORDER BY slot ->> 'start_time'
  ), '[]'::jsonb) INTO v_slots
  FROM jsonb_array_elements(v_slots) slot;

  RETURN v_default || COALESCE(v_cfg, '{}'::jsonb) || jsonb_build_object('time_slots', v_slots);
END $$;

CREATE OR REPLACE FUNCTION public.get_system_config()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.get_clinic_schedule_config(); $$;

CREATE OR REPLACE FUNCTION public.validate_system_config(p_config jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_days int[]; v_slot_count int; v_open time; v_close time;
  v_slot_ids text[]; v_conflicts int; v_slot_conflicts int;
BEGIN
  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' THEN
    RAISE EXCEPTION 'System configuration must be a JSON object.';
  END IF;

  SELECT array_agg(value::int ORDER BY value::int) INTO v_days
  FROM jsonb_array_elements_text(p_config -> 'operating_days');
  IF v_days IS NULL OR cardinality(v_days) = 0 OR EXISTS (SELECT 1 FROM unnest(v_days) d WHERE d < 1 OR d > 6) THEN
    RAISE EXCEPTION 'Operating days must be Monday through Saturday only; Sunday remains closed.';
  END IF;

  v_open := (p_config -> 'operating_hours' ->> 'open')::time;
  v_close := (p_config -> 'operating_hours' ->> 'close')::time;
  IF v_open IS NULL OR v_close IS NULL OR v_close <= v_open THEN
    RAISE EXCEPTION 'Clinic closing time must be later than opening time.';
  END IF;

  SELECT count(*), array_agg(value ->> 'id') INTO v_slot_count, v_slot_ids
  FROM jsonb_array_elements(p_config -> 'time_slots');
  IF v_slot_count IS NULL OR v_slot_count = 0 THEN
    RAISE EXCEPTION 'At least one appointment time slot is required.';
  END IF;
  IF (SELECT count(*) FROM unnest(v_slot_ids) s WHERE s IS NULL OR trim(s) = '') > 0 OR
     (SELECT count(DISTINCT s) FROM unnest(v_slot_ids) s) <> cardinality(v_slot_ids) THEN
    RAISE EXCEPTION 'Every time slot needs a unique identifier.';
  END IF;
  IF COALESCE((p_config ->> 'patients_per_machine_per_day')::int, 0) <> v_slot_count THEN
    RAISE EXCEPTION 'Patients per machine per day must equal the number of configured time slots (one patient per machine per time window).';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT (value ->> 'start_time')::time AS s, (value ->> 'end_time')::time AS e,
             (value ->> 'capacity_per_machine')::int AS cap,
             lag((value ->> 'end_time')::time) OVER (ORDER BY (value ->> 'start_time')::time) AS prev_e
      FROM jsonb_array_elements(p_config -> 'time_slots')
    ) t
    WHERE s IS NULL OR e IS NULL OR e <= s OR s < v_open OR e > v_close OR cap IS NULL OR cap <> 1 OR prev_e > s
  ) THEN
    RAISE EXCEPTION 'Time slots must be within operating hours, non-overlapping, and allow one patient per machine.';
  END IF;

  SELECT count(*) INTO v_conflicts FROM public.appointments a
  WHERE a.is_cancelled = false AND a.requested_date >= public.app_today()
    AND (
      NOT (EXTRACT(ISODOW FROM a.requested_date)::int = ANY(v_days))
      OR NOT (a.requested_time = ANY(v_slot_ids))
    );
  IF v_conflicts > 0 THEN
    RAISE EXCEPTION 'Configuration conflicts with % future appointment request(s). Reassign or process those requests before changing operating days or time slots.', v_conflicts;
  END IF;

  SELECT count(*) INTO v_slot_conflicts FROM public.machine_slots ms
  WHERE ms.schedule_date >= public.app_today()
    AND ms.slot_status IN ('Booked','Reserved','Maintenance')
    AND (
      NOT (EXTRACT(ISODOW FROM ms.schedule_date)::int = ANY(v_days))
      OR NOT (ms.slot_key = ANY(v_slot_ids))
    );
  IF v_slot_conflicts > 0 THEN
    RAISE EXCEPTION 'Configuration conflicts with % reserved machine slot(s). Resolve machine schedules before saving.', v_slot_conflicts;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.update_clinic_schedule_config(p_config jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_config jsonb; v_machine uuid; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only an active Administrator can update system configuration.';
  END IF;
  PERFORM public.validate_system_config(p_config);
  v_config := p_config || jsonb_build_object(
    'version', COALESCE((p_config ->> 'version')::int, 0) + 1,
    'updated_at', now(), 'updated_by', auth.uid()
  );

  INSERT INTO public.audit_logs (
    user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details, severity
  ) VALUES (
    auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'System Configuration Updated', 'System Configuration', 'clinic', v_config, 'Warning'
  );

  SELECT machine_id INTO v_machine FROM public.dialysis_machines ORDER BY machine_code ASC LIMIT 1;
  IF v_machine IS NOT NULL THEN
    UPDATE public.dialysis_machines SET schedule_config = v_config, updated_by = auth.uid() WHERE machine_id = v_machine;
  END IF;
  RETURN v_config;
END $$;

CREATE OR REPLACE FUNCTION public.update_system_config(p_config jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.update_clinic_schedule_config(p_config); $$;

CREATE OR REPLACE FUNCTION public.internal_ensure_capacity(p_start_date date, p_end_date date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_cfg jsonb := public.get_system_config(); v_days int[]; v_day date; v_slot jsonb;
  v_machine record; v_count int := 0;
BEGIN
  IF p_end_date < p_start_date OR p_end_date - p_start_date > 120 THEN
    RAISE EXCEPTION 'Capacity generation range must be between 0 and 120 days.';
  END IF;
  SELECT array_agg(value::int) INTO v_days FROM jsonb_array_elements_text(v_cfg -> 'operating_days');

  FOR v_day IN SELECT generate_series(p_start_date, p_end_date, interval '1 day')::date LOOP
    CONTINUE WHEN NOT (EXTRACT(ISODOW FROM v_day)::int = ANY(v_days));
    FOR v_machine IN SELECT * FROM public.dialysis_machines
                     WHERE is_active = true AND machine_status IN ('Available','Occupied') LOOP
      FOR v_slot IN SELECT value FROM jsonb_array_elements(v_cfg -> 'time_slots') LOOP
        BEGIN
          INSERT INTO public.machine_slots (
            machine_id, schedule_date, start_time, end_time, slot_status, slot_key, slot_label, capacity_source
          ) VALUES (
            v_machine.machine_id, v_day, (v_slot ->> 'start_time')::time, (v_slot ->> 'end_time')::time,
            'Available', v_slot ->> 'id', COALESCE(v_slot ->> 'display', v_slot ->> 'label'), 'Generated'
          ) ON CONFLICT (machine_id, schedule_date, slot_key) WHERE slot_status <> 'Cancelled' DO NOTHING;
          IF FOUND THEN v_count := v_count + 1; END IF;
        EXCEPTION WHEN exclusion_violation THEN
          -- A legacy/custom booked schedule already occupies this machine window.
          CONTINUE;
        END;
      END LOOP;
    END LOOP;
  END LOOP;
  RETURN v_count;
END $$;

CREATE OR REPLACE FUNCTION public.ensure_capacity_slots(p_start_date date, p_end_date date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF public.current_patient_id() IS NULL AND NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Your account is not active.';
  END IF;
  RETURN public.internal_ensure_capacity(p_start_date, p_end_date);
END $$;

CREATE OR REPLACE FUNCTION public.slot_remaining_capacity(p_date date, p_slot_id text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH s AS (
    SELECT ms.slot_status
    FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id = ms.machine_id
    WHERE ms.schedule_date = p_date AND ms.slot_key = p_slot_id
      AND ms.slot_status <> 'Cancelled' AND m.is_active = true
      AND m.machine_status IN ('Available','Occupied')
  ), p AS (
    SELECT count(*)::int AS n FROM public.appointments a
    WHERE a.requested_date = p_date AND a.requested_time = p_slot_id
      AND a.machine_slot_id IS NULL AND a.is_cancelled = false
      AND a.appointment_status IN ('Pending','Under Review','Confirmed')
  )
  SELECT GREATEST(
    (SELECT count(*)::int FROM s)
    - (SELECT count(*)::int FROM s WHERE slot_status IN ('Booked','Reserved','Completed'))
    - (SELECT count(*)::int FROM s WHERE slot_status = 'Maintenance')
    - (SELECT n FROM p), 0
  )::int;
$$;

CREATE OR REPLACE FUNCTION public.get_schedule_availability(p_start_date date, p_end_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_cfg jsonb; v_days int[]; v_active int; v_dates jsonb;
        v_min int; v_max int; v_allow boolean;
BEGIN
  IF p_end_date < p_start_date OR p_end_date - p_start_date > 120 THEN
    RAISE EXCEPTION 'Availability range must be between 0 and 120 days.';
  END IF;
  v_cfg := public.get_system_config();
  v_min := COALESCE((v_cfg ->> 'min_lead_days')::int, 1);
  v_max := COALESCE((v_cfg ->> 'max_advance_days')::int, 90);
  v_allow := COALESCE((v_cfg ->> 'allow_same_day')::boolean, false);
  SELECT array_agg(value::int) INTO v_days FROM jsonb_array_elements_text(v_cfg -> 'operating_days');
  SELECT count(*)::int INTO v_active FROM public.dialysis_machines
  WHERE is_active = true AND machine_status IN ('Available','Occupied');

  WITH days AS (
    SELECT generate_series(p_start_date, p_end_date, interval '1 day')::date AS d
  ), slots AS (
    SELECT value ->> 'id' AS slot_id, value ->> 'label' AS label,
           value ->> 'display' AS display, (value ->> 'start_time')::time AS start_time,
           (value ->> 'end_time')::time AS end_time
    FROM jsonb_array_elements(v_cfg -> 'time_slots')
  ), grid AS (
    SELECT days.d, slots.* FROM days CROSS JOIN slots
  ), slot_state AS (
    SELECT ms.schedule_date AS d, ms.slot_key,
           count(*)::int AS total,
           count(*) FILTER (WHERE ms.slot_status IN ('Booked','Reserved','Completed'))::int AS booked,
           count(*) FILTER (WHERE ms.slot_status = 'Maintenance')::int AS blocked
    FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id = ms.machine_id
    WHERE ms.schedule_date BETWEEN p_start_date AND p_end_date AND ms.slot_status <> 'Cancelled'
      AND m.is_active = true AND m.machine_status IN ('Available','Occupied')
    GROUP BY ms.schedule_date, ms.slot_key
  ), pending AS (
    SELECT requested_date AS d, requested_time AS slot_id, count(*)::int AS pending
    FROM public.appointments
    WHERE requested_date BETWEEN p_start_date AND p_end_date AND machine_slot_id IS NULL
      AND is_cancelled = false AND appointment_status IN ('Pending','Under Review','Confirmed')
    GROUP BY requested_date, requested_time
  ), date_slots AS (
    SELECT g.d, jsonb_agg(jsonb_build_object(
      'slot_id', g.slot_id, 'label', g.label, 'display', g.display,
      'start_time', to_char(g.start_time,'HH24:MI'), 'end_time', to_char(g.end_time,'HH24:MI'),
      'total', COALESCE(ss.total,0), 'booked', COALESCE(ss.booked,0), 'blocked', COALESCE(ss.blocked,0),
      'pending', COALESCE(p.pending,0),
      'available', GREATEST(COALESCE(ss.total,0) - COALESCE(ss.booked,0) - COALESCE(ss.blocked,0) - COALESCE(p.pending,0), 0),
      'enabled', false
    ) ORDER BY g.start_time) AS slots
    FROM grid g
    LEFT JOIN slot_state ss ON ss.d = g.d AND ss.slot_key = g.slot_id
    LEFT JOIN pending p ON p.d = g.d AND p.slot_id = g.slot_id
    GROUP BY g.d
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'date', ds.d,
    'operating_day', EXTRACT(ISODOW FROM ds.d)::int = ANY(v_days),
    'slots', (
      SELECT jsonb_agg(slot || jsonb_build_object(
        'enabled', ds.d >= public.app_today() + GREATEST(v_min,0)
          AND (ds.d > public.app_today() OR (v_min = 0 AND v_allow))
          AND ds.d <= public.app_today() + v_max
          AND EXTRACT(ISODOW FROM ds.d)::int = ANY(v_days)
          AND (slot ->> 'available')::int > 0
      ) ORDER BY slot ->> 'start_time')
      FROM jsonb_array_elements(ds.slots) slot
    ),
    'available', (
      SELECT COALESCE(sum((slot ->> 'available')::int),0) FROM jsonb_array_elements(ds.slots) slot
    )
  ) ORDER BY ds.d), '[]'::jsonb) INTO v_dates FROM date_slots ds;

  RETURN jsonb_build_object(
    'config', v_cfg, 'active_machines', v_active,
    'measurement', 'One generated MACHINE_SLOTS row per active machine per configured time window. Available = total - booked - blocked - unassigned active requests.',
    'timezone', 'Asia/Manila', 'generated_at', now(), 'dates', v_dates
  );
END $$;

CREATE OR REPLACE FUNCTION public.get_appointment_availability(p_start_date date, p_end_date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.get_schedule_availability(p_start_date, p_end_date); $$;

CREATE OR REPLACE FUNCTION public.get_machine_availability(p_start_date date, p_end_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'Unauthorized: staff access required.'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'machine_id', m.machine_id, 'machine_code', m.machine_code, 'machine_name', m.machine_name,
    'machine_status', m.machine_status, 'schedule_date', ms.schedule_date, 'slot_key', ms.slot_key,
    'slot_label', ms.slot_label, 'start_time', ms.start_time, 'end_time', ms.end_time,
    'slot_status', ms.slot_status, 'appointment_id', ms.appointment_id
  ) ORDER BY m.machine_code, ms.schedule_date, ms.start_time), '[]'::jsonb) INTO v_result
  FROM public.dialysis_machines m LEFT JOIN public.machine_slots ms
    ON ms.machine_id = m.machine_id AND ms.schedule_date BETWEEN p_start_date AND p_end_date
  WHERE m.is_active = true;
  RETURN jsonb_build_object('machines', v_result, 'config', public.get_system_config());
END $$;

-- Function privileges for this module.
DO $grants$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'get_clinic_schedule_config()','get_system_config()','default_system_config()',
    'update_clinic_schedule_config(jsonb)','update_system_config(jsonb)',
    'ensure_capacity_slots(date,date)','get_schedule_availability(date,date)',
    'get_appointment_availability(date,date)','get_machine_availability(date,date)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
  FOREACH fn IN ARRAY ARRAY['validate_system_config(jsonb)','internal_ensure_capacity(date,date)','slot_remaining_capacity(date,text)'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', fn);
  END LOOP;
END $grants$;

-- Reliance Dialysis Center Inc. — appointment requests, status processing, capacity, rescheduling, cancellation and recurrence
-- All appointment writes are atomic SECURITY DEFINER operations. Patients never select or assign a machine.

DROP FUNCTION IF EXISTS public.assign_machine_and_confirm_appointment(uuid, uuid, date, time without time zone, time without time zone, text);

CREATE OR REPLACE FUNCTION public.config_slot(p_slot_id text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT value FROM jsonb_array_elements(public.get_system_config() -> 'time_slots') WHERE value ->> 'id' = p_slot_id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.assert_booking_date(p_date date, p_slot_id text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_cfg jsonb := public.get_system_config(); v_days int[]; v_slot jsonb;
        v_min int; v_max int; v_allow boolean;
BEGIN
  IF p_date IS NULL OR p_slot_id IS NULL OR trim(p_slot_id) = '' THEN
    RAISE EXCEPTION 'Select a valid appointment date and time slot.';
  END IF;
  SELECT array_agg(value::int) INTO v_days FROM jsonb_array_elements_text(v_cfg -> 'operating_days');
  v_slot := public.config_slot(p_slot_id);
  v_min := COALESCE((v_cfg ->> 'min_lead_days')::int, 1);
  v_max := COALESCE((v_cfg ->> 'max_advance_days')::int, 90);
  v_allow := COALESCE((v_cfg ->> 'allow_same_day')::boolean, false);

  IF v_slot IS NULL THEN RAISE EXCEPTION 'The selected appointment time is no longer configured.'; END IF;
  IF NOT (EXTRACT(ISODOW FROM p_date)::int = ANY(v_days)) THEN
    RAISE EXCEPTION 'The center is closed on the selected date. Operating days are Monday to Saturday.';
  END IF;
  IF p_date < public.app_today() THEN RAISE EXCEPTION 'Past dates cannot be booked.'; END IF;
  IF p_date = public.app_today() AND (v_min > 0 OR NOT v_allow) THEN
    RAISE EXCEPTION 'Same-day booking is not enabled for this center.';
  END IF;
  IF p_date > public.app_today() + v_max THEN
    RAISE EXCEPTION 'Appointments can only be requested up to % days in advance.', v_max;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.append_status_history(
  p_history jsonb, p_status text, p_event_type text, p_remarks text, p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT COALESCE(p_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'status', p_status, 'event_type', COALESCE(p_event_type, p_status),
    'remarks', p_remarks, 'timestamp', now(), 'actor_user_id', auth.uid(),
    'metadata', COALESCE(p_metadata, '{}'::jsonb)
  ));
$$;

CREATE OR REPLACE FUNCTION public.appointment_snapshot(p_appointment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v jsonb;
BEGIN
  SELECT jsonb_build_object(
    'appointment', to_jsonb(a),
    'machine', COALESCE((
      SELECT jsonb_build_object('machine_slot_id', ms.machine_slot_id, 'machine_id', m.machine_id,
        'machine_code', m.machine_code, 'machine_name', m.machine_name, 'schedule_date', ms.schedule_date,
        'start_time', ms.start_time, 'end_time', ms.end_time)
      FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id = ms.machine_id
      WHERE ms.machine_slot_id = a.machine_slot_id), '{}'::jsonb)
  ) INTO v FROM public.appointments a WHERE a.appointment_id = p_appointment_id;
  RETURN COALESCE(v, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.notify_patient(
  p_patient_id uuid, p_title text, p_message text, p_type text,
  p_appointment_id uuid DEFAULT NULL, p_document_id uuid DEFAULT NULL,
  p_session_id uuid DEFAULT NULL, p_destination jsonb DEFAULT '{}'::jsonb,
  p_action_label text DEFAULT 'Open record'
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_user uuid;
BEGIN
  SELECT user_id INTO v_user FROM public.patients WHERE patient_id = p_patient_id;
  IF v_user IS NOT NULL THEN
    PERFORM public.write_notification(v_user, p_title, p_message, p_type, p_appointment_id,
      p_document_id, p_session_id, p_patient_id, p_destination, p_action_label);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.lock_schedule_slot(p_date date, p_slot_id text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT pg_advisory_xact_lock(hashtextextended(p_date::text || ':' || p_slot_id, 714229)); $$;

CREATE OR REPLACE FUNCTION public.missing_verified_documents(p_patient_id uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_required text[]; v_missing text[];
BEGIN
  IF NOT COALESCE((public.get_system_config() ->> 'require_verified_documents_for_confirmation')::boolean, true) THEN
    RETURN ARRAY[]::text[];
  END IF;
  SELECT array_agg(value) INTO v_required FROM jsonb_array_elements_text(public.get_system_config() -> 'required_document_types');
  SELECT COALESCE(array_agg(req), ARRAY[]::text[]) INTO v_missing
  FROM unnest(v_required) req
  WHERE NOT EXISTS (
    SELECT 1 FROM public.patient_documents d
    WHERE d.patient_id = p_patient_id AND d.document_type = req AND d.is_current = true
      AND d.verification_status = 'Verified' AND d.correction_requested = false AND d.is_outdated = false
  );
  RETURN v_missing;
END $$;

CREATE OR REPLACE FUNCTION public.release_machine_slot(p_appointment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_slot_id uuid; v_status text;
BEGIN
  SELECT machine_slot_id INTO v_slot_id FROM public.appointments WHERE appointment_id = p_appointment_id;
  IF v_slot_id IS NULL THEN RETURN; END IF;
  SELECT slot_status INTO v_status FROM public.machine_slots WHERE machine_slot_id = v_slot_id FOR UPDATE;
  IF v_status IS NOT NULL THEN
    UPDATE public.machine_slots
    SET appointment_id = NULL,
        slot_status = CASE WHEN slot_status IN ('Booked','Reserved') THEN 'Available' ELSE slot_status END
    WHERE machine_slot_id = v_slot_id;
  END IF;
  UPDATE public.appointments SET machine_slot_id = NULL WHERE appointment_id = p_appointment_id;
END $$;

CREATE OR REPLACE FUNCTION public.create_appointment_request(
  p_requested_date date, p_requested_time text, p_notes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_patient public.patients%ROWTYPE; v_medical public.patient_medical_profiles%ROWTYPE;
  v_cfg jsonb := public.get_system_config(); v_slot jsonb; v_missing_docs text[];
  v_open int; v_capacity int; v_id uuid; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Staff accounts cannot submit patient appointment requests.'; END IF;
  SELECT * INTO v_patient FROM public.patients WHERE patient_id = public.current_patient_id();
  IF v_patient.patient_id IS NULL THEN RAISE EXCEPTION 'Active patient account required.'; END IF;

  IF v_patient.full_name IS NULL OR v_patient.date_of_birth IS NULL OR v_patient.sex IS NULL
     OR v_patient.address IS NULL OR v_patient.municipality IS NULL OR v_patient.contact_number IS NULL THEN
    RAISE EXCEPTION 'Complete your personal profile before booking.';
  END IF;
  SELECT * INTO v_medical FROM public.patient_medical_profiles WHERE patient_id = v_patient.patient_id;
  IF v_medical.medical_profile_id IS NULL OR v_medical.height IS NULL OR v_medical.weight IS NULL
     OR v_medical.blood_type IS NULL OR v_medical.diagnosis IS NULL THEN
    RAISE EXCEPTION 'Complete your medical profile before booking.';
  END IF;

  SELECT array_agg(req) INTO v_missing_docs
  FROM unnest(ARRAY(SELECT jsonb_array_elements_text(v_cfg -> 'required_document_types'))) req
  WHERE NOT EXISTS (
    SELECT 1 FROM public.patient_documents d
    WHERE d.patient_id = v_patient.patient_id AND d.document_type = req AND d.is_current = true
      AND d.verification_status IN ('Pending','Verified') AND d.is_outdated = false
  );
  IF COALESCE(array_length(v_missing_docs,1),0) > 0 THEN
    RAISE EXCEPTION 'Submit the current required documents before booking: %.', array_to_string(v_missing_docs, ', ');
  END IF;

  PERFORM public.assert_booking_date(p_requested_date, p_requested_time);
  v_slot := public.config_slot(p_requested_time);
  PERFORM public.lock_schedule_slot(p_requested_date, p_requested_time);
  PERFORM public.internal_ensure_capacity(p_requested_date, p_requested_date);
  v_capacity := public.slot_remaining_capacity(p_requested_date, p_requested_time);
  IF v_capacity <= 0 THEN RAISE EXCEPTION 'The selected date and time no longer have available capacity.'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointments
    WHERE patient_id = v_patient.patient_id AND requested_date = p_requested_date
      AND requested_time = p_requested_time AND is_cancelled = false
      AND appointment_status IN ('Pending','Under Review','Confirmed')
  ) THEN
    RAISE EXCEPTION 'You already have an active appointment request for this date and time.';
  END IF;

  SELECT count(*)::int INTO v_open FROM public.appointments
  WHERE patient_id = v_patient.patient_id AND is_cancelled = false
    AND appointment_status IN ('Pending','Under Review') AND requested_date >= public.app_today();
  IF NOT COALESCE((v_cfg ->> 'allow_multiple_open_requests')::boolean, true)
     AND v_open >= COALESCE((v_cfg ->> 'max_open_requests')::int, 6) THEN
    RAISE EXCEPTION 'The maximum number of open appointment requests has been reached.';
  END IF;

  INSERT INTO public.appointments (
    patient_id, requested_date, requested_time, requested_start_time, requested_end_time,
    appointment_status, staff_remarks, status_history, request_type, submitted_by, original_details
  ) VALUES (
    v_patient.patient_id, p_requested_date, p_requested_time,
    (v_slot ->> 'start_time')::time, (v_slot ->> 'end_time')::time,
    'Pending', NULLIF(trim(COALESCE(p_notes,'')), ''),
    public.append_status_history('[]'::jsonb, 'Pending', 'Appointment Request Submitted',
      'Appointment request submitted through the Patient Panel.', jsonb_build_object('requested_time', p_requested_time)),
    'New', auth.uid(), jsonb_build_object('requested_date', p_requested_date, 'requested_time', p_requested_time)
  ) RETURNING appointment_id INTO v_id;

  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',v_id);
  PERFORM public.notify_patient(v_patient.patient_id, 'Appointment Request Received',
    format('We received your appointment request for %s, %s. Track its progress in Book Appointment.',
      to_char(p_requested_date,'Mon DD, YYYY'), COALESCE(v_slot ->> 'display', p_requested_time)),
    'Appointment Request', v_id, NULL, NULL, v_destination, 'Open appointment tracker');
  PERFORM public.notify_all_staff('New Appointment Request',
    format('New appointment request %s from %s for %s (%s).', left(v_id::text,8), v_patient.full_name,
      to_char(p_requested_date,'Mon DD, YYYY'), p_requested_time),
    'New Appointment Request', v_id,
    jsonb_build_object('panel','staff','section','appointment-management','appointment_id',v_id));

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Appointment Request Created', 'Appointments', v_id::text,
    jsonb_build_object('requested_date', p_requested_date, 'requested_time', p_requested_time, 'capacity_remaining_before', v_capacity));

  RETURN jsonb_build_object('success',true,'appointment_id',v_id,'status','Pending','remaining_capacity',v_capacity - 1);
END $$;

CREATE OR REPLACE FUNCTION public.set_appointment_status(
  p_appointment_id uuid, p_status text, p_remarks text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_appt public.appointments%ROWTYPE; v_patient_user uuid; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'Unauthorized: active staff access required.'; END IF;
  IF p_status NOT IN ('Pending','Under Review','Confirmed','Rejected') THEN
    RAISE EXCEPTION 'Invalid appointment status. Use Pending, Under Review, Confirmed, or Rejected only.';
  END IF;
  IF p_status = 'Confirmed' THEN
    RAISE EXCEPTION 'Use the confirm-and-assign action so an authorized staff member records a machine.';
  END IF;
  SELECT * INTO v_appt FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF v_appt.is_cancelled THEN RAISE EXCEPTION 'A processed cancellation is recorded for this appointment.'; END IF;
  IF p_status = 'Rejected' AND NULLIF(trim(COALESCE(p_remarks,'')),'') IS NULL THEN
    RAISE EXCEPTION 'A reason is required when rejecting an appointment.';
  END IF;

  UPDATE public.appointments SET
    appointment_status = p_status,
    processed_by = public.current_staff_id(),
    staff_remarks = COALESCE(NULLIF(trim(p_remarks),''), staff_remarks),
    status_history = public.append_status_history(status_history, p_status, 'Status Updated', p_remarks, jsonb_build_object('previous_status', v_appt.appointment_status))
  WHERE appointment_id = p_appointment_id;

  SELECT user_id INTO v_patient_user FROM public.patients WHERE patient_id = v_appt.patient_id;
  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
  PERFORM public.notify_patient(v_appt.patient_id, 'Appointment Status Updated',
    format('Your appointment %s status is now %s.%s', left(p_appointment_id::text,8), p_status,
      CASE WHEN p_remarks IS NULL THEN '' ELSE ' Staff remarks: ' || p_remarks END),
    'Appointment Status Updated', p_appointment_id, NULL, NULL, v_destination, 'Open appointment tracker');

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Appointment Status Changed', 'Appointments', p_appointment_id::text,
    jsonb_build_object('from', v_appt.appointment_status, 'to', p_status, 'remarks', p_remarks));
  RETURN jsonb_build_object('success',true,'appointment_id',p_appointment_id,'status',p_status);
END $$;

CREATE OR REPLACE FUNCTION public.assign_machine_and_confirm_appointment(
  p_appointment_id uuid, p_machine_id uuid, p_confirmed_date date,
  p_start_time time without time zone, p_end_time time without time zone,
  p_remarks text DEFAULT NULL, p_slot_id text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_appt public.appointments%ROWTYPE; v_machine public.dialysis_machines%ROWTYPE;
  v_slot public.machine_slots%ROWTYPE; v_slot_cfg jsonb; v_capacity int;
  v_missing text[]; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('manage_appointments') THEN
    RAISE EXCEPTION 'Unauthorized: staff appointment-management permission required.';
  END IF;
  SELECT * INTO v_machine FROM public.dialysis_machines WHERE machine_id = p_machine_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected dialysis machine not found.'; END IF;
  IF v_machine.is_active = false OR v_machine.machine_status IN ('Maintenance','Offline','Unavailable') THEN
    RAISE EXCEPTION 'Machine % is % and cannot be assigned.', v_machine.machine_code, v_machine.machine_status;
  END IF;

  v_slot_cfg := public.config_slot(p_slot_id);
  IF v_slot_cfg IS NULL THEN
    SELECT value INTO v_slot_cfg FROM jsonb_array_elements(public.get_system_config() -> 'time_slots')
    WHERE (value ->> 'start_time')::time = p_start_time AND (value ->> 'end_time')::time = p_end_time LIMIT 1;
  END IF;
  IF v_slot_cfg IS NULL THEN RAISE EXCEPTION 'Confirmed time must match a configured appointment slot.'; END IF;
  p_slot_id := v_slot_cfg ->> 'id';
  p_start_time := (v_slot_cfg ->> 'start_time')::time;
  p_end_time := (v_slot_cfg ->> 'end_time')::time;
  PERFORM public.assert_booking_date(p_confirmed_date, p_slot_id);
  PERFORM public.lock_schedule_slot(p_confirmed_date, p_slot_id);
  PERFORM public.internal_ensure_capacity(p_confirmed_date, p_confirmed_date);

  SELECT * INTO v_appt FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF v_appt.is_cancelled THEN RAISE EXCEPTION 'Cannot confirm an appointment with a processed cancellation.'; END IF;
  IF v_appt.appointment_status = 'Rejected' THEN RAISE EXCEPTION 'Cannot confirm a rejected appointment.'; END IF;

  v_missing := public.missing_verified_documents(v_appt.patient_id);
  IF array_length(v_missing,1) > 0 THEN
    RAISE EXCEPTION 'All current required documents must be verified before confirmation. Missing: %.', array_to_string(v_missing, ', ');
  END IF;

  v_capacity := public.slot_remaining_capacity(p_confirmed_date, p_slot_id);
  IF v_appt.machine_slot_id IS NULL AND v_appt.requested_date = p_confirmed_date
     AND v_appt.requested_time = p_slot_id AND v_appt.appointment_status IN ('Pending','Under Review') THEN
    v_capacity := v_capacity + 1;
  END IF;
  IF v_capacity <= 0 THEN RAISE EXCEPTION 'No eligible machine capacity remains for this date and time.'; END IF;

  SELECT * INTO v_slot FROM public.machine_slots
  WHERE machine_id = p_machine_id AND schedule_date = p_confirmed_date
    AND start_time = p_start_time AND end_time = p_end_time AND slot_key = p_slot_id
    AND slot_status IN ('Available','Reserved','Booked')
    AND (appointment_id IS NULL OR appointment_id = p_appointment_id)
  ORDER BY slot_status = 'Available' DESC, created_at ASC
  FOR UPDATE SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No available machine slot exists for % on % (%). Reassign or generate capacity first.',
      v_machine.machine_code, p_confirmed_date, p_slot_id;
  END IF;

  IF v_appt.machine_slot_id IS NOT NULL AND v_appt.machine_slot_id <> v_slot.machine_slot_id THEN
    PERFORM public.release_machine_slot(p_appointment_id);
  END IF;

  UPDATE public.machine_slots SET slot_status = 'Booked', appointment_id = p_appointment_id
  WHERE machine_slot_id = v_slot.machine_slot_id;

  UPDATE public.appointments SET
    machine_slot_id = v_slot.machine_slot_id,
    processed_by = public.current_staff_id(),
    confirmed_date = p_confirmed_date,
    confirmed_start_time = p_start_time,
    confirmed_end_time = p_end_time,
    appointment_status = 'Confirmed',
    reschedule_requested = false,
    reschedule_request = CASE WHEN reschedule_request = '{}'::jsonb THEN reschedule_request
      ELSE reschedule_request || jsonb_build_object('status','Approved','processed_at',now(),'processed_by',public.current_staff_id()) END,
    staff_remarks = COALESCE(NULLIF(trim(p_remarks),''), staff_remarks),
    machine_snapshot = jsonb_build_object('machine_code',v_machine.machine_code,'machine_name',v_machine.machine_name,
      'schedule_date',p_confirmed_date,'start_time',p_start_time,'end_time',p_end_time),
    status_history = public.append_status_history(status_history,'Confirmed','Appointment Confirmed',
      COALESCE(p_remarks,'Appointment approved and dialysis machine assigned.'),
      jsonb_build_object('machine_code',v_machine.machine_code,'confirmed_date',p_confirmed_date,'slot_id',p_slot_id))
  WHERE appointment_id = p_appointment_id;

  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
  PERFORM public.notify_patient(v_appt.patient_id, 'Appointment Confirmed',
    format('Your appointment %s is confirmed for %s, %s. Assigned machine: %s.',
      left(p_appointment_id::text,8), to_char(p_confirmed_date,'Mon DD, YYYY'),
      v_slot_cfg ->> 'display', v_machine.machine_code),
    'Appointment Confirmed', p_appointment_id, NULL, NULL, v_destination, 'Open confirmed appointment');

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Appointment Confirmed & Machine Assigned', 'Appointments', p_appointment_id::text,
    jsonb_build_object('machine_code',v_machine.machine_code,'confirmed_date',p_confirmed_date,
      'start_time',p_start_time,'end_time',p_end_time,'slot_id',p_slot_id,'capacity_before',v_capacity));
  RETURN jsonb_build_object('success',true,'appointment_id',p_appointment_id,'machine_slot_id',v_slot.machine_slot_id,'machine_code',v_machine.machine_code);
END $$;

CREATE OR REPLACE FUNCTION public.request_document_correction(
  p_appointment_id uuid, p_document_type text, p_notes text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_appt public.appointments%ROWTYPE; v_doc public.patient_documents%ROWTYPE; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('verify_documents') THEN RAISE EXCEPTION 'Unauthorized: document verification permission required.'; END IF;
  IF NULLIF(trim(COALESCE(p_notes,'')),'') IS NULL THEN RAISE EXCEPTION 'Provide a correction notice for the patient.'; END IF;
  SELECT * INTO v_appt FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  SELECT * INTO v_doc FROM public.patient_documents
  WHERE patient_id = v_appt.patient_id AND document_type = p_document_type AND is_current = true
  ORDER BY uploaded_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Current % document was not found.', p_document_type; END IF;

  UPDATE public.patient_documents SET
    verification_status = 'Needs Correction', remarks = p_notes, reviewed_by = public.current_staff_id(),
    reviewed_at = now(), correction_requested = true, correction_notes = p_notes,
    correction_requested_by = public.current_staff_id(), correction_requested_at = now(), is_outdated = true
  WHERE document_id = v_doc.document_id;

  UPDATE public.appointments SET
    appointment_status = 'Under Review',
    processed_by = public.current_staff_id(),
    correction_request = jsonb_build_object('document_type',p_document_type,'document_id',v_doc.document_id,
      'notes',p_notes,'requested_at',now(),'requested_by',public.current_staff_id(),'status','Open'),
    status_history = public.append_status_history(status_history,'Under Review','Document Correction Requested',p_notes,
      jsonb_build_object('document_id',v_doc.document_id,'document_type',p_document_type))
  WHERE appointment_id = p_appointment_id;

  v_destination := jsonb_build_object('panel','patient','section','my-records','tab','documents','document_id',v_doc.document_id);
  PERFORM public.notify_patient(v_appt.patient_id, 'Document Correction Required',
    format('Please submit an updated %s. Staff notice: %s', p_document_type, p_notes),
    'Document Correction Required', p_appointment_id, v_doc.document_id, NULL, v_destination, 'Open document');

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Document Correction Requested', 'Documents', v_doc.document_id::text,
    jsonb_build_object('appointment_id',p_appointment_id,'document_type',p_document_type,'notes',p_notes));
  RETURN jsonb_build_object('success',true,'appointment_status','Under Review','document_id',v_doc.document_id);
END $$;

CREATE OR REPLACE FUNCTION public.request_reschedule(
  p_appointment_id uuid, p_new_date date, p_new_time text, p_reason text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_appt public.appointments%ROWTYPE; v_cfg jsonb := public.get_system_config(); v_slot jsonb;
        v_patient_user uuid; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Use the staff rescheduling workflow for operational changes.'; END IF;
  SELECT * INTO v_appt FROM public.appointments
  WHERE appointment_id = p_appointment_id AND patient_id = public.current_patient_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF v_appt.is_cancelled OR v_appt.appointment_status = 'Rejected' THEN
    RAISE EXCEPTION 'This appointment cannot be rescheduled.';
  END IF;
  IF v_appt.reschedule_requested THEN RAISE EXCEPTION 'A rescheduling request is already awaiting staff review.'; END IF;
  PERFORM public.assert_booking_date(p_new_date, p_new_time);
  v_slot := public.config_slot(p_new_time);
  PERFORM public.lock_schedule_slot(p_new_date, p_new_time);
  PERFORM public.internal_ensure_capacity(p_new_date, p_new_date);
  IF public.slot_remaining_capacity(p_new_date, p_new_time) <= 0 THEN
    RAISE EXCEPTION 'The requested new date and time have no remaining capacity.';
  END IF;

  UPDATE public.appointments SET
    original_details = CASE WHEN original_details = '{}'::jsonb THEN public.appointment_snapshot(p_appointment_id) ELSE original_details END,
    reschedule_request = jsonb_build_object(
      'status','Pending','requested_at',now(),'requested_by',auth.uid(),'reason',p_reason,
      'original_date',v_appt.requested_date,'original_time',v_appt.requested_time,
      'original_confirmed_date',v_appt.confirmed_date,'original_machine_slot_id',v_appt.machine_slot_id,
      'new_date',p_new_date,'new_time',p_new_time,'new_start_time',(v_slot ->> 'start_time')::time,
      'new_end_time',(v_slot ->> 'end_time')::time),
    reschedule_requested = true, reschedule_notes = p_reason,
    status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Reschedule Requested',
      COALESCE(p_reason,'Patient requested a new appointment date and time.'),
      jsonb_build_object('new_date',p_new_date,'new_time',p_new_time))
  WHERE appointment_id = p_appointment_id;

  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
  SELECT user_id INTO v_patient_user FROM public.patients WHERE patient_id = v_appt.patient_id;
  PERFORM public.notify_patient(v_appt.patient_id, 'Rescheduling Request Sent',
    format('Your request to move appointment %s to %s (%s) is awaiting staff review.',
      left(p_appointment_id::text,8), to_char(p_new_date,'Mon DD, YYYY'), v_slot ->> 'display'),
    'Rescheduling Update', p_appointment_id, NULL, NULL, v_destination, 'Open appointment');
  PERFORM public.notify_all_staff('Rescheduling Request',
    format('Rescheduling request for appointment %s: %s (%s).', left(p_appointment_id::text,8), p_new_date, p_new_time),
    'Rescheduling Request', p_appointment_id,
    jsonb_build_object('panel','staff','section','appointment-management','appointment_id',p_appointment_id,'action','reschedule'));

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Rescheduling Requested', 'Appointments', p_appointment_id::text,
    jsonb_build_object('new_date',p_new_date,'new_time',p_new_time,'reason',p_reason));
  RETURN jsonb_build_object('success',true,'status','Pending','new_date',p_new_date,'new_time',p_new_time);
END $$;

-- Patient changes the date and shift of an unconfirmed request directly (no staff review).
-- Confirmed appointments keep the staff-reviewed reschedule (request_reschedule).
CREATE OR REPLACE FUNCTION public.change_request_date(
  p_appointment_id uuid, p_new_date date, p_new_time text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_appt public.appointments%ROWTYPE; v_cfg jsonb := public.get_system_config(); v_slot jsonb;
        v_actor jsonb := public.current_actor();
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Use the staff workflow for operational changes.'; END IF;
  SELECT * INTO v_appt FROM public.appointments
  WHERE appointment_id = p_appointment_id AND patient_id = public.current_patient_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF v_appt.is_cancelled OR v_appt.appointment_status NOT IN ('Pending','Under Review') THEN
    RAISE EXCEPTION 'Only an unconfirmed request can change its date. Request a reschedule instead.';
  END IF;
  IF v_appt.reschedule_requested THEN RAISE EXCEPTION 'A rescheduling request is already awaiting staff review.'; END IF;
  IF v_appt.requested_date = p_new_date AND v_appt.requested_time = p_new_time THEN
    RAISE EXCEPTION 'Choose a different date or shift.';
  END IF;
  PERFORM public.assert_booking_date(p_new_date, p_new_time);
  v_slot := public.config_slot(p_new_time);
  PERFORM public.lock_schedule_slot(p_new_date, p_new_time);
  PERFORM public.internal_ensure_capacity(p_new_date, p_new_date);
  IF public.slot_remaining_capacity(p_new_date, p_new_time) <= 0 THEN
    RAISE EXCEPTION 'The selected date and time no longer have available capacity.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.appointments
    WHERE patient_id = v_appt.patient_id AND requested_date = p_new_date AND requested_time = p_new_time
      AND is_cancelled = false AND appointment_status IN ('Pending','Under Review','Confirmed')
      AND appointment_id <> p_appointment_id
  ) THEN
    RAISE EXCEPTION 'You already have an active appointment request for this date and time.';
  END IF;

  UPDATE public.appointments SET
    original_details = CASE WHEN original_details = '{}'::jsonb THEN public.appointment_snapshot(p_appointment_id) ELSE original_details END,
    requested_date = p_new_date,
    requested_time = p_new_time,
    requested_start_time = (v_slot ->> 'start_time')::time,
    requested_end_time = (v_slot ->> 'end_time')::time,
    status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Date Changed',
      'Patient changed the requested date and shift.',
      jsonb_build_object('previous_date',v_appt.requested_date,'previous_time',v_appt.requested_time,'new_date',p_new_date,'new_time',p_new_time))
  WHERE appointment_id = p_appointment_id;

  PERFORM public.notify_all_staff('Requested Date Changed',
    format('Patient moved request %s to %s (%s).', left(p_appointment_id::text,8), to_char(p_new_date,'Mon DD, YYYY'), v_slot ->> 'display'),
    'Appointment Update', p_appointment_id,
    jsonb_build_object('panel','staff','section','appointment-management','appointment_id',p_appointment_id));

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Requested Date Changed', 'Appointments', p_appointment_id::text,
    jsonb_build_object('previous_date',v_appt.requested_date,'previous_time',v_appt.requested_time,'new_date',p_new_date,'new_time',p_new_time));
  RETURN jsonb_build_object('success',true,'status',v_appt.appointment_status,'new_date',p_new_date,'new_time',p_new_time);
END $$;

CREATE OR REPLACE FUNCTION public.process_reschedule_request(
  p_appointment_id uuid, p_action text, p_machine_id uuid DEFAULT NULL,
  p_remarks text DEFAULT NULL, p_new_date date DEFAULT NULL, p_new_time text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_appt public.appointments%ROWTYPE; v_req jsonb; v_date date; v_time text; v_slot jsonb;
  v_capacity int; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('manage_appointments') THEN RAISE EXCEPTION 'Unauthorized: staff access required.'; END IF;
  IF p_action NOT IN ('approve','deny') THEN RAISE EXCEPTION 'Action must be approve or deny.'; END IF;
  SELECT * INTO v_appt FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF NOT v_appt.reschedule_requested OR COALESCE(v_appt.reschedule_request ->> 'status','') <> 'Pending' THEN
    RAISE EXCEPTION 'No pending rescheduling request was found.';
  END IF;
  v_req := v_appt.reschedule_request;
  v_date := COALESCE(p_new_date, (v_req ->> 'new_date')::date);
  v_time := COALESCE(p_new_time, v_req ->> 'new_time');

  IF p_action = 'deny' THEN
    UPDATE public.appointments SET
      reschedule_request = v_req || jsonb_build_object('status','Denied','processed_at',now(),'processed_by',public.current_staff_id(),'remarks',p_remarks),
      reschedule_requested = false,
      status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Reschedule Denied', p_remarks, v_req)
    WHERE appointment_id = p_appointment_id;
    v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
    PERFORM public.notify_patient(v_appt.patient_id, 'Rescheduling Update',
      format('Your rescheduling request for appointment %s was not approved.%s', left(p_appointment_id::text,8),
        CASE WHEN p_remarks IS NULL THEN '' ELSE ' Staff remarks: ' || p_remarks END),
      'Rescheduling Update', p_appointment_id, NULL, NULL, v_destination, 'Open appointment');
    INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
    VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
      'Rescheduling Denied', 'Appointments', p_appointment_id::text, jsonb_build_object('remarks',p_remarks));
    RETURN jsonb_build_object('success',true,'action','deny','appointment_status',v_appt.appointment_status);
  END IF;

  PERFORM public.assert_booking_date(v_date, v_time);
  v_slot := public.config_slot(v_time);
  PERFORM public.lock_schedule_slot(v_date, v_time);
  PERFORM public.internal_ensure_capacity(v_date, v_date);
  v_capacity := public.slot_remaining_capacity(v_date, v_time);
  IF v_appt.machine_slot_id IS NULL AND v_appt.requested_date = v_date AND v_appt.requested_time = v_time THEN
    v_capacity := v_capacity + 1;
  END IF;
  IF v_capacity <= 0 THEN RAISE EXCEPTION 'The new date and time have no remaining capacity.'; END IF;

  UPDATE public.appointments SET
    original_details = CASE WHEN original_details = '{}'::jsonb THEN public.appointment_snapshot(p_appointment_id) ELSE original_details END,
    requested_date = v_date, requested_time = v_time,
    requested_start_time = (v_slot ->> 'start_time')::time, requested_end_time = (v_slot ->> 'end_time')::time,
    request_type = 'Reschedule',
    reschedule_request = v_req || jsonb_build_object('status','Approved','processed_at',now(),'processed_by',public.current_staff_id(),'approved_new_date',v_date,'approved_new_time',v_time,'remarks',p_remarks),
    status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Reschedule Approved', p_remarks,
      jsonb_build_object('new_date',v_date,'new_time',v_time))
  WHERE appointment_id = p_appointment_id;

  IF v_appt.appointment_status = 'Confirmed' THEN
    IF p_machine_id IS NULL THEN RAISE EXCEPTION 'Select an available machine before approving a reschedule for a confirmed appointment.'; END IF;
    PERFORM public.assign_machine_and_confirm_appointment(
      p_appointment_id, p_machine_id, v_date, (v_slot ->> 'start_time')::time,
      (v_slot ->> 'end_time')::time, COALESCE(p_remarks,'Rescheduling approved by authorized staff.'), v_time);
  ELSE
    UPDATE public.appointments SET
      appointment_status = 'Under Review', processed_by = public.current_staff_id(),
      reschedule_requested = false,
      staff_remarks = COALESCE(NULLIF(trim(p_remarks),''), staff_remarks)
    WHERE appointment_id = p_appointment_id;
  END IF;

  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
  PERFORM public.notify_patient(v_appt.patient_id, 'Rescheduling Update',
    format('Your rescheduling request for appointment %s was approved for %s (%s).',
      left(p_appointment_id::text,8), to_char(v_date,'Mon DD, YYYY'), v_slot ->> 'display'),
    'Rescheduling Update', p_appointment_id, NULL, NULL, v_destination, 'Open appointment');
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Rescheduling Approved', 'Appointments', p_appointment_id::text,
    jsonb_build_object('new_date',v_date,'new_time',v_time,'machine_id',p_machine_id,'remarks',p_remarks));
  RETURN jsonb_build_object('success',true,'action','approve','new_date',v_date,'new_time',v_time);
END $$;

CREATE OR REPLACE FUNCTION public.request_cancellation(
  p_appointment_id uuid, p_reason text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_appt public.appointments%ROWTYPE; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Use the staff cancellation workflow for operational changes.'; END IF;
  SELECT * INTO v_appt FROM public.appointments
  WHERE appointment_id = p_appointment_id AND patient_id = public.current_patient_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF v_appt.is_cancelled OR COALESCE(v_appt.cancellation_request ->> 'status','') = 'Pending' THEN
    RAISE EXCEPTION 'This appointment is already cancelled or has a pending cancellation request.';
  END IF;

  UPDATE public.appointments SET
    original_details = CASE WHEN original_details = '{}'::jsonb THEN public.appointment_snapshot(p_appointment_id) ELSE original_details END,
    cancellation_request = jsonb_build_object('status','Pending','reason',p_reason,'requested_at',now(),
      'requested_by',auth.uid(),'original_status',v_appt.appointment_status,'original_snapshot',public.appointment_snapshot(p_appointment_id)),
    status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Cancellation Requested',
      COALESCE(p_reason,'Patient requested cancellation.'), '{}'::jsonb)
  WHERE appointment_id = p_appointment_id;

  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
  PERFORM public.notify_patient(v_appt.patient_id, 'Cancellation Request Sent',
    format('Your cancellation request for appointment %s is awaiting staff processing.', left(p_appointment_id::text,8)),
    'Cancellation Update', p_appointment_id, NULL, NULL, v_destination, 'Open appointment');
  PERFORM public.notify_all_staff('Cancellation Request',
    format('Cancellation request for appointment %s. Reason: %s', left(p_appointment_id::text,8), COALESCE(p_reason,'Not specified')),
    'Cancellation Request', p_appointment_id,
    jsonb_build_object('panel','staff','section','appointment-management','appointment_id',p_appointment_id,'action','cancellation'));

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Cancellation Requested', 'Appointments', p_appointment_id::text, jsonb_build_object('reason',p_reason));
  RETURN jsonb_build_object('success',true,'status','Pending');
END $$;

CREATE OR REPLACE FUNCTION public.process_cancellation_request(
  p_appointment_id uuid, p_action text, p_remarks text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_appt public.appointments%ROWTYPE; v_req jsonb; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('manage_appointments') THEN RAISE EXCEPTION 'Unauthorized: staff access required.'; END IF;
  IF p_action NOT IN ('approve','deny') THEN RAISE EXCEPTION 'Action must be approve or deny.'; END IF;
  SELECT * INTO v_appt FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF COALESCE(v_appt.cancellation_request ->> 'status','') <> 'Pending' THEN
    RAISE EXCEPTION 'No pending cancellation request was found.';
  END IF;
  v_req := v_appt.cancellation_request;

  IF p_action = 'deny' THEN
    UPDATE public.appointments SET
      cancellation_request = v_req || jsonb_build_object('status','Denied','processed_at',now(),'processed_by',public.current_staff_id(),'remarks',p_remarks),
      status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Cancellation Denied', p_remarks, v_req)
    WHERE appointment_id = p_appointment_id;
  ELSE
    PERFORM public.release_machine_slot(p_appointment_id);
    UPDATE public.appointments SET
      is_cancelled = true, cancelled_at = now(),
      cancellation_reason = COALESCE(v_req ->> 'reason', p_remarks),
      cancelled_by_role = COALESCE((SELECT role FROM public.staff WHERE staff_id = public.current_staff_id()), 'staff'),
      cancellation_request = v_req || jsonb_build_object('status','Approved','processed_at',now(),'processed_by',public.current_staff_id(),'remarks',p_remarks),
      status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Cancellation Processed',
        COALESCE(p_remarks,'Cancellation processed and capacity released.'), v_req)
    WHERE appointment_id = p_appointment_id;
  END IF;

  v_destination := jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id);
  PERFORM public.notify_patient(v_appt.patient_id, 'Cancellation Update',
    format('Your cancellation request for appointment %s was %s.%s', left(p_appointment_id::text,8),
      CASE WHEN p_action='approve' THEN 'processed' ELSE 'not approved' END,
      CASE WHEN p_remarks IS NULL THEN '' ELSE ' Staff remarks: ' || p_remarks END),
    'Cancellation Update', p_appointment_id, NULL, NULL, v_destination, 'Open appointment');
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    CASE WHEN p_action='approve' THEN 'Cancellation Processed' ELSE 'Cancellation Denied' END,
    'Appointments', p_appointment_id::text, jsonb_build_object('action',p_action,'remarks',p_remarks,'released_capacity',p_action='approve'));
  RETURN jsonb_build_object('success',true,'action',p_action,'is_cancelled',p_action='approve');
END $$;

CREATE OR REPLACE FUNCTION public.record_appointment_attendance(p_appointment_id uuid, p_attendance_flag text, p_remarks text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_old text; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('record_sessions') THEN RAISE EXCEPTION 'Unauthorized: attendance-recording permission required.'; END IF;
  IF p_attendance_flag NOT IN ('Scheduled','Attended','No-Show','Cancelled') THEN RAISE EXCEPTION 'Invalid attendance outcome.'; END IF;
  SELECT attendance_flag INTO v_old FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  UPDATE public.appointments SET
    attendance_flag = p_attendance_flag, attendance_recorded_by = public.current_staff_id(),
    attendance_recorded_at = now(), staff_remarks = COALESCE(NULLIF(trim(p_remarks),''), staff_remarks),
    is_cancelled = CASE WHEN p_attendance_flag = 'Cancelled' THEN true ELSE is_cancelled END,
    cancelled_at = CASE WHEN p_attendance_flag = 'Cancelled' THEN now() ELSE cancelled_at END,
    cancellation_reason = CASE WHEN p_attendance_flag = 'Cancelled'
      THEN COALESCE(NULLIF(trim(p_remarks),''), 'Cancelled by staff') ELSE cancellation_reason END
  WHERE appointment_id = p_appointment_id;
  IF p_attendance_flag = 'Cancelled' THEN PERFORM public.release_machine_slot(p_appointment_id); END IF;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Attendance Recorded', 'Appointments', p_appointment_id::text,
    jsonb_build_object('from',v_old,'to',p_attendance_flag,'remarks',p_remarks));
  RETURN jsonb_build_object('success',true,'attendance_flag',p_attendance_flag);
END $function$;

CREATE OR REPLACE FUNCTION public.clear_schedule_verification()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF (NEW.recurring_days IS DISTINCT FROM OLD.recurring_days OR NEW.preferred_time IS DISTINCT FROM OLD.preferred_time)
     AND NEW.schedule_verified_at IS NOT DISTINCT FROM OLD.schedule_verified_at THEN
    NEW.schedule_verified_by := NULL;
    NEW.schedule_verified_at := NULL;
  END IF;
  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.clear_schedule_verification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_clear_schedule_verification ON public.patient_medical_profiles;
CREATE TRIGGER trg_clear_schedule_verification
  BEFORE UPDATE ON public.patient_medical_profiles
  FOR EACH ROW EXECUTE FUNCTION public.clear_schedule_verification();


CREATE OR REPLACE FUNCTION public.generate_recurring_appointments(p_patient_id uuid, p_recurring_days text[], p_preferred_time text, p_start_date date, p_end_date date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_cfg jsonb := public.get_system_config(); v_days int[]; v_day_nums int[];
  v_day date; v_slot jsonb; v_group uuid := gen_random_uuid(); v_id uuid;
  v_generated jsonb := '[]'::jsonb; v_skipped jsonb := '[]'::jsonb;
  v_conflict int; v_capacity int; v_patient_user uuid;
  v_old_days text[]; v_old_time text; v_old_history jsonb; v_changed boolean := false; v_superseded int := 0;
  v_staff uuid := public.current_staff_id();
  v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('manage_appointments') THEN RAISE EXCEPTION 'Unauthorized: staff access required.'; END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date OR p_end_date - p_start_date > 28 THEN
    RAISE EXCEPTION 'Select a date range of up to 28 days.';
  END IF;
  IF p_start_date < public.app_today() THEN RAISE EXCEPTION 'Recurring suggestions cannot start in the past.'; END IF;
  IF p_end_date > public.app_today() + 28 THEN RAISE EXCEPTION 'Recurring suggestions can be generated at most 4 weeks ahead.'; END IF;
  v_slot := public.config_slot(p_preferred_time);
  IF v_slot IS NULL THEN RAISE EXCEPTION 'Select a configured preferred time.'; END IF;
  SELECT array_agg(value::int) INTO v_days FROM jsonb_array_elements_text(v_cfg -> 'operating_days');
  SELECT array_agg(CASE d WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
    WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 END)
  INTO v_day_nums FROM unnest(COALESCE(p_recurring_days, ARRAY[]::text[])) d;
  IF v_day_nums IS NULL OR array_position(v_day_nums, NULL) IS NOT NULL
     OR EXISTS (SELECT 1 FROM unnest(v_day_nums) d WHERE NOT (d = ANY(v_days))) THEN
    RAISE EXCEPTION 'Recurring days must be configured operating days; Sundays are excluded.';
  END IF;

  SELECT recurring_days, preferred_time, change_history
    INTO v_old_days, v_old_time, v_old_history
  FROM public.patient_medical_profiles WHERE patient_id = p_patient_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Complete the patient medical profile before generating recurring suggestions.'; END IF;

  v_changed := COALESCE(v_old_days, ARRAY[]::text[]) IS DISTINCT FROM COALESCE(p_recurring_days, ARRAY[]::text[])
            OR v_old_time IS DISTINCT FROM p_preferred_time;

  IF v_changed THEN
    FOR v_id IN
      SELECT appointment_id FROM public.appointments
      WHERE patient_id = p_patient_id AND is_recurring = true AND is_cancelled = false
        AND appointment_status = 'Pending' AND requested_date >= public.app_today()
    LOOP
      PERFORM public.release_machine_slot(v_id);
      UPDATE public.appointments SET
        is_cancelled = true, cancelled_at = now(),
        cancellation_reason = 'Superseded by a staff-verified schedule change',
        status_history = public.append_status_history(COALESCE(status_history,'[]'::jsonb), 'Pending',
          'Recurring Request Superseded', 'Schedule changed by staff; this unconfirmed request was withdrawn.', NULL)
      WHERE appointment_id = v_id;
      v_superseded := v_superseded + 1;
    END LOOP;
  END IF;

  UPDATE public.patient_medical_profiles SET
    recurring_days = COALESCE(p_recurring_days, ARRAY[]::text[]),
    preferred_time = p_preferred_time,
    schedule_verified_by = v_staff,
    schedule_verified_at = now(),
    profile_updated_by = auth.uid(),
    change_history = CASE WHEN v_changed THEN COALESCE(v_old_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'changed_at', now(), 'changed_by', v_staff, 'source', 'Staff-verified recurring schedule',
      'from_days', COALESCE(v_old_days, ARRAY[]::text[]), 'from_time', v_old_time,
      'to_days', COALESCE(p_recurring_days, ARRAY[]::text[]), 'to_time', p_preferred_time,
      'superseded_requests', v_superseded)) ELSE change_history END
  WHERE patient_id = p_patient_id;

  PERFORM public.internal_ensure_capacity(p_start_date, p_end_date);
  FOR v_day IN SELECT generate_series(p_start_date, p_end_date, interval '1 day')::date LOOP
    CONTINUE WHEN NOT (EXTRACT(ISODOW FROM v_day)::int = ANY(v_day_nums));
    PERFORM public.lock_schedule_slot(v_day, p_preferred_time);
    SELECT count(*)::int INTO v_conflict FROM public.appointments
    WHERE patient_id = p_patient_id AND requested_date = v_day AND requested_time = p_preferred_time
      AND is_cancelled = false AND appointment_status IN ('Pending','Under Review','Confirmed');
    IF v_conflict > 0 THEN
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('date',v_day,'reason','Existing appointment conflict'));
      CONTINUE;
    END IF;
    v_capacity := public.slot_remaining_capacity(v_day, p_preferred_time);
    IF v_capacity <= 0 THEN
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('date',v_day,'reason','No machine capacity'));
      CONTINUE;
    END IF;

    INSERT INTO public.appointments (
      patient_id, requested_date, requested_time, requested_start_time, requested_end_time,
      appointment_status, recurrence_group_id, is_recurring, status_history, request_type, submitted_by
    ) VALUES (
      p_patient_id, v_day, p_preferred_time, (v_slot ->> 'start_time')::time, (v_slot ->> 'end_time')::time,
      'Pending', v_group, true,
      public.append_status_history('[]'::jsonb,'Pending','Recurring Appointment Suggestion Generated',
        format('Staff-verified recurring suggestion. Days: %s.',
          array_to_string(p_recurring_days,', ')),
        jsonb_build_object('recurrence_group_id',v_group,'preferred_time',p_preferred_time)),
      'New', auth.uid()
    ) RETURNING appointment_id INTO v_id;
    v_generated := v_generated || jsonb_build_array(jsonb_build_object('date',v_day,'appointment_id',v_id,'time',p_preferred_time));
  END LOOP;

  SELECT user_id INTO v_patient_user FROM public.patients WHERE patient_id = p_patient_id;
  IF v_patient_user IS NOT NULL THEN
    v_destination := jsonb_build_object('panel','patient','section','book-appointment','recurrence_group_id',v_group);
    PERFORM public.notify_patient(p_patient_id, 'Recurring Appointment Requests Generated',
      format('%s appointment request(s) were prepared by authorized staff for your review.', jsonb_array_length(v_generated)),
      'Appointment Request', NULL, NULL, NULL, v_destination, 'Open appointments');
  END IF;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Recurring Schedule Verified and Requests Generated', 'Appointments', v_group::text,
    jsonb_build_object('patient_id',p_patient_id,'days',p_recurring_days,'preferred_time',p_preferred_time,
      'schedule_changed',v_changed,'superseded',v_superseded,
      'generated',v_generated,'skipped',v_skipped));
  RETURN jsonb_build_object('success',true,'recurrence_group_id',v_group,'generated',v_generated,'skipped',v_skipped,
    'schedule_changed',v_changed,'superseded',v_superseded,
    'note','These are Pending requests. Staff must still verify documents and assign machines before confirmation.');
END $function$;

-- Function privileges: public workflow RPCs; internal helpers are not exposed to clients.
DO $grants$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'create_appointment_request(date,text,text)',
    'set_appointment_status(uuid,text,text)',
    'assign_machine_and_confirm_appointment(uuid,uuid,date,time without time zone,time without time zone,text,text)',
    'request_document_correction(uuid,text,text)',
    'request_reschedule(uuid,date,text,text)',
    'change_request_date(uuid,date,text)',
    'process_reschedule_request(uuid,text,uuid,text,date,text)',
    'request_cancellation(uuid,text)',
    'process_cancellation_request(uuid,text,text)',
    'record_appointment_attendance(uuid,text,text)',
    'generate_recurring_appointments(uuid,text[],text,date,date)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
  FOREACH fn IN ARRAY ARRAY[
    'config_slot(text)','assert_booking_date(date,text)','append_status_history(jsonb,text,text,text,jsonb)',
    'appointment_snapshot(uuid)','notify_patient(uuid,text,text,text,uuid,uuid,uuid,jsonb,text)',
    'lock_schedule_slot(date,text)','missing_verified_documents(uuid)','release_machine_slot(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', fn);
  END LOOP;
END $grants$;

-- Reliance Dialysis Center Inc. — private document workflow, official dialysis records, record release and detail bundles

CREATE OR REPLACE FUNCTION public.register_patient_document(
  p_document_type text, p_file_path text, p_file_name text,
  p_file_size bigint, p_mime_type text, p_replaces_document_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $$
DECLARE
  v_patient public.patients%ROWTYPE; v_old public.patient_documents%ROWTYPE;
  v_required text[]; v_id uuid; v_version int := 1; v_appointment uuid;
  v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Use the authorized medical file workflow for staff uploads.'; END IF;
  SELECT * INTO v_patient FROM public.patients WHERE patient_id = public.current_patient_id();
  IF v_patient.patient_id IS NULL THEN RAISE EXCEPTION 'Active patient account required.'; END IF;

  SELECT array_agg(value) INTO v_required FROM jsonb_array_elements_text(public.get_system_config() -> 'required_document_types');
  IF NOT (p_document_type = ANY(v_required)) THEN RAISE EXCEPTION 'Select one of the four required document categories.'; END IF;
  IF p_file_path IS NULL OR p_file_path = '' OR p_file_path LIKE '%..%' OR p_file_path NOT LIKE auth.uid()::text || '/%' THEN
    RAISE EXCEPTION 'Invalid private document path.';
  END IF;
  IF COALESCE(p_file_size,0) <= 0 OR p_file_size > 10485760 THEN RAISE EXCEPTION 'File size must be greater than zero and no larger than 10 MB.'; END IF;
  IF p_mime_type NOT IN ('application/pdf','image/jpeg','image/png','image/webp') THEN
    RAISE EXCEPTION 'Allowed file types are PDF, JPEG, PNG, and WebP.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'patient-documents' AND name = p_file_path) THEN
    RAISE EXCEPTION 'The uploaded file was not found in private Storage. Please upload it again.';
  END IF;

  IF p_replaces_document_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.patient_documents
    WHERE document_id = p_replaces_document_id AND patient_id = v_patient.patient_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Document to replace was not found.'; END IF;
    IF v_old.verification_status = 'Verified' AND v_old.correction_requested = false AND v_old.is_outdated = false THEN
      RAISE EXCEPTION 'Verified documents remain available for succeeding bookings. Replacement requires a staff update request.';
    END IF;
  ELSE
    SELECT * INTO v_old FROM public.patient_documents
    WHERE patient_id = v_patient.patient_id AND document_type = p_document_type AND is_current = true
    ORDER BY uploaded_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND AND v_old.verification_status = 'Verified' AND v_old.correction_requested = false AND v_old.is_outdated = false THEN
      RAISE EXCEPTION 'This document is already verified and can be reused. Ask the center if an updated copy is required.';
    END IF;
  END IF;

  IF v_old.document_id IS NOT NULL THEN
    v_version := v_old.version + 1;
    UPDATE public.patient_documents
    SET is_current = false, is_outdated = true
    WHERE document_id = v_old.document_id;
  END IF;

  INSERT INTO public.patient_documents (
    patient_id, document_type, file_path, file_name, file_size, mime_type, storage_bucket,
    uploaded_by, verification_status, is_released_to_patient, is_current, version,
    replaces_document_id, created_at, updated_at
  ) VALUES (
    v_patient.patient_id, p_document_type, p_file_path, p_file_name, p_file_size, p_mime_type,
    'patient-documents', auth.uid(), 'Pending', true, true, v_version,
    v_old.document_id, now(), now()
  ) RETURNING document_id INTO v_id;

  SELECT appointment_id INTO v_appointment FROM public.appointments
  WHERE patient_id = v_patient.patient_id AND is_cancelled = false
    AND appointment_status IN ('Pending','Under Review','Confirmed')
  ORDER BY created_at DESC LIMIT 1;

  PERFORM public.notify_all_staff(
    CASE WHEN v_old.document_id IS NULL THEN 'New Document Submission' ELSE 'Corrected Document Submitted' END,
    format('%s submitted %s (%s).', v_patient.full_name, p_document_type, p_file_name),
    CASE WHEN v_old.document_id IS NULL THEN 'New Document Submission' ELSE 'Corrected Document Submitted' END,
    v_appointment,
    jsonb_build_object('panel','staff','section','patient-record','patient_id',v_patient.patient_id,
      'document_id',v_id,'tab','documents','appointment_id',v_appointment)
  );

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Patient Document Uploaded', 'Documents', v_id::text,
    jsonb_build_object('document_type',p_document_type,'file_name',p_file_name,'file_size',p_file_size,
      'mime_type',p_mime_type,'version',v_version,'replaces',v_old.document_id));
  RETURN jsonb_build_object('success',true,'document_id',v_id,'verification_status','Pending','version',v_version);
END $$;

CREATE OR REPLACE FUNCTION public.verify_document(
  p_document_id uuid, p_status text, p_remarks text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_doc public.patient_documents%ROWTYPE; v_title text; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('verify_documents') THEN RAISE EXCEPTION 'Unauthorized: document verification permission required.'; END IF;
  IF p_status NOT IN ('Verified','Needs Correction','Rejected') THEN RAISE EXCEPTION 'Invalid document verification status.'; END IF;
  IF p_status <> 'Verified' AND NULLIF(trim(COALESCE(p_remarks,'')),'') IS NULL THEN
    RAISE EXCEPTION 'Provide remarks when rejecting a document or requesting correction.';
  END IF;
  SELECT * INTO v_doc FROM public.patient_documents WHERE document_id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document not found.'; END IF;

  UPDATE public.patient_documents SET
    verification_status = p_status, remarks = p_remarks,
    reviewed_by = public.current_staff_id(), reviewed_at = now(),
    correction_requested = p_status <> 'Verified',
    correction_notes = CASE WHEN p_status = 'Verified' THEN NULL ELSE p_remarks END,
    correction_requested_by = CASE WHEN p_status = 'Verified' THEN NULL ELSE public.current_staff_id() END,
    correction_requested_at = CASE WHEN p_status = 'Verified' THEN NULL ELSE now() END,
    is_outdated = p_status <> 'Verified',
    is_released_to_patient = true
  WHERE document_id = p_document_id;

  v_title := CASE p_status WHEN 'Verified' THEN 'Document Verified'
    WHEN 'Needs Correction' THEN 'Document Correction Required' ELSE 'Document Rejected' END;
  v_destination := jsonb_build_object('panel','patient','section','my-records','tab','documents','document_id',p_document_id);
  PERFORM public.notify_patient(v_doc.patient_id, v_title,
    format('Your %s was marked %s.%s', v_doc.document_type, p_status,
      CASE WHEN p_remarks IS NULL THEN '' ELSE ' Staff remarks: ' || p_remarks END),
    v_title, NULL, p_document_id, NULL, v_destination, 'Open document');

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    CASE p_status WHEN 'Verified' THEN 'Document Verified' ELSE 'Document Verification Action' END,
    'Documents', p_document_id::text, jsonb_build_object('status',p_status,'remarks',p_remarks,'document_type',v_doc.document_type));
  RETURN jsonb_build_object('success',true,'document_id',p_document_id,'verification_status',p_status);
END $$;

CREATE OR REPLACE FUNCTION public.register_authorized_medical_file(
  p_patient_id uuid, p_file_path text, p_file_name text, p_file_size bigint,
  p_mime_type text, p_is_released boolean DEFAULT false, p_remarks text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $$
DECLARE v_patient public.patients%ROWTYPE; v_id uuid; v_version int; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('release_records') THEN RAISE EXCEPTION 'Unauthorized: record-release permission required.'; END IF;
  SELECT * INTO v_patient FROM public.patients WHERE patient_id = p_patient_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Patient not found.'; END IF;
  IF p_file_path IS NULL OR p_file_path LIKE '%..%' OR p_file_path NOT LIKE v_patient.user_id::text || '/%' THEN
    RAISE EXCEPTION 'Invalid authorized medical file path.';
  END IF;
  IF COALESCE(p_file_size,0) <= 0 OR p_file_size > 10485760 THEN RAISE EXCEPTION 'File size must be no larger than 10 MB.'; END IF;
  IF p_mime_type NOT IN ('application/pdf','image/jpeg','image/png','image/webp') THEN RAISE EXCEPTION 'Unsupported file type.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'authorized-medical-files' AND name = p_file_path) THEN
    RAISE EXCEPTION 'The uploaded file was not found in private Storage.';
  END IF;
  SELECT COALESCE(max(version),0) + 1 INTO v_version FROM public.patient_documents
  WHERE patient_id = p_patient_id AND document_type = 'Authorized Medical Record';

  INSERT INTO public.patient_documents (
    patient_id, document_type, file_path, file_name, file_size, mime_type, storage_bucket,
    uploaded_by, verification_status, reviewed_by, reviewed_at, remarks,
    is_released_to_patient, is_current, version
  ) VALUES (
    p_patient_id, 'Authorized Medical Record', p_file_path, p_file_name, p_file_size, p_mime_type,
    'authorized-medical-files', auth.uid(), 'Verified', public.current_staff_id(), now(), p_remarks,
    COALESCE(p_is_released,false), true, v_version
  ) RETURNING document_id INTO v_id;

  IF COALESCE(p_is_released,false) THEN
    v_destination := jsonb_build_object('panel','patient','section','my-records','tab','documents','document_id',v_id);
    PERFORM public.notify_patient(p_patient_id, 'New Medical Record',
      'An authorized medical file has been released to your records.',
      'New Medical Record', NULL, v_id, NULL, v_destination, 'Open medical record');
  END IF;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Authorized Medical File Uploaded', 'Documents', v_id::text,
    jsonb_build_object('patient_id',p_patient_id,'file_name',p_file_name,'released',p_is_released));
  RETURN jsonb_build_object('success',true,'document_id',v_id,'is_released',COALESCE(p_is_released,false));
END $$;

CREATE OR REPLACE FUNCTION public.set_document_release(
  p_document_id uuid, p_release boolean, p_remarks text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_doc public.patient_documents%ROWTYPE; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('release_records') THEN RAISE EXCEPTION 'Unauthorized: record-release permission required.'; END IF;
  SELECT * INTO v_doc FROM public.patient_documents WHERE document_id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document not found.'; END IF;
  UPDATE public.patient_documents SET
    is_released_to_patient = COALESCE(p_release,false),
    remarks = COALESCE(NULLIF(trim(p_remarks),''), remarks),
    reviewed_by = public.current_staff_id(), reviewed_at = now()
  WHERE document_id = p_document_id;
  IF COALESCE(p_release,false) THEN
    v_destination := jsonb_build_object('panel','patient','section','my-records','tab','documents','document_id',p_document_id);
    PERFORM public.notify_patient(v_doc.patient_id, 'New Medical Record',
      'An authorized medical document is now available in My Records.',
      'New Medical Record', NULL, p_document_id, NULL, v_destination, 'Open medical record');
  END IF;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Document Release Changed', 'Documents', p_document_id::text,
    jsonb_build_object('released',p_release,'remarks',p_remarks));
  RETURN jsonb_build_object('success',true,'is_released',COALESCE(p_release,false));
END $$;

CREATE OR REPLACE FUNCTION public.record_dialysis_session(
  p_appointment_id uuid, p_treatment_date date, p_start_time time without time zone,
  p_end_time time without time zone, p_pre_weight numeric DEFAULT NULL,
  p_post_weight numeric DEFAULT NULL, p_bp_pre text DEFAULT NULL, p_bp_post text DEFAULT NULL,
  p_ultrafiltration numeric DEFAULT NULL, p_session_status text DEFAULT 'Completed',
  p_treatment_notes text DEFAULT NULL, p_patient_visible_notes text DEFAULT NULL,
  p_is_released boolean DEFAULT false, p_released_remarks text DEFAULT NULL,
  p_attendance_flag text DEFAULT 'Attended'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_appt public.appointments%ROWTYPE; v_machine_id uuid; v_id uuid;
  v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('record_sessions') THEN RAISE EXCEPTION 'Unauthorized: session-recording permission required.'; END IF;
  IF p_end_time <= p_start_time THEN RAISE EXCEPTION 'Actual end time must be later than actual start time.'; END IF;
  IF p_attendance_flag NOT IN ('Scheduled','Attended','No-Show') THEN RAISE EXCEPTION 'Select an explicit attendance outcome.'; END IF;
  IF p_session_status NOT IN ('In Progress','Completed','Terminated Early') THEN RAISE EXCEPTION 'Invalid session status.'; END IF;
  SELECT * INTO v_appt FROM public.appointments WHERE appointment_id = p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;

  SELECT ms.machine_id INTO v_machine_id
  FROM public.machine_slots ms WHERE ms.machine_slot_id = v_appt.machine_slot_id;
  IF v_machine_id IS NULL THEN
    SELECT m.machine_id INTO v_machine_id FROM public.dialysis_machines m
    WHERE m.machine_code = v_appt.machine_snapshot ->> 'machine_code' LIMIT 1;
  END IF;
  IF v_machine_id IS NULL THEN RAISE EXCEPTION 'Assign a machine to the appointment before recording a dialysis session.'; END IF;

  INSERT INTO public.dialysis_sessions (
    appointment_id, patient_id, machine_id, recorded_by, treatment_date, actual_start_time, actual_end_time,
    pre_dialysis_weight, post_dialysis_weight, blood_pressure_pre, blood_pressure_post, ultrafiltration_volume,
    session_status, is_released_to_patient, released_at, released_by, released_remarks,
    patient_visible_notes, treatment_notes
  ) VALUES (
    p_appointment_id, v_appt.patient_id, v_machine_id, public.current_staff_id(), p_treatment_date,
    p_start_time, p_end_time, p_pre_weight, p_post_weight, p_bp_pre, p_bp_post, p_ultrafiltration,
    p_session_status, COALESCE(p_is_released,false),
    CASE WHEN COALESCE(p_is_released,false) THEN now() ELSE NULL END,
    CASE WHEN COALESCE(p_is_released,false) THEN public.current_staff_id() ELSE NULL END,
    p_released_remarks, p_patient_visible_notes, p_treatment_notes
  ) ON CONFLICT (appointment_id) DO UPDATE SET
    patient_id = EXCLUDED.patient_id, machine_id = EXCLUDED.machine_id, recorded_by = EXCLUDED.recorded_by,
    treatment_date = EXCLUDED.treatment_date, actual_start_time = EXCLUDED.actual_start_time,
    actual_end_time = EXCLUDED.actual_end_time, pre_dialysis_weight = EXCLUDED.pre_dialysis_weight,
    post_dialysis_weight = EXCLUDED.post_dialysis_weight, blood_pressure_pre = EXCLUDED.blood_pressure_pre,
    blood_pressure_post = EXCLUDED.blood_pressure_post, ultrafiltration_volume = EXCLUDED.ultrafiltration_volume,
    session_status = EXCLUDED.session_status, is_released_to_patient = EXCLUDED.is_released_to_patient,
    released_at = EXCLUDED.released_at, released_by = EXCLUDED.released_by,
    released_remarks = EXCLUDED.released_remarks, patient_visible_notes = EXCLUDED.patient_visible_notes,
    treatment_notes = EXCLUDED.treatment_notes
  RETURNING session_id INTO v_id;

  UPDATE public.appointments SET
    attendance_flag = p_attendance_flag,
    attendance_recorded_by = public.current_staff_id(),
    attendance_recorded_at = now()
  WHERE appointment_id = p_appointment_id;

  UPDATE public.machine_slots SET slot_status = 'Completed'
  WHERE machine_slot_id = v_appt.machine_slot_id AND slot_status IN ('Booked','Reserved');

  IF COALESCE(p_is_released,false) THEN
    v_destination := jsonb_build_object('panel','patient','section','my-records','tab','history','session_id',v_id);
    PERFORM public.notify_patient(v_appt.patient_id, 'New Medical Record',
      format('Your dialysis session record for %s has been released.', to_char(p_treatment_date,'Mon DD, YYYY')),
      'New Medical Record', p_appointment_id, NULL, v_id, v_destination, 'Open session details');
  END IF;

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Dialysis Session Recorded', 'Dialysis Sessions', v_id::text,
    jsonb_build_object('appointment_id',p_appointment_id,'treatment_date',p_treatment_date,
      'session_status',p_session_status,'released',p_is_released,'attendance',p_attendance_flag));
  RETURN jsonb_build_object('success',true,'session_id',v_id,'is_released',COALESCE(p_is_released,false));
END $$;

CREATE OR REPLACE FUNCTION public.set_session_release(
  p_session_id uuid, p_release boolean, p_released_remarks text DEFAULT NULL,
  p_patient_visible_notes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_session public.dialysis_sessions%ROWTYPE; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('release_records') THEN RAISE EXCEPTION 'Unauthorized: record-release permission required.'; END IF;
  SELECT * INTO v_session FROM public.dialysis_sessions WHERE session_id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found.'; END IF;
  UPDATE public.dialysis_sessions SET
    is_released_to_patient = COALESCE(p_release,false),
    released_at = CASE WHEN COALESCE(p_release,false) THEN now() ELSE NULL END,
    released_by = CASE WHEN COALESCE(p_release,false) THEN public.current_staff_id() ELSE NULL END,
    released_remarks = p_released_remarks,
    patient_visible_notes = COALESCE(p_patient_visible_notes, patient_visible_notes)
  WHERE session_id = p_session_id;
  IF COALESCE(p_release,false) THEN
    v_destination := jsonb_build_object('panel','patient','section','my-records','tab','history','session_id',p_session_id);
    PERFORM public.notify_patient(v_session.patient_id, 'New Medical Record',
      'An official dialysis session record has been released to your account.',
      'New Medical Record', v_session.appointment_id, NULL, p_session_id, v_destination, 'Open session details');
  END IF;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Dialysis Session Release Changed', 'Dialysis Sessions', p_session_id::text,
    jsonb_build_object('released',p_release,'remarks',p_released_remarks));
  RETURN jsonb_build_object('success',true,'session_id',p_session_id,'is_released',COALESCE(p_release,false));
END $$;

CREATE OR REPLACE FUNCTION public.assert_record_access(p_patient_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF NOT public.is_active_staff() AND p_patient_id IS DISTINCT FROM public.current_patient_id() THEN
    RAISE EXCEPTION 'You are not authorized to view this patient record.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_appointment_detail(p_appointment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_result jsonb; v_patient_id uuid;
BEGIN
  SELECT patient_id INTO v_patient_id FROM public.appointments WHERE appointment_id = p_appointment_id;
  IF v_patient_id IS NULL THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  PERFORM public.assert_record_access(v_patient_id);

  SELECT jsonb_build_object(
    'appointment', to_jsonb(a),
    'patient', to_jsonb(p),
    'medical_profile', COALESCE((SELECT to_jsonb(m) FROM public.patient_medical_profiles m WHERE m.patient_id = p.patient_id), '{}'::jsonb),
    'documents', COALESCE((
      SELECT jsonb_agg(to_jsonb(d) || jsonb_build_object(
        'reviewer_name', COALESCE((SELECT full_name FROM public.staff s WHERE s.staff_id = d.reviewed_by), '—')
      ) ORDER BY d.document_type, d.uploaded_at DESC)
      FROM public.patient_documents d WHERE d.patient_id = p.patient_id AND d.is_current = true), '[]'::jsonb),
    'machine', COALESCE((
      SELECT jsonb_build_object('machine_slot_id',ms.machine_slot_id,'machine_id',m.machine_id,
        'machine_code',m.machine_code,'machine_name',m.machine_name,'slot_status',ms.slot_status,
        'schedule_date',ms.schedule_date,'start_time',ms.start_time,'end_time',ms.end_time)
      FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id = ms.machine_id
      WHERE ms.machine_slot_id = a.machine_slot_id), '{}'::jsonb),
    'processed_by_name', COALESCE((SELECT full_name FROM public.staff s WHERE s.staff_id = a.processed_by), '—'),
    'config', public.get_system_config()
  ) INTO v_result
  FROM public.appointments a JOIN public.patients p ON p.patient_id = a.patient_id
  WHERE a.appointment_id = p_appointment_id;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.get_patient_record(p_patient_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_result jsonb;
BEGIN
  PERFORM public.assert_record_access(p_patient_id);
  SELECT jsonb_build_object(
    'patient', to_jsonb(p),
    'medical_profile', COALESCE((SELECT to_jsonb(m) FROM public.patient_medical_profiles m WHERE m.patient_id = p.patient_id), '{}'::jsonb),
    'documents', COALESCE((
      SELECT jsonb_agg(to_jsonb(d) || jsonb_build_object('reviewer_name',
        COALESCE((SELECT full_name FROM public.staff s WHERE s.staff_id = d.reviewed_by),'—'))
        ORDER BY d.uploaded_at DESC)
      FROM public.patient_documents d WHERE d.patient_id = p.patient_id), '[]'::jsonb),
    'appointments', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) || jsonb_build_object('machine_code',
        COALESCE((SELECT m.machine_code FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id=ms.machine_id WHERE ms.machine_slot_id=a.machine_slot_id), a.machine_snapshot ->> 'machine_code','—'))
        ORDER BY a.created_at DESC)
      FROM public.appointments a WHERE a.patient_id = p.patient_id), '[]'::jsonb),
    'sessions', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object('machine_code',
        COALESCE((SELECT machine_code FROM public.dialysis_machines m WHERE m.machine_id=s.machine_id),'—'),
        'recorded_by_name', COALESCE((SELECT full_name FROM public.staff st WHERE st.staff_id=s.recorded_by),'—'))
        ORDER BY s.treatment_date DESC)
      FROM public.dialysis_sessions s WHERE s.patient_id = p.patient_id), '[]'::jsonb)
  ) INTO v_result FROM public.patients p WHERE p.patient_id = p_patient_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'Patient not found.'; END IF;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.upsert_machine(
  p_machine_id uuid DEFAULT NULL, p_machine_code text DEFAULT NULL, p_machine_name text DEFAULT NULL,
  p_machine_status text DEFAULT 'Available', p_description text DEFAULT NULL,
  p_maintenance_remarks text DEFAULT NULL, p_daily_capacity integer DEFAULT NULL,
  p_is_active boolean DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_id uuid; v_capacity int; v_future int; v_active boolean; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('manage_machines') THEN RAISE EXCEPTION 'Unauthorized: machine-management permission required.'; END IF;
  IF NULLIF(trim(COALESCE(p_machine_code,'')),'') IS NULL OR NULLIF(trim(COALESCE(p_machine_name,'')),'') IS NULL THEN
    RAISE EXCEPTION 'Machine code and machine name are required.';
  END IF;
  IF p_machine_status NOT IN ('Available','Occupied','Maintenance','Offline','Unavailable') THEN
    RAISE EXCEPTION 'Invalid machine status.';
  END IF;
  v_capacity := COALESCE(p_daily_capacity, jsonb_array_length(public.get_system_config() -> 'time_slots'));
  IF v_capacity < 1 THEN RAISE EXCEPTION 'Daily capacity must be at least one.'; END IF;
  v_active := COALESCE(p_is_active, p_machine_status NOT IN ('Offline','Unavailable'));

  IF p_machine_id IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.dialysis_machines WHERE lower(machine_code)=lower(trim(p_machine_code))) THEN
      RAISE EXCEPTION 'Machine code % is already registered.', p_machine_code;
    END IF;
    INSERT INTO public.dialysis_machines (
      machine_code,machine_name,machine_status,description,maintenance_remarks,daily_capacity,
      is_active,maintenance_started_at,created_by,updated_by
    ) VALUES (
      trim(p_machine_code),trim(p_machine_name),p_machine_status,p_description,p_maintenance_remarks,
      v_capacity,v_active,CASE WHEN p_machine_status IN ('Maintenance','Offline','Unavailable') THEN now() ELSE NULL END,
      auth.uid(),auth.uid()
    ) RETURNING machine_id INTO v_id;
  ELSE
    SELECT machine_id INTO v_id FROM public.dialysis_machines WHERE machine_id = p_machine_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Machine not found.'; END IF;
    IF EXISTS (SELECT 1 FROM public.dialysis_machines
      WHERE lower(machine_code)=lower(trim(p_machine_code)) AND machine_id <> v_id) THEN
      RAISE EXCEPTION 'Machine code % is already registered.', p_machine_code;
    END IF;
    IF p_machine_status IN ('Maintenance','Offline','Unavailable') THEN
      SELECT count(*)::int INTO v_future FROM public.machine_slots
      WHERE machine_id = v_id AND schedule_date >= public.app_today()
        AND slot_status IN ('Booked','Reserved');
      IF v_future > 0 THEN
        RAISE EXCEPTION 'This machine has % future reserved appointment(s). Reassign those appointments before marking it unavailable.', v_future;
      END IF;
    END IF;
    UPDATE public.dialysis_machines SET
      machine_code = trim(p_machine_code), machine_name = trim(p_machine_name),
      machine_status = p_machine_status, description = p_description,
      maintenance_remarks = p_maintenance_remarks, daily_capacity = v_capacity,
      is_active = v_active,
      maintenance_started_at = CASE WHEN p_machine_status IN ('Maintenance','Offline','Unavailable') THEN COALESCE(maintenance_started_at, now()) ELSE NULL END,
      updated_by = auth.uid()
    WHERE machine_id = v_id;

    IF p_machine_status IN ('Maintenance','Offline','Unavailable') THEN
      UPDATE public.machine_slots SET slot_status = 'Maintenance'
      WHERE machine_id = v_id AND schedule_date >= public.app_today() AND slot_status IN ('Available','Reserved');
    ELSE
      UPDATE public.machine_slots SET slot_status = 'Available'
      WHERE machine_id = v_id AND schedule_date >= public.app_today() AND slot_status = 'Maintenance';
    END IF;
  END IF;

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    CASE WHEN p_machine_id IS NULL THEN 'Machine Registered' ELSE 'Machine Status / Information Updated' END,
    'Machine Management', v_id::text,
    jsonb_build_object('machine_code',p_machine_code,'machine_status',p_machine_status,
      'daily_capacity',v_capacity,'maintenance_remarks',p_maintenance_remarks,'is_active',v_active));
  RETURN jsonb_build_object('success',true,'machine_id',v_id,'machine_status',p_machine_status);
END $$;

DO $grants$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'register_patient_document(text,text,text,bigint,text,uuid)',
    'verify_document(uuid,text,text)',
    'register_authorized_medical_file(uuid,text,text,bigint,text,boolean,text)',
    'set_document_release(uuid,boolean,text)',
    'record_dialysis_session(uuid,date,time without time zone,time without time zone,numeric,numeric,text,text,numeric,text,text,text,boolean,text,text)',
    'set_session_release(uuid,boolean,text,text)',
    'get_appointment_detail(uuid)',
    'get_patient_record(uuid)',
    'upsert_machine(uuid,text,text,text,text,text,integer,boolean)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
  FOREACH fn IN ARRAY ARRAY['assert_record_access(uuid)'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', fn);
  END LOOP;
END $grants$;

-- Reliance Dialysis Center Inc. — protected account operations and operational analytics from actual records

CREATE OR REPLACE FUNCTION public.admin_set_account_status(
  p_target_user_id uuid, p_status text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $$
DECLARE v_email text; v_actor jsonb := public.current_actor(); v_role text;
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  IF p_status NOT IN ('Active','Inactive') THEN RAISE EXCEPTION 'Status must be Active or Inactive.'; END IF;
  IF p_target_user_id = auth.uid() AND p_status = 'Inactive' THEN
    RAISE EXCEPTION 'You cannot deactivate your own active Administrator account.';
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = p_target_user_id;
  IF v_email IS NULL THEN RAISE EXCEPTION 'User account not found.'; END IF;

  UPDATE public.patients SET
    account_status = p_status,
    deactivated_at = CASE WHEN p_status = 'Inactive' THEN now() ELSE NULL END,
    deactivated_by = CASE WHEN p_status = 'Inactive' THEN auth.uid() ELSE NULL END
  WHERE user_id = p_target_user_id;
  UPDATE public.staff SET
    account_status = p_status,
    deactivated_at = CASE WHEN p_status = 'Inactive' THEN now() ELSE NULL END,
    deactivated_by = CASE WHEN p_status = 'Inactive' THEN auth.uid() ELSE NULL END
  WHERE user_id = p_target_user_id;

  UPDATE auth.users SET
    banned_until = CASE WHEN p_status = 'Inactive' THEN now() + interval '100 years' ELSE NULL END,
    updated_at = now()
  WHERE id = p_target_user_id;

  SELECT role INTO v_role FROM public.staff WHERE user_id = p_target_user_id;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details, severity)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    CASE WHEN p_status='Active' THEN 'Account Activated' ELSE 'Account Deactivated' END,
    'User Management', p_target_user_id::text,
    jsonb_build_object('email',v_email,'status',p_status,'target_role',COALESCE(v_role,'patient')), 'Warning');
  RETURN jsonb_build_object('success',true,'user_id',p_target_user_id,'status',p_status);
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_user_role(
  p_target_user_id uuid, p_new_role text, p_position text DEFAULT 'Dialysis Nurse'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $$
DECLARE v_email text; v_name text; v_contact text; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  IF p_target_user_id = auth.uid() AND p_new_role <> 'super_admin' THEN
    RAISE EXCEPTION 'You cannot demote your own active Administrator account.';
  END IF;
  IF p_new_role NOT IN ('patient','staff','super_admin') THEN RAISE EXCEPTION 'Invalid authorized role.'; END IF;
  SELECT email, COALESCE(raw_user_meta_data ->> 'full_name', split_part(email,'@',1)) INTO v_email, v_name
  FROM auth.users WHERE id = p_target_user_id;
  IF v_email IS NULL THEN RAISE EXCEPTION 'User account not found.'; END IF;

  IF p_new_role IN ('staff','super_admin') THEN
    SELECT COALESCE(full_name,v_name), contact_number INTO v_name, v_contact
    FROM public.patients WHERE user_id = p_target_user_id;
    INSERT INTO public.staff (user_id,email,full_name,position,role,contact_number,account_status)
    VALUES (p_target_user_id,v_email,COALESCE(v_name,'Staff Member'),p_position,p_new_role,v_contact,'Active')
    ON CONFLICT (user_id) DO UPDATE SET
      role = EXCLUDED.role, position = EXCLUDED.position, account_status = 'Active',
      email = EXCLUDED.email, full_name = EXCLUDED.full_name;
    UPDATE public.patients SET account_status = 'Inactive' WHERE user_id = p_target_user_id;
  ELSE
    UPDATE public.staff SET account_status = 'Inactive' WHERE user_id = p_target_user_id;
    INSERT INTO public.patients (user_id,email,full_name,account_status)
    VALUES (p_target_user_id,v_email,v_name,'Active')
    ON CONFLICT (user_id) DO UPDATE SET account_status = 'Active', email = EXCLUDED.email;
  END IF;

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details, severity)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Updated User Authorized Role', 'User Management', p_target_user_id::text,
    jsonb_build_object('email',v_email,'new_role',p_new_role,'position',p_position), 'Warning');
  RETURN jsonb_build_object('success',true,'role',p_new_role);
END $$;

CREATE OR REPLACE FUNCTION public.get_staff_dashboard_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_today date := public.app_today(); v_result jsonb;
BEGIN
  IF NOT public.is_active_staff() THEN RAISE EXCEPTION 'Unauthorized: active staff access required.'; END IF;
  SELECT jsonb_build_object(
    'today', v_today,
    'todays_appointments', (SELECT count(*)::int FROM public.appointments WHERE COALESCE(confirmed_date,requested_date)=v_today AND is_cancelled=false),
    'new_requests', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Pending' AND is_cancelled=false),
    'under_review', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Under Review' AND is_cancelled=false),
    'confirmed', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Confirmed' AND is_cancelled=false),
    'available_machines', (SELECT count(*)::int FROM public.dialysis_machines WHERE is_active=true AND machine_status IN ('Available','Occupied')),
    'occupied_machines', (SELECT count(*)::int FROM public.dialysis_machines WHERE machine_status='Occupied'),
    'documents_awaiting_verification', (SELECT count(*)::int FROM public.patient_documents WHERE is_current=true AND verification_status IN ('Pending','Needs Correction')),
    'completed_sessions_today', (SELECT count(*)::int FROM public.dialysis_sessions WHERE treatment_date=v_today AND session_status='Completed'),
    'recent_activities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('audit_id',audit_id,'activity',activity,'module',affected_module,
        'record_id',affected_record_id,'actor',COALESCE(actor_name,actor_email,'System'),'created_at',created_at)
        ORDER BY created_at DESC)
      FROM (SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT 8) q), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.get_analytics_bundle(
  p_start_date date, p_end_date date, p_granularity text DEFAULT 'daily'
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_gran text; v_result jsonb; v_total_slots int; v_occupied_slots int;
  v_attended int; v_no_show int;
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date OR p_end_date - p_start_date > 366 THEN
    RAISE EXCEPTION 'Select a valid date range of up to 366 days.';
  END IF;
  v_gran := CASE WHEN lower(p_granularity) IN ('weekly','monthly') THEN lower(p_granularity) ELSE 'daily' END;

  SELECT count(*)::int INTO v_total_slots
  FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id=ms.machine_id
  WHERE ms.schedule_date BETWEEN p_start_date AND p_end_date
    AND m.is_active=true AND m.machine_status IN ('Available','Occupied')
    AND ms.slot_status NOT IN ('Cancelled','Maintenance');
  SELECT count(*)::int INTO v_occupied_slots
  FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id=ms.machine_id
  WHERE ms.schedule_date BETWEEN p_start_date AND p_end_date
    AND m.is_active=true AND m.machine_status IN ('Available','Occupied')
    AND ms.slot_status IN ('Reserved','Booked','Completed');
  SELECT count(*) FILTER (WHERE attendance_flag='Attended')::int,
         count(*) FILTER (WHERE attendance_flag='No-Show')::int
  INTO v_attended, v_no_show
  FROM public.appointments
  WHERE COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date;

  WITH appointment_trend AS (
    SELECT to_char(date_trunc(v_gran, COALESCE(confirmed_date,requested_date)::timestamp),'YYYY-MM-DD') AS period,
      count(*)::int AS total,
      count(*) FILTER (WHERE appointment_status='Pending')::int AS pending,
      count(*) FILTER (WHERE appointment_status='Under Review')::int AS under_review,
      count(*) FILTER (WHERE appointment_status='Confirmed')::int AS confirmed,
      count(*) FILTER (WHERE appointment_status='Rejected')::int AS rejected
    FROM public.appointments
    WHERE COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date
    GROUP BY 1 ORDER BY 1
  ), patient_trend AS (
    SELECT to_char(date_trunc(v_gran, created_at::timestamp),'YYYY-MM-DD') AS period, count(*)::int AS registrations
    FROM public.patients WHERE created_at::date BETWEEN p_start_date AND p_end_date GROUP BY 1 ORDER BY 1
  ), session_trend AS (
    SELECT to_char(date_trunc(v_gran, treatment_date::timestamp),'YYYY-MM-DD') AS period,
      count(*)::int AS total, count(*) FILTER (WHERE session_status='Completed')::int AS completed
    FROM public.dialysis_sessions WHERE treatment_date BETWEEN p_start_date AND p_end_date GROUP BY 1 ORDER BY 1
  ), demand_days AS (
    SELECT trim(to_char(requested_date,'Day')) AS label, count(*)::int AS requests
    FROM public.appointments WHERE requested_date BETWEEN p_start_date AND p_end_date GROUP BY 1 ORDER BY 2 DESC,1
  ), demand_slots AS (
    SELECT requested_time AS label, count(*)::int AS requests
    FROM public.appointments WHERE requested_date BETWEEN p_start_date AND p_end_date GROUP BY 1 ORDER BY 2 DESC,1
  ), machine_util AS (
    SELECT m.machine_code, m.machine_name,
      count(ms.machine_slot_id) FILTER (WHERE ms.slot_status NOT IN ('Cancelled','Maintenance'))::int AS available_slots,
      count(ms.machine_slot_id) FILTER (WHERE ms.slot_status IN ('Reserved','Booked','Completed'))::int AS occupied_slots
    FROM public.dialysis_machines m LEFT JOIN public.machine_slots ms
      ON ms.machine_id=m.machine_id AND ms.schedule_date BETWEEN p_start_date AND p_end_date
    WHERE m.is_active=true AND m.machine_status IN ('Available','Occupied')
    GROUP BY m.machine_id,m.machine_code,m.machine_name ORDER BY m.machine_code
  )
  SELECT jsonb_build_object(
    'period', jsonb_build_object('start',p_start_date,'end',p_end_date,'granularity',v_gran,'timezone','Asia/Manila'),
    'definition', jsonb_build_object(
      'available_slot','One generated MACHINE_SLOTS row for an active machine not marked Maintenance/Offline/Unavailable during the selected range.',
      'occupied_slot','A reserved, booked, or completed machine slot in the same range.',
      'utilization_formula','(occupied machine slots / total available machine slots) × 100',
      'no_show_formula','(explicit No-Show appointments / (explicit Attended + explicit No-Show appointments)) × 100. Scheduled records are excluded; no assumption is made from missing status.'
    ),
    'patients', jsonb_build_object(
      'total_registered', (SELECT count(*)::int FROM public.patients),
      'new_in_range', (SELECT count(*)::int FROM public.patients WHERE created_at::date BETWEEN p_start_date AND p_end_date),
      'trend', COALESCE((SELECT jsonb_agg(row_to_json(patient_trend)) FROM patient_trend),'[]'::jsonb)
    ),
    'appointments', jsonb_build_object(
      'total_in_range', (SELECT count(*)::int FROM public.appointments WHERE COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date),
      'pending', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Pending' AND COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date),
      'under_review', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Under Review' AND COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date),
      'confirmed', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Confirmed' AND COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date),
      'rejected', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Rejected' AND COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date),
      'rescheduling_requests', (SELECT count(*)::int FROM public.appointments WHERE created_at::date BETWEEN p_start_date AND p_end_date AND (status_history::text ILIKE '%Reschedule Requested%' OR reschedule_request <> '{}'::jsonb)),
      'cancellation_requests', (SELECT count(*)::int FROM public.appointments WHERE created_at::date BETWEEN p_start_date AND p_end_date AND (status_history::text ILIKE '%Cancellation%' OR cancellation_request <> '{}'::jsonb OR is_cancelled=true)),
      'trend', COALESCE((SELECT jsonb_agg(row_to_json(appointment_trend)) FROM appointment_trend),'[]'::jsonb)
    ),
    'sessions', jsonb_build_object(
      'completed_in_range', (SELECT count(*)::int FROM public.dialysis_sessions WHERE treatment_date BETWEEN p_start_date AND p_end_date AND session_status='Completed'),
      'daily', (SELECT count(*)::int FROM public.dialysis_sessions WHERE treatment_date = public.app_today()),
      'weekly', (SELECT count(*)::int FROM public.dialysis_sessions WHERE treatment_date >= date_trunc('week', public.app_today()::timestamp)::date),
      'monthly', (SELECT count(*)::int FROM public.dialysis_sessions WHERE treatment_date >= date_trunc('month', public.app_today()::timestamp)::date),
      'trend', COALESCE((SELECT jsonb_agg(row_to_json(session_trend)) FROM session_trend),'[]'::jsonb)
    ),
    'machine_utilization', jsonb_build_object(
      'total_available_slots', v_total_slots, 'occupied_slots', v_occupied_slots,
      'rate', CASE WHEN v_total_slots > 0 THEN round((v_occupied_slots::numeric / v_total_slots::numeric) * 100, 2) ELSE 0 END,
      'by_machine', COALESCE((SELECT jsonb_agg(row_to_json(machine_util)) FROM machine_util),'[]'::jsonb)
    ),
    'demand', jsonb_build_object(
      'by_day', COALESCE((SELECT jsonb_agg(row_to_json(demand_days)) FROM demand_days),'[]'::jsonb),
      'by_slot', COALESCE((SELECT jsonb_agg(row_to_json(demand_slots)) FROM demand_slots),'[]'::jsonb),
      'trend', COALESCE((SELECT jsonb_agg(row_to_json(appointment_trend)) FROM appointment_trend),'[]'::jsonb),
      'high_demand_periods', COALESCE((SELECT jsonb_agg(row_to_json(q)) FROM (SELECT * FROM appointment_trend ORDER BY total DESC LIMIT 5) q),'[]'::jsonb)
    ),
    'no_show', jsonb_build_object(
      'attended_recorded', v_attended, 'no_show_recorded', v_no_show,
      'expected_recorded', v_attended + v_no_show,
      'rate', CASE WHEN (v_attended+v_no_show) > 0 THEN round((v_no_show::numeric / (v_attended+v_no_show)::numeric) * 100, 2) ELSE 0 END,
      'note', 'Only explicit staff-recorded Attended and No-Show outcomes are included. Scheduled records are excluded.'
    ),
    'appointment_status_counts', COALESCE((
      SELECT jsonb_object_agg(appointment_status, n) FROM (
        SELECT appointment_status, count(*)::int AS n FROM public.appointments
        WHERE COALESCE(confirmed_date,requested_date) BETWEEN p_start_date AND p_end_date GROUP BY appointment_status
      ) q), '{}'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  SELECT jsonb_build_object(
    'total_patients', (SELECT count(*)::int FROM public.patients),
    'active_staff', (SELECT count(*)::int FROM public.staff WHERE account_status='Active'),
    'total_appointments', (SELECT count(*)::int FROM public.appointments),
    'pending', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Pending'),
    'under_review', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Under Review'),
    'confirmed', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Confirmed'),
    'rejected', (SELECT count(*)::int FROM public.appointments WHERE appointment_status='Rejected'),
    'completed_sessions', (SELECT count(*)::int FROM public.dialysis_sessions WHERE session_status='Completed'),
    'available_machines', (SELECT count(*)::int FROM public.dialysis_machines WHERE is_active=true AND machine_status IN ('Available','Occupied')),
    'total_machines', (SELECT count(*)::int FROM public.dialysis_machines WHERE is_active=true),
    'registered_accounts', (SELECT count(*)::int FROM public.patients) + (SELECT count(*)::int FROM public.staff),
    'completed_appointments', (SELECT count(DISTINCT appointment_id)::int FROM public.dialysis_sessions WHERE session_status='Completed' AND appointment_id IS NOT NULL),
    'missed_appointments', (SELECT count(*)::int FROM public.appointments WHERE attendance_flag='No-Show'),
    'analytics', public.get_analytics_bundle((public.app_today() - interval '29 days')::date, public.app_today(), 'daily'),
    'recent_activities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('audit_id',audit_id,'activity',activity,'module',affected_module,
        'record_id',affected_record_id,'actor',COALESCE(actor_name,actor_email,'System'),'created_at',created_at,'severity',severity)
        ORDER BY created_at DESC)
      FROM (SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT 10) q), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;

-- Legacy staff-creation SQL RPC uses direct auth.users inserts; the frontend uses the secure Edge Function instead.
DO $revoke$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
             WHERE n.nspname='public' AND p.proname='admin_create_staff_account') THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.admin_create_staff_account(text,text,text,text,text,text,jsonb) FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.admin_create_staff_account(text,text,text,text,text,text,jsonb) TO service_role';
  END IF;
END $revoke$;

DO $grants$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'admin_set_account_status(uuid,text)',
    'admin_assign_user_role(uuid,text,text)',
    'get_staff_dashboard_stats()',
    'get_analytics_bundle(date,date,text)',
    'get_admin_dashboard_stats()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
END $grants$;

-- Objectives alignment:
--   * Municipality stored on patients (dropdown; existing patients matched from address text and flagged for staff confirmation).
--   * Staff open/close machine slots (Maintenance) for schedule availability; booked slots are protected.
--   * Super-admin analytics insights: demographics, attendance outcomes, recurring schedules,
--     machine window utilization and rule-based recommendations. Existing get_analytics_bundle is unchanged.

-- 1. Municipality on patients -------------------------------------------------
ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS municipality text,
  ADD COLUMN IF NOT EXISTS municipality_source text;

ALTER TABLE public.patients DROP CONSTRAINT IF EXISTS patients_municipality_check;
ALTER TABLE public.patients ADD CONSTRAINT patients_municipality_check CHECK (
  municipality IS NULL OR municipality IN (
    'Agoncillo','Alitagtag','Balayan','Balete','Batangas City','Bauan','Calaca','Calatagan','Cuenca','Ibaan',
    'Laurel','Lemery','Lian','Lipa City','Lobo','Mabini','Malvar','Mataasnakahoy','Nasugbu','Padre Garcia',
    'Rosario','San Jose','San Juan','San Luis','San Nicolas','San Pascual','Santa Teresita','Santo Tomas',
    'Taal','Talisay','Tanauan City','Taysan','Tingloy','Tuy','Outside Batangas'));

ALTER TABLE public.patients DROP CONSTRAINT IF EXISTS patients_municipality_source_check;
ALTER TABLE public.patients ADD CONSTRAINT patients_municipality_source_check CHECK (
  municipality_source IS NULL OR municipality_source IN ('Patient entered','Matched from address - staff to confirm','Staff confirmed'));

-- Backfill: only where exactly one Batangas municipality name appears as a whole word in the address.
WITH muni(name) AS (VALUES
  ('Agoncillo'),('Alitagtag'),('Balayan'),('Balete'),('Batangas City'),('Bauan'),('Calaca'),('Calatagan'),('Cuenca'),('Ibaan'),
  ('Laurel'),('Lemery'),('Lian'),('Lipa City'),('Lobo'),('Mabini'),('Malvar'),('Mataasnakahoy'),('Nasugbu'),('Padre Garcia'),
  ('Rosario'),('San Jose'),('San Juan'),('San Luis'),('San Nicolas'),('San Pascual'),('Santa Teresita'),('Santo Tomas'),
  ('Taal'),('Talisay'),('Tanauan City'),('Taysan'),('Tingloy'),('Tuy')),
matches AS (
  SELECT p.patient_id, min(m.name) AS name, count(*) AS n
  FROM public.patients p JOIN muni m ON p.address ~* ('\m' || m.name || '\M')
  WHERE p.municipality IS NULL
  GROUP BY p.patient_id
)
UPDATE public.patients p
SET municipality = m.name, municipality_source = 'Matched from address - staff to confirm'
FROM matches m
WHERE p.patient_id = m.patient_id AND m.n = 1;

-- Source tracking: a patient's own change is recorded as 'Patient entered'; staff changes as 'Staff confirmed'.
CREATE OR REPLACE FUNCTION public.set_municipality_source()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.municipality IS DISTINCT FROM OLD.municipality THEN
    IF NEW.municipality IS NULL THEN
      NEW.municipality_source := NULL;
    ELSIF auth.uid() IS NOT NULL AND NOT public.is_active_staff() THEN
      NEW.municipality_source := 'Patient entered';
    ELSE
      NEW.municipality_source := 'Staff confirmed';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_municipality_source() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_set_municipality_source ON public.patients;
CREATE TRIGGER trg_set_municipality_source
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.set_municipality_source();

-- Booking requires a municipality (server-side, matching the profile check).
DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.create_appointment_request(date,text,text)'::regprocedure) INTO d;
  IF d NOT LIKE '%v_patient.municipality IS NULL%' THEN
    d := replace(d, 'OR v_patient.address IS NULL OR v_patient.contact_number IS NULL THEN',
                    'OR v_patient.address IS NULL OR v_patient.municipality IS NULL OR v_patient.contact_number IS NULL THEN');
    EXECUTE d;
  END IF;
END $$;

-- Staff confirm or correct a municipality.
CREATE OR REPLACE FUNCTION public.confirm_patient_municipality(p_patient_id uuid, p_municipality text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_actor jsonb := public.current_actor(); v_old text;
BEGIN
  IF NOT public.has_staff_permission('verify_documents') THEN RAISE EXCEPTION 'Unauthorized: staff verification permission required.'; END IF;
  IF p_municipality IS NULL OR p_municipality NOT IN (
    'Agoncillo','Alitagtag','Balayan','Balete','Batangas City','Bauan','Calaca','Calatagan','Cuenca','Ibaan',
    'Laurel','Lemery','Lian','Lipa City','Lobo','Mabini','Malvar','Mataasnakahoy','Nasugbu','Padre Garcia',
    'Rosario','San Jose','San Juan','San Luis','San Nicolas','San Pascual','Santa Teresita','Santo Tomas',
    'Taal','Talisay','Tanauan City','Taysan','Tingloy','Tuy','Outside Batangas') THEN
    RAISE EXCEPTION 'Select a valid municipality.';
  END IF;
  SELECT municipality INTO v_old FROM public.patients WHERE patient_id = p_patient_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Patient not found.'; END IF;
  UPDATE public.patients SET municipality = p_municipality, municipality_source = 'Staff confirmed', updated_at = now()
  WHERE patient_id = p_patient_id;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Municipality Confirmed', 'Patient Record', p_patient_id::text,
    jsonb_build_object('from', v_old, 'to', p_municipality));
  RETURN jsonb_build_object('success', true, 'municipality', p_municipality);
END $$;

-- 2. Staff schedule availability: open or close a single unbooked machine slot ----
CREATE OR REPLACE FUNCTION public.set_machine_slot_status(p_machine_slot_id uuid, p_status text, p_remarks text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_old text; v_appt uuid; v_date date; v_start time; v_actor jsonb := public.current_actor();
BEGIN
  IF NOT public.has_staff_permission('manage_machines') THEN RAISE EXCEPTION 'Unauthorized: machine-management permission required.'; END IF;
  IF p_status NOT IN ('Available','Maintenance') THEN RAISE EXCEPTION 'A slot can only be set to Available or Maintenance here.'; END IF;
  SELECT slot_status, appointment_id, schedule_date, start_time INTO v_old, v_appt, v_date, v_start
  FROM public.machine_slots WHERE machine_slot_id = p_machine_slot_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Machine slot not found.'; END IF;
  IF v_appt IS NOT NULL THEN RAISE EXCEPTION 'This slot is booked. Reschedule or cancel the appointment before closing it.'; END IF;
  IF v_old NOT IN ('Available','Maintenance') THEN RAISE EXCEPTION 'This slot is %, so its status cannot be changed here.', v_old; END IF;
  IF v_old = p_status THEN RETURN jsonb_build_object('success', true, 'slot_status', p_status, 'unchanged', true); END IF;
  UPDATE public.machine_slots SET slot_status = p_status, updated_at = now() WHERE machine_slot_id = p_machine_slot_id;
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Machine Slot Status Changed', 'Machine Management', p_machine_slot_id::text,
    jsonb_build_object('schedule_date', v_date, 'start_time', v_start, 'from', v_old, 'to', p_status, 'remarks', p_remarks));
  RETURN jsonb_build_object('success', true, 'slot_status', p_status);
END $$;

-- 3. Analytics insights (objectives 4.2 - 4.5 and prescriptive recommendations) ----
CREATE OR REPLACE FUNCTION public.analytics_insights_core(p_start_date date, p_end_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_today date := public.app_today();
  v_att_explicit int; v_attended int; v_missed int; v_cancelled int; v_scheduled int;
  v_attendance_rate numeric; v_missed_rate numeric; v_cancel_rate numeric;
  v_recurring int; v_superseded int; v_verified int; v_unverified int; v_unmatched int; v_to_confirm int; v_no_muni int;
  v_age_sex jsonb; v_muni jsonb; v_weekday jsonb; v_windows jsonb; v_recs jsonb := '[]'::jsonb;
  w record; v_util numeric;
BEGIN
  -- Demographics: patients registered on or before the end date.
  WITH pats AS (
    SELECT sex, municipality, municipality_source, date_of_birth,
      CASE WHEN date_of_birth IS NULL THEN 'Not recorded'
           WHEN date_part('year', age(v_today, date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(v_today, date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(v_today, date_of_birth)) < 60 THEN '40-59'
           ELSE '60+' END AS age_group
    FROM public.patients WHERE created_at::date <= p_end_date
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('age_group', age_group, 'sex', sex, 'patients', n) ORDER BY age_group, sex), '[]'::jsonb)
  INTO v_age_sex
  FROM (SELECT age_group, COALESCE(NULLIF(sex,''),'Not recorded') AS sex, count(*)::int AS n FROM pats GROUP BY 1,2) x;

  WITH pats AS (
    SELECT municipality, municipality_source FROM public.patients WHERE created_at::date <= p_end_date
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('municipality', municipality, 'patients', n, 'to_confirm', c) ORDER BY n DESC, municipality), '[]'::jsonb)
  INTO v_muni
  FROM (SELECT COALESCE(municipality,'Not recorded') AS municipality, count(*)::int AS n,
               count(*) FILTER (WHERE municipality_source = 'Matched from address - staff to confirm')::int AS c
        FROM pats GROUP BY 1) x;

  SELECT count(*) FILTER (WHERE municipality_source = 'Matched from address - staff to confirm')::int,
         count(*) FILTER (WHERE municipality IS NULL)::int
  INTO v_to_confirm, v_no_muni
  FROM public.patients WHERE created_at::date <= p_end_date;

  -- Attendance outcomes (explicit outcomes only; Scheduled means not yet recorded).
  SELECT count(*) FILTER (WHERE attendance_flag='Attended')::int,
         count(*) FILTER (WHERE attendance_flag='No-Show')::int,
         count(*) FILTER (WHERE attendance_flag='Cancelled')::int,
         count(*) FILTER (WHERE attendance_flag='Scheduled' OR attendance_flag IS NULL)::int
  INTO v_attended, v_missed, v_cancelled, v_scheduled
  FROM public.appointments
  WHERE COALESCE(confirmed_date, requested_date) BETWEEN p_start_date AND p_end_date;
  v_att_explicit := v_attended + v_missed + v_cancelled;
  v_attendance_rate := CASE WHEN v_attended + v_missed > 0 THEN round(v_attended::numeric / (v_attended + v_missed) * 100, 2) END;
  v_missed_rate := CASE WHEN v_attended + v_missed > 0 THEN round(v_missed::numeric / (v_attended + v_missed) * 100, 2) END;
  v_cancel_rate := CASE WHEN v_att_explicit > 0 THEN round(v_cancelled::numeric / v_att_explicit * 100, 2) END;

  -- Recurring schedules and demand.
  SELECT count(*) FILTER (WHERE is_recurring)::int,
         count(*) FILTER (WHERE is_cancelled AND cancellation_reason ILIKE 'Superseded%')::int
  INTO v_recurring, v_superseded
  FROM public.appointments WHERE requested_date BETWEEN p_start_date AND p_end_date;

  SELECT count(*) FILTER (WHERE schedule_verified_at IS NOT NULL AND cardinality(recurring_days) > 0)::int,
         count(*) FILTER (WHERE schedule_verified_at IS NULL AND cardinality(recurring_days) > 0)::int
  INTO v_verified, v_unverified
  FROM public.patient_medical_profiles;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('weekday', wd, 'recurring', rc, 'one_off', oc) ORDER BY iso), '[]'::jsonb)
  INTO v_weekday
  FROM (SELECT EXTRACT(ISODOW FROM requested_date)::int AS iso, trim(to_char(requested_date,'Day')) AS wd,
               count(*) FILTER (WHERE is_recurring)::int AS rc, count(*) FILTER (WHERE NOT is_recurring)::int AS oc
        FROM public.appointments WHERE requested_date BETWEEN p_start_date AND p_end_date AND NOT is_cancelled
        GROUP BY 1,2) x;

  -- Machine utilization by time window.
  SELECT COALESCE(jsonb_agg(jsonb_build_object('window_start', ws, 'available_slots', av, 'occupied_slots', oc,
           'rate', CASE WHEN av > 0 THEN round(oc::numeric / av * 100, 2) ELSE 0 END) ORDER BY st), '[]'::jsonb)
  INTO v_windows
  FROM (SELECT ms.start_time AS st, to_char(ms.start_time,'HH12:MI AM') AS ws,
               count(*) FILTER (WHERE ms.slot_status NOT IN ('Cancelled','Maintenance'))::int AS av,
               count(*) FILTER (WHERE ms.slot_status IN ('Reserved','Booked','Completed'))::int AS oc
        FROM public.machine_slots ms JOIN public.dialysis_machines m ON m.machine_id = ms.machine_id
        WHERE ms.schedule_date BETWEEN p_start_date AND p_end_date AND m.is_active = true AND m.machine_status IN ('Available','Occupied')
        GROUP BY ms.start_time) x;

  -- Rule-based recommendations (thresholds are part of the output so they can be reviewed).
  IF v_att_explicit < 10 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','info','area','Attendance',
      'message', format('Only %s recorded attendance outcome(s) in this period. Attendance recommendations start at 10 recorded outcomes.', v_att_explicit)));
  ELSE
    IF v_missed_rate >= 15 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','warning','area','Attendance',
        'message', format('Missed rate is %s%%. Send reminders before each session and follow up with patients who missed.', v_missed_rate)));
    END IF;
    IF v_cancel_rate >= 20 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','warning','area','Cancellations',
        'message', format('Cancellation rate is %s%%. Refill cancelled slots from the pending request queue and review cancellation reasons.', v_cancel_rate)));
    END IF;
  END IF;

  FOR w IN SELECT * FROM jsonb_to_recordset(v_windows) AS x(window_start text, available_slots int, occupied_slots int, rate numeric) LOOP
    IF w.available_slots >= 10 AND w.rate >= 85 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','warning','area','Machine capacity',
        'message', format('The %s window is at %s%% utilization. Consider opening another machine for this window or moving flexible recurring schedules to a less-used window.', w.window_start, w.rate)));
    ELSIF w.available_slots >= 10 AND w.rate < 30 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','info','area','Machine capacity',
        'message', format('The %s window is only %s%% used. Offer it to patients who can take this time when setting recurring schedules.', w.window_start, w.rate)));
    END IF;
  END LOOP;

  IF v_unverified > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','warning','area','Recurring schedules',
      'message', format('%s patient(s) entered recurring days that staff have not verified. Verify with each patient before generating requests.', v_unverified)));
  END IF;
  IF v_to_confirm > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','info','area','Demographics',
      'message', format('%s municipality value(s) were matched from address text. Staff should confirm them in the patient record.', v_to_confirm)));
  END IF;
  IF v_no_muni > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity','info','area','Demographics',
      'message', format('%s patient(s) have no municipality yet and must complete it before booking.', v_no_muni)));
  END IF;

  RETURN jsonb_build_object(
    'period', jsonb_build_object('start', p_start_date, 'end', p_end_date, 'timezone', 'Asia/Manila'),
    'thresholds', jsonb_build_object('min_recorded_outcomes', 10, 'missed_rate_pct', 15, 'cancel_rate_pct', 20,
                                     'high_utilization_pct', 85, 'low_utilization_pct', 30, 'min_available_slots_per_window', 10),
    'demographics', jsonb_build_object('age_sex', v_age_sex, 'municipality', v_muni,
                                       'to_confirm', v_to_confirm, 'not_recorded', v_no_muni),
    'attendance', jsonb_build_object('attended', v_attended, 'missed', v_missed, 'cancelled', v_cancelled,
      'scheduled_not_recorded', v_scheduled, 'attendance_rate', v_attendance_rate, 'missed_rate', v_missed_rate,
      'cancellation_rate', v_cancel_rate,
      'formulas', jsonb_build_object(
        'attendance_rate', 'Attended / (Attended + Missed) x 100',
        'missed_rate', 'Missed / (Attended + Missed) x 100',
        'cancellation_rate', 'Cancelled / (Attended + Missed + Cancelled) x 100',
        'note', 'Only recorded outcomes count. Scheduled means no outcome has been recorded yet.')),
    'recurring', jsonb_build_object('recurring_requests', v_recurring, 'superseded_requests', v_superseded,
      'verified_schedules', v_verified, 'unverified_patient_entries', v_unverified, 'by_weekday', v_weekday),
    'machine_windows', v_windows,
    'recommendations', v_recs
  );
END $$;

CREATE OR REPLACE FUNCTION public.get_analytics_insights(p_start_date date, p_end_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date OR p_end_date - p_start_date > 366 THEN
    RAISE EXCEPTION 'Select a valid date range of up to 366 days.';
  END IF;
  RETURN public.analytics_insights_core(p_start_date, p_end_date);
END $$;

-- Grants: new callable functions for signed-in users and the service role only.
REVOKE EXECUTE ON FUNCTION public.analytics_insights_core(date,date) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.confirm_patient_municipality(uuid,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_machine_slot_status(uuid,text,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_analytics_insights(date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_patient_municipality(uuid,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_machine_slot_status(uuid,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_analytics_insights(date,date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.analytics_insights_core(date,date) TO service_role;

-- ---- 04f: Administrator analytics category filters ----
-- Administrator analytics category filters (Objective 4).
-- Mirrors migrations 202611180017, 018 (4.1 day/week/month mapping), 019 (Month/Year override the range),
-- and 020 (4.3 Completed = a completed dialysis session).
-- Run after 04d and 04e. Each category has its own filters; the wrappers require an active Administrator.

-- Migration 017: category-level filters for the Administrator analytics dashboard (Objective 4).
-- Each Objective 4 category has its own function and its own filters. A filter applies only to the
-- category it belongs to. get_analytics_bundle, get_analytics_insights, and the Print/CSV reports are unchanged.
-- Read-only: no tables or existing data are changed.

-- Date match helper. Month and year are optional and combine with the date range using AND.
CREATE OR REPLACE FUNCTION public.analytics_date_match(p_date date, p_from date, p_to date, p_month int, p_year int)
RETURNS boolean LANGUAGE sql IMMUTABLE
AS $$
  SELECT p_date IS NOT NULL AND CASE
    WHEN p_month IS NOT NULL OR p_year IS NOT NULL
      THEN (p_month IS NULL OR EXTRACT(MONTH FROM p_date)::int = p_month)
       AND (p_year IS NULL OR EXTRACT(YEAR FROM p_date)::int = p_year)
    ELSE p_date BETWEEN p_from AND p_to
  END;
$$;

-- Resolves the scope for one category. A blank category date range uses the measurement period.
CREATE OR REPLACE FUNCTION public.analytics_scope(p_start date, p_end date, p_filters jsonb)
RETURNS TABLE(f_from date, f_to date, f_month int, f_year int)
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  v_filters jsonb := COALESCE(p_filters, '{}'::jsonb);
  v_from date; v_to date; v_month int; v_year int;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start OR p_end - p_start > 366 THEN
    RAISE EXCEPTION 'Select a valid measurement period of up to 366 days.';
  END IF;
  v_from := COALESCE(NULLIF(v_filters->>'date_from', '')::date, p_start);
  v_to := COALESCE(NULLIF(v_filters->>'date_to', '')::date, p_end);
  v_month := NULLIF(v_filters->>'month', '')::int;
  v_year := NULLIF(v_filters->>'year', '')::int;
  -- The date range is ignored when Month or Year is set, so it is only checked when it is used.
  IF v_month IS NULL AND v_year IS NULL AND (v_to < v_from OR v_to - v_from > 366) THEN
    RAISE EXCEPTION 'The category date range must end on or after its start and cover up to 366 days.';
  END IF;
  IF v_month IS NOT NULL AND v_month NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION 'Month must be between 1 and 12.';
  END IF;
  IF v_year IS NOT NULL AND v_year NOT BETWEEN 2000 AND 2100 THEN
    RAISE EXCEPTION 'Year is not valid.';
  END IF;
  RETURN QUERY SELECT v_from, v_to, v_month, v_year;
END $$;

-- ============================================================================
-- 4.1 Monthly appointment trends and completed dialysis sessions
-- Filters: date_from, date_to, month, year.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.analytics_trends_core(p_start_date date, p_end_date date, p_granularity text, p_filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  s record; v_unit text;
  v_total int := 0; v_confirmed int := 0; v_pending int := 0; v_completed int := 0;
  v_trend jsonb; v_recs jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO s FROM public.analytics_scope(p_start_date, p_end_date, p_filters);
  v_unit := CASE lower(COALESCE(p_granularity, '')) WHEN 'weekly' THEN 'week' WHEN 'monthly' THEN 'month' ELSE 'day' END;

  SELECT count(*)::int,
         count(*) FILTER (WHERE a.appointment_status = 'Confirmed')::int,
         count(*) FILTER (WHERE a.appointment_status = 'Pending')::int
  INTO v_total, v_confirmed, v_pending
  FROM public.appointments a
  WHERE public.analytics_date_match(COALESCE(a.confirmed_date, a.requested_date), s.f_from, s.f_to, s.f_month, s.f_year);

  SELECT count(*)::int INTO v_completed
  FROM public.dialysis_sessions ds
  WHERE ds.session_status = 'Completed'
    AND public.analytics_date_match(ds.treatment_date, s.f_from, s.f_to, s.f_month, s.f_year);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('period', t.period, 'total', t.total, 'confirmed', t.confirmed, 'pending', t.pending) ORDER BY t.period), '[]'::jsonb)
  INTO v_trend
  FROM (
    SELECT to_char(date_trunc(v_unit, COALESCE(a.confirmed_date, a.requested_date)::timestamp), 'YYYY-MM-DD') AS period,
           count(*)::int AS total,
           count(*) FILTER (WHERE a.appointment_status = 'Confirmed')::int AS confirmed,
           count(*) FILTER (WHERE a.appointment_status = 'Pending')::int AS pending
    FROM public.appointments a
    WHERE public.analytics_date_match(COALESCE(a.confirmed_date, a.requested_date), s.f_from, s.f_to, s.f_month, s.f_year)
    GROUP BY 1
  ) t;

  IF v_total = 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Appointments',
      'message', 'No appointment requests match these filters.'));
  ELSIF v_total >= 10 AND round(v_pending::numeric / v_total * 100) >= 50 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Appointments',
      'message', format('Pending requests are %s%% of the appointments in this selection. Review and confirm them so the schedule stays filled.', round(v_pending::numeric / v_total * 100))));
  END IF;
  IF v_confirmed > 0 AND v_completed = 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Dialysis sessions',
      'message', format('%s confirmed appointment(s) in this selection have no completed session recorded yet. Record session outcomes after each treatment.', v_confirmed)));
  END IF;

  RETURN jsonb_build_object(
    'applied', jsonb_build_object('from', s.f_from, 'to', s.f_to, 'month', s.f_month, 'year', s.f_year),
    'kpis', jsonb_build_object('appointments_total', v_total, 'confirmed', v_confirmed, 'pending', v_pending, 'completed_sessions', v_completed),
    'trend', v_trend,
    'recommendations', v_recs
  );
END $$;

-- ============================================================================
-- 4.2 Patient demographics (snapshot of patients registered on or before the end date)
-- Filters: age_group, sex, municipality. No date filter applies here.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.analytics_demographics_core(p_end_date date, p_filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_today date := public.app_today();
  v_filters jsonb := COALESCE(p_filters, '{}'::jsonb);
  v_age text := NULLIF(v_filters->>'age_group', '');
  v_sex text := NULLIF(v_filters->>'sex', '');
  v_muni text := NULLIF(v_filters->>'municipality', '');
  v_total int := 0; v_to_confirm int := 0; v_not_recorded int := 0;
  v_age_sex jsonb; v_muni_rows jsonb; v_recs jsonb := '[]'::jsonb;
BEGIN
  IF p_end_date IS NULL THEN RAISE EXCEPTION 'Select a valid measurement period.'; END IF;

  WITH base AS (
    SELECT p.municipality, p.municipality_source,
      CASE WHEN p.date_of_birth IS NULL THEN 'Not recorded'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 60 THEN '40-59'
           ELSE '60+' END AS age_group,
      COALESCE(NULLIF(p.sex, ''), 'Not recorded') AS sex_label,
      COALESCE(p.municipality, 'Not recorded') AS muni_label
    FROM public.patients p
    WHERE p.created_at::date <= p_end_date
  ), f AS (
    SELECT * FROM base
    WHERE (v_age IS NULL OR age_group = v_age)
      AND (v_sex IS NULL OR sex_label = v_sex)
      AND (v_muni IS NULL OR muni_label = v_muni)
  )
  SELECT count(*)::int,
         count(*) FILTER (WHERE municipality_source = 'Matched from address - staff to confirm')::int,
         count(*) FILTER (WHERE municipality IS NULL)::int
  INTO v_total, v_to_confirm, v_not_recorded
  FROM f;

  WITH base AS (
    SELECT p.municipality, p.municipality_source,
      CASE WHEN p.date_of_birth IS NULL THEN 'Not recorded'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 60 THEN '40-59'
           ELSE '60+' END AS age_group,
      COALESCE(NULLIF(p.sex, ''), 'Not recorded') AS sex_label,
      COALESCE(p.municipality, 'Not recorded') AS muni_label
    FROM public.patients p
    WHERE p.created_at::date <= p_end_date
  ), f AS (
    SELECT * FROM base
    WHERE (v_age IS NULL OR age_group = v_age)
      AND (v_sex IS NULL OR sex_label = v_sex)
      AND (v_muni IS NULL OR muni_label = v_muni)
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('age_group', x.age_group, 'sex', x.sex_label, 'patients', x.n) ORDER BY x.age_group, x.sex_label), '[]'::jsonb)
  INTO v_age_sex
  FROM (SELECT age_group, sex_label, count(*)::int AS n FROM f GROUP BY 1, 2) x;

  WITH base AS (
    SELECT p.municipality, p.municipality_source,
      CASE WHEN p.date_of_birth IS NULL THEN 'Not recorded'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(v_today, p.date_of_birth)) < 60 THEN '40-59'
           ELSE '60+' END AS age_group,
      COALESCE(NULLIF(p.sex, ''), 'Not recorded') AS sex_label,
      COALESCE(p.municipality, 'Not recorded') AS muni_label
    FROM public.patients p
    WHERE p.created_at::date <= p_end_date
  ), f AS (
    SELECT * FROM base
    WHERE (v_age IS NULL OR age_group = v_age)
      AND (v_sex IS NULL OR sex_label = v_sex)
      AND (v_muni IS NULL OR muni_label = v_muni)
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('municipality', x.muni_label, 'patients', x.n, 'to_confirm', x.c) ORDER BY x.n DESC, x.muni_label), '[]'::jsonb)
  INTO v_muni_rows
  FROM (SELECT muni_label, count(*)::int AS n,
               count(*) FILTER (WHERE municipality_source = 'Matched from address - staff to confirm')::int AS c
        FROM f GROUP BY 1) x;

  IF v_total = 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Demographics',
      'message', 'No patients match these demographic filters.'));
  END IF;
  IF v_to_confirm > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Demographics',
      'message', format('%s municipality value(s) in this selection were matched from address text. Staff should confirm them in the patient record.', v_to_confirm)));
  END IF;
  IF v_not_recorded > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Demographics',
      'message', format('%s patient(s) in this selection have no municipality yet and must complete it before booking.', v_not_recorded)));
  END IF;

  RETURN jsonb_build_object(
    'applied', jsonb_build_object('as_of', p_end_date, 'age_group', v_age, 'sex', v_sex, 'municipality', v_muni),
    'total', v_total, 'to_confirm', v_to_confirm, 'not_recorded', v_not_recorded,
    'age_sex', v_age_sex, 'municipality', v_muni_rows,
    'recommendations', v_recs
  );
END $$;

-- ============================================================================
-- 4.3 Patient attendance, cancellations, and missed appointments
-- Filters: date_from, date_to, month, year, status (Completed = Attended, Missed = No-Show, Cancelled).
-- Rates always use every recorded outcome in the date scope. The status filter narrows the counts shown.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.analytics_attendance_core(p_start_date date, p_end_date date, p_filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  s record;
  v_status text := NULLIF(COALESCE(p_filters, '{}'::jsonb)->>'status', '');
  v_att int := 0; v_miss int := 0; v_canc int := 0; v_sched int := 0; v_flag_no_session int := 0;
  v_explicit int := 0; v_matching int := 0;
  v_att_rate numeric; v_miss_rate numeric; v_canc_rate numeric;
  v_donut jsonb; v_recs jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO s FROM public.analytics_scope(p_start_date, p_end_date, p_filters);
  IF v_status IS NOT NULL AND v_status NOT IN ('Completed', 'Cancelled', 'Missed') THEN
    RAISE EXCEPTION 'Status must be Completed, Cancelled, or Missed.';
  END IF;

  -- done = a dialysis session with status Completed exists for the appointment (EXISTS, so no duplicates).
  SELECT count(*) FILTER (WHERE x.done)::int,
         count(*) FILTER (WHERE NOT x.done AND x.flag = 'No-Show')::int,
         count(*) FILTER (WHERE NOT x.done AND x.flag = 'Cancelled')::int,
         count(*) FILTER (WHERE NOT x.done AND (x.flag = 'Scheduled' OR x.flag IS NULL))::int,
         count(*) FILTER (WHERE NOT x.done AND x.flag = 'Attended')::int
  INTO v_att, v_miss, v_canc, v_sched, v_flag_no_session
  FROM (
    SELECT a.attendance_flag AS flag,
           EXISTS (SELECT 1 FROM public.dialysis_sessions ds
                   WHERE ds.appointment_id = a.appointment_id AND ds.session_status = 'Completed') AS done
    FROM public.appointments a
    WHERE public.analytics_date_match(COALESCE(a.confirmed_date, a.requested_date), s.f_from, s.f_to, s.f_month, s.f_year)
  ) x;

  v_explicit := v_att + v_miss + v_canc;
  v_att_rate := CASE WHEN v_att + v_miss > 0 THEN round(v_att::numeric / (v_att + v_miss) * 100, 2) END;
  v_miss_rate := CASE WHEN v_att + v_miss > 0 THEN round(v_miss::numeric / (v_att + v_miss) * 100, 2) END;
  v_canc_rate := CASE WHEN v_explicit > 0 THEN round(v_canc::numeric / v_explicit * 100, 2) END;
  v_matching := CASE v_status
    WHEN 'Completed' THEN v_att WHEN 'Missed' THEN v_miss WHEN 'Cancelled' THEN v_canc
    ELSE v_explicit + v_sched END;

  SELECT COALESCE(jsonb_object_agg(y.appointment_status, y.n), '{}'::jsonb) INTO v_donut
  FROM (
    SELECT x.appointment_status, count(*)::int AS n
    FROM (
      SELECT a.appointment_status, a.attendance_flag AS flag,
             EXISTS (SELECT 1 FROM public.dialysis_sessions ds
                     WHERE ds.appointment_id = a.appointment_id AND ds.session_status = 'Completed') AS done
      FROM public.appointments a
      WHERE public.analytics_date_match(COALESCE(a.confirmed_date, a.requested_date), s.f_from, s.f_to, s.f_month, s.f_year)
    ) x
    WHERE v_status IS NULL
       OR (v_status = 'Completed' AND x.done)
       OR (v_status = 'Missed' AND NOT x.done AND x.flag = 'No-Show')
       OR (v_status = 'Cancelled' AND NOT x.done AND x.flag = 'Cancelled')
    GROUP BY 1
  ) y;

  IF v_explicit < 10 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Attendance',
      'message', format('Only %s recorded attendance outcome(s) in this selection. Attendance recommendations start at 10 recorded outcomes.', v_explicit)));
  ELSE
    IF v_miss_rate >= 15 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Attendance',
        'message', format('Missed rate is %s%%. Send reminders before each session and follow up with patients who missed.', v_miss_rate)));
    END IF;
    IF v_canc_rate >= 20 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Cancellations',
        'message', format('Cancellation rate is %s%%. Refill cancelled slots from the pending request queue and review cancellation reasons.', v_canc_rate)));
    END IF;
  END IF;
  IF v_status IS NOT NULL AND v_matching = 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Attendance',
      'message', format('No %s outcomes are recorded in this selection.', lower(v_status))));
  END IF;
  IF v_flag_no_session > 0 AND v_status IS NULL THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Attendance',
      'message', format('%s appointment(s) are marked Attended but have no completed dialysis session, so they are not counted as Completed. Check the session record.', v_flag_no_session)));
  END IF;

  RETURN jsonb_build_object(
    'applied', jsonb_build_object('from', s.f_from, 'to', s.f_to, 'month', s.f_month, 'year', s.f_year, 'status', v_status),
    'counts', jsonb_build_object(
      'attended', CASE WHEN v_status IS NULL OR v_status = 'Completed' THEN v_att ELSE 0 END,
      'missed', CASE WHEN v_status IS NULL OR v_status = 'Missed' THEN v_miss ELSE 0 END,
      'cancelled', CASE WHEN v_status IS NULL OR v_status = 'Cancelled' THEN v_canc ELSE 0 END,
      'scheduled_not_recorded', CASE WHEN v_status IS NULL THEN v_sched ELSE 0 END,
      'attended_without_session', CASE WHEN v_status IS NULL THEN v_flag_no_session ELSE 0 END),
    'rates', jsonb_build_object('attendance_rate', v_att_rate, 'missed_rate', v_miss_rate, 'cancellation_rate', v_canc_rate),
    'no_show', jsonb_build_object('no_show_recorded', v_miss, 'rate', COALESCE(v_miss_rate, 0), 'explicit_outcomes', v_explicit),
    'matching_records', v_matching,
    'status_counts', v_donut,
    'thresholds', jsonb_build_object('min_recorded_outcomes', 10, 'missed_rate_pct', 15, 'cancel_rate_pct', 20),
    'recommendations', v_recs
  );
END $$;

-- ============================================================================
-- 4.4 Dialysis machine utilization and availability
-- Filters: machine_id, machine_status (blank = operating machines, Available, Occupied, Unavailable),
-- date_from, date_to, month, year. Slot rules match get_analytics_bundle: available slots exclude
-- Cancelled and Maintenance; occupied slots are Reserved, Booked, or Completed.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.analytics_machines_core(p_start_date date, p_end_date date, p_filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  s record;
  v_filters jsonb := COALESCE(p_filters, '{}'::jsonb);
  v_machine uuid := NULLIF(v_filters->>'machine_id', '')::uuid;
  v_mstatus text := NULLIF(v_filters->>'machine_status', '');
  v_result jsonb; v_windows jsonb; v_avail int := 0; v_occ int := 0; v_booked int := 0; v_matched int := 0;
  w record; v_recs jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO s FROM public.analytics_scope(p_start_date, p_end_date, v_filters);
  IF v_mstatus IS NOT NULL AND v_mstatus NOT IN ('Available', 'Occupied', 'Unavailable') THEN
    RAISE EXCEPTION 'Machine status must be Available, Occupied, or Unavailable.';
  END IF;

  WITH mach AS (
    SELECT m.* FROM public.dialysis_machines m
    WHERE m.is_active = true
      AND (v_machine IS NULL OR m.machine_id = v_machine)
      AND (
        (v_mstatus IS NULL AND m.machine_status IN ('Available', 'Occupied'))
        OR (v_mstatus = 'Available' AND m.machine_status = 'Available')
        OR (v_mstatus = 'Occupied' AND m.machine_status = 'Occupied')
        OR (v_mstatus = 'Unavailable' AND m.machine_status IN ('Maintenance', 'Offline', 'Unavailable'))
      )
  ), slots AS (
    SELECT ms.machine_id, ms.start_time, ms.slot_status
    FROM public.machine_slots ms JOIN mach m ON m.machine_id = ms.machine_id
    WHERE public.analytics_date_match(ms.schedule_date, s.f_from, s.f_to, s.f_month, s.f_year)
  ), totals AS (
    SELECT count(*) FILTER (WHERE sl.slot_status NOT IN ('Cancelled', 'Maintenance'))::int AS av,
           count(*) FILTER (WHERE sl.slot_status IN ('Reserved', 'Booked', 'Completed'))::int AS oc,
           count(*) FILTER (WHERE sl.slot_status IN ('Reserved', 'Booked'))::int AS bk
    FROM slots sl
  ), windows AS (
    SELECT sl.start_time AS st, to_char(sl.start_time, 'HH12:MI AM') AS ws,
           count(*) FILTER (WHERE sl.slot_status NOT IN ('Cancelled', 'Maintenance'))::int AS av,
           count(*) FILTER (WHERE sl.slot_status IN ('Reserved', 'Booked', 'Completed'))::int AS oc
    FROM slots sl GROUP BY sl.start_time
  )
  SELECT jsonb_build_object(
    'applied', jsonb_build_object('from', s.f_from, 'to', s.f_to, 'month', s.f_month, 'year', s.f_year,
                                  'machine_id', v_machine, 'machine_status', v_mstatus),
    'kpis', jsonb_build_object(
      'total_available_slots', (SELECT av FROM totals),
      'occupied_slots', (SELECT oc FROM totals),
      'booked_slots', (SELECT bk FROM totals),
      'rate', (SELECT CASE WHEN av > 0 THEN round(oc::numeric / av * 100, 2) ELSE 0 END FROM totals),
      'machines_in_scope', (SELECT count(*)::int FROM mach)),
    'by_machine', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('machine_id', x.machine_id, 'machine_code', x.machine_code, 'machine_name', x.machine_name,
                                          'machine_status', x.machine_status, 'available_slots', x.av, 'occupied_slots', x.oc) ORDER BY x.machine_code)
      FROM (SELECT m.machine_id, m.machine_code, m.machine_name, m.machine_status,
                   count(sl.machine_id) FILTER (WHERE sl.slot_status NOT IN ('Cancelled', 'Maintenance'))::int AS av,
                   count(sl.machine_id) FILTER (WHERE sl.slot_status IN ('Reserved', 'Booked', 'Completed'))::int AS oc
            FROM mach m LEFT JOIN slots sl ON sl.machine_id = m.machine_id
            GROUP BY m.machine_id, m.machine_code, m.machine_name, m.machine_status) x
    ), '[]'::jsonb),
    'windows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('window_start', w2.ws, 'available_slots', w2.av, 'occupied_slots', w2.oc,
                                          'rate', CASE WHEN w2.av > 0 THEN round(w2.oc::numeric / w2.av * 100, 2) ELSE 0 END) ORDER BY w2.st)
      FROM windows w2
    ), '[]'::jsonb),
    'machines', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('machine_id', dm.machine_id, 'machine_code', dm.machine_code,
                                          'machine_name', dm.machine_name, 'machine_status', dm.machine_status) ORDER BY dm.machine_code)
      FROM public.dialysis_machines dm WHERE dm.is_active = true
    ), '[]'::jsonb)
  ) INTO v_result;

  SELECT COALESCE((v_result->'kpis'->>'total_available_slots')::int, 0),
         COALESCE((v_result->'kpis'->>'occupied_slots')::int, 0),
         COALESCE((v_result->'kpis'->>'booked_slots')::int, 0),
         COALESCE((v_result->'kpis'->>'machines_in_scope')::int, 0)
  INTO v_avail, v_occ, v_booked, v_matched;

  FOR w IN SELECT * FROM jsonb_to_recordset(v_result->'windows') AS x(window_start text, available_slots int, occupied_slots int, rate numeric) LOOP
    IF w.available_slots >= 10 AND w.rate >= 85 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Machine capacity',
        'message', format('The %s window is at %s%% utilization in this selection. Consider opening another machine for this window or moving flexible recurring schedules to a less-used window.', w.window_start, w.rate)));
    ELSIF w.available_slots >= 10 AND w.rate < 30 THEN
      v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Machine capacity',
        'message', format('The %s window is only %s%% used in this selection. Offer it to patients who can take this time when setting recurring schedules.', w.window_start, w.rate)));
    END IF;
  END LOOP;

  IF v_mstatus = 'Unavailable' AND v_matched = 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Machine status',
      'message', 'No unavailable machines match this filter.'));
  ELSIF v_mstatus = 'Unavailable' AND v_booked > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Machine status',
      'message', format('%s reserved or booked slot(s) fall on unavailable machines in this selection. Reassign those patients to operating machines.', v_booked)));
  END IF;
  IF v_matched = 0 AND v_mstatus IS NULL AND v_machine IS NULL THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Machine capacity',
      'message', 'No operating machines are registered yet.'));
  END IF;

  RETURN v_result || jsonb_build_object('recommendations', v_recs);
END $$;

-- ============================================================================
-- 4.5 Recurring treatment schedules and appointment demand
-- Filters: weekday, time_slot (configured slot id), date_from, date_to, month, year.
-- Requests use requested_date. Profile-level recurring schedules have no date, so only the weekday
-- and time-slot filters apply to them.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.analytics_demand_core(p_start_date date, p_end_date date, p_filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  s record;
  v_filters jsonb := COALESCE(p_filters, '{}'::jsonb);
  v_weekday text := NULLIF(v_filters->>'weekday', '');
  v_slot text := NULLIF(v_filters->>'time_slot', '');
  v_cfg jsonb; v_slots jsonb; v_by_slot jsonb; v_by_day jsonb; v_by_weekday jsonb;
  v_total int := 0; v_recurring int := 0; v_superseded int := 0; v_verified int := 0; v_unverified int := 0;
  v_top_slot text; v_top_n int; v_recs jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO s FROM public.analytics_scope(p_start_date, p_end_date, v_filters);
  IF v_weekday IS NOT NULL AND v_weekday NOT IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday') THEN
    RAISE EXCEPTION 'Weekday must be a day name such as Monday.';
  END IF;

  v_cfg := public.get_clinic_schedule_config();
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t->>'id', 'label', COALESCE(t->>'label', t->>'id'),
                                               'display', COALESCE(t->>'display', t->>'label', t->>'id')) ORDER BY ord), '[]'::jsonb)
  INTO v_slots
  FROM jsonb_array_elements(COALESCE(v_cfg->'time_slots', '[]'::jsonb)) WITH ORDINALITY AS e(t, ord);

  WITH appts AS (
    SELECT a.* FROM public.appointments a
    WHERE public.analytics_date_match(a.requested_date, s.f_from, s.f_to, s.f_month, s.f_year)
      AND (v_weekday IS NULL OR trim(to_char(a.requested_date, 'Day')) = v_weekday)
      AND (v_slot IS NULL OR a.requested_time = v_slot)
  )
  SELECT count(*)::int,
         count(*) FILTER (WHERE is_recurring)::int,
         count(*) FILTER (WHERE is_cancelled AND cancellation_reason ILIKE 'Superseded%')::int
  INTO v_total, v_recurring, v_superseded
  FROM appts;

  WITH appts AS (
    SELECT a.* FROM public.appointments a
    WHERE public.analytics_date_match(a.requested_date, s.f_from, s.f_to, s.f_month, s.f_year)
      AND (v_weekday IS NULL OR trim(to_char(a.requested_date, 'Day')) = v_weekday)
      AND (v_slot IS NULL OR a.requested_time = v_slot)
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', x.label, 'requests', x.requests) ORDER BY x.requests DESC, x.label), '[]'::jsonb)
  INTO v_by_slot
  FROM (SELECT requested_time AS label, count(*)::int AS requests FROM appts GROUP BY 1) x;

  WITH appts AS (
    SELECT a.* FROM public.appointments a
    WHERE public.analytics_date_match(a.requested_date, s.f_from, s.f_to, s.f_month, s.f_year)
      AND (v_weekday IS NULL OR trim(to_char(a.requested_date, 'Day')) = v_weekday)
      AND (v_slot IS NULL OR a.requested_time = v_slot)
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('label', x.label, 'requests', x.requests) ORDER BY x.requests DESC, x.label), '[]'::jsonb)
  INTO v_by_day
  FROM (SELECT trim(to_char(requested_date, 'Day')) AS label, count(*)::int AS requests FROM appts GROUP BY 1) x;

  WITH appts AS (
    SELECT a.* FROM public.appointments a
    WHERE public.analytics_date_match(a.requested_date, s.f_from, s.f_to, s.f_month, s.f_year)
      AND (v_weekday IS NULL OR trim(to_char(a.requested_date, 'Day')) = v_weekday)
      AND (v_slot IS NULL OR a.requested_time = v_slot)
      AND NOT a.is_cancelled
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('weekday', x.wd, 'recurring', x.rc, 'one_off', x.oc) ORDER BY x.iso), '[]'::jsonb)
  INTO v_by_weekday
  FROM (SELECT EXTRACT(ISODOW FROM requested_date)::int AS iso, trim(to_char(requested_date, 'Day')) AS wd,
               count(*) FILTER (WHERE is_recurring)::int AS rc, count(*) FILTER (WHERE NOT is_recurring)::int AS oc
        FROM appts GROUP BY 1, 2) x;

  SELECT count(*) FILTER (WHERE pmp.schedule_verified_at IS NOT NULL)::int,
         count(*) FILTER (WHERE pmp.schedule_verified_at IS NULL)::int
  INTO v_verified, v_unverified
  FROM public.patient_medical_profiles pmp
  WHERE cardinality(pmp.recurring_days) > 0
    AND (v_weekday IS NULL OR v_weekday = ANY (pmp.recurring_days))
    AND (v_slot IS NULL OR pmp.preferred_time = v_slot);

  v_top_slot := v_by_slot->0->>'label';
  v_top_n := COALESCE((v_by_slot->0->>'requests')::int, 0);

  IF v_total = 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Demand',
      'message', 'No requests match these filters.'));
  ELSIF v_total >= 10 AND round(v_top_n::numeric / v_total * 100) >= 60 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Demand',
      'message', format('%s of requests in this selection ask for the %s shift. Offer other shifts to patients who can attend, to spread demand.', round(v_top_n::numeric / v_total * 100) || '%', v_top_slot)));
  END IF;
  IF v_unverified > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'warning', 'area', 'Recurring schedules',
      'message', format('%s recurring schedule(s) in this selection await staff verification. Verify with each patient before generating requests.', v_unverified)));
  END IF;
  IF v_superseded > 0 THEN
    v_recs := v_recs || jsonb_build_array(jsonb_build_object('severity', 'info', 'area', 'Recurring schedules',
      'message', format('%s recurring request(s) in this selection were withdrawn after a schedule change. Confirm the patient''s current schedule.', v_superseded)));
  END IF;

  RETURN jsonb_build_object(
    'applied', jsonb_build_object('from', s.f_from, 'to', s.f_to, 'month', s.f_month, 'year', s.f_year,
                                  'weekday', v_weekday, 'time_slot', v_slot),
    'total_requests', v_total,
    'by_slot', v_by_slot,
    'by_day', v_by_day,
    'by_weekday', v_by_weekday,
    'recurring', jsonb_build_object('recurring_requests', v_recurring, 'superseded_requests', v_superseded,
                                    'verified_schedules', v_verified, 'unverified_patient_entries', v_unverified),
    'time_slots', v_slots,
    'recommendations', v_recs
  );
END $$;

-- ============================================================================
-- Public entry points. Each checks the active Administrator role before reading data.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_analytics_trends(p_start_date date, p_end_date date, p_granularity text DEFAULT 'daily', p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  RETURN public.analytics_trends_core(p_start_date, p_end_date, p_granularity, p_filters);
END $$;

CREATE OR REPLACE FUNCTION public.get_analytics_demographics(p_end_date date, p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  RETURN public.analytics_demographics_core(p_end_date, p_filters);
END $$;

CREATE OR REPLACE FUNCTION public.get_analytics_attendance(p_start_date date, p_end_date date, p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  RETURN public.analytics_attendance_core(p_start_date, p_end_date, p_filters);
END $$;

CREATE OR REPLACE FUNCTION public.get_analytics_machines(p_start_date date, p_end_date date, p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  RETURN public.analytics_machines_core(p_start_date, p_end_date, p_filters);
END $$;

CREATE OR REPLACE FUNCTION public.get_analytics_demand(p_start_date date, p_end_date date, p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Unauthorized: active Administrator required.'; END IF;
  RETURN public.analytics_demand_core(p_start_date, p_end_date, p_filters);
END $$;

-- Grants: the core and helper functions are internal. Only signed-in users reach the public entry points.
REVOKE EXECUTE ON FUNCTION public.analytics_date_match(date, date, date, int, int) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.analytics_scope(date, date, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.analytics_trends_core(date, date, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.analytics_demographics_core(date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.analytics_attendance_core(date, date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.analytics_machines_core(date, date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.analytics_demand_core(date, date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_analytics_trends(date, date, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_analytics_demographics(date, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_analytics_attendance(date, date, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_analytics_machines(date, date, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_analytics_demand(date, date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_trends(date, date, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_analytics_demographics(date, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_analytics_attendance(date, date, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_analytics_machines(date, date, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_analytics_demand(date, date, jsonb) TO authenticated, service_role;

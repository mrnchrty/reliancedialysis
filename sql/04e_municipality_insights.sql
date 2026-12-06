-- Municipality, staff machine-slot availability, and super-admin analytics insights.
-- Same content as migrations/202611180015_municipality_slots_insights.sql. Run after 04b.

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

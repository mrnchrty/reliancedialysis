-- Patient cancellations take effect immediately, remain in records and analytics,
-- and do not create staff notifications. Apply and test on an isolated database first.
CREATE OR REPLACE FUNCTION public.request_cancellation(p_appointment_id uuid, p_reason text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_appt public.appointments%ROWTYPE;
  v_actor jsonb := public.current_actor();
  v_snapshot jsonb;
  v_reason text := NULLIF(trim(COALESCE(p_reason, '')), '');
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Use the staff cancellation workflow for operational changes.'; END IF;
  SELECT * INTO v_appt FROM public.appointments
  WHERE appointment_id = p_appointment_id AND patient_id = public.current_patient_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found.'; END IF;
  IF v_appt.is_cancelled THEN RAISE EXCEPTION 'This appointment is already cancelled.'; END IF;
  IF v_appt.appointment_status NOT IN ('Pending', 'Under Review', 'Confirmed')
     OR COALESCE(v_appt.confirmed_date, v_appt.requested_date) < public.app_today()
     OR COALESCE(v_appt.attendance_flag, 'Scheduled') <> 'Scheduled'
     OR EXISTS (SELECT 1 FROM public.dialysis_sessions WHERE appointment_id = p_appointment_id) THEN
    RAISE EXCEPTION 'This appointment cannot be cancelled online. Please contact the clinic.';
  END IF;

  v_snapshot := public.appointment_snapshot(p_appointment_id);
  PERFORM public.release_machine_slot(p_appointment_id);
  UPDATE public.appointments SET
    original_details = CASE WHEN original_details = '{}'::jsonb THEN v_snapshot ELSE original_details END,
    is_cancelled = true, cancelled_at = now(), cancellation_reason = v_reason,
    cancelled_by_role = 'patient', attendance_flag = 'Cancelled', reschedule_requested = false,
    cancellation_request = jsonb_build_object('status','Approved','reason',v_reason,'requested_at',now(),
      'requested_by',auth.uid(),'processed_at',now(),'original_status',v_appt.appointment_status,
      'original_snapshot',v_snapshot,'automatic',true),
    status_history = public.append_status_history(status_history, v_appt.appointment_status, 'Cancelled by Patient',
      COALESCE(v_reason, 'Patient cancelled the appointment.'), '{}'::jsonb)
  WHERE appointment_id = p_appointment_id;

  PERFORM public.notify_patient(v_appt.patient_id, 'Appointment Cancelled',
    format('Your appointment %s was cancelled.', left(p_appointment_id::text, 8)),
    'Cancellation Update', p_appointment_id, NULL, NULL,
    jsonb_build_object('panel','patient','section','book-appointment','appointment_id',p_appointment_id), 'Open appointment');
  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (auth.uid(), v_actor ->> 'email', v_actor ->> 'name', v_actor ->> 'role',
    'Appointment Cancelled by Patient', 'Appointments', p_appointment_id::text,
    jsonb_build_object('reason', v_reason, 'released_capacity', v_appt.machine_slot_id IS NOT NULL));
  RETURN jsonb_build_object('success', true, 'status', 'Cancelled', 'is_cancelled', true);
END $$;

-- Include previously cancelled appointments even if older cancellation code did
-- not update attendance_flag; completed sessions retain precedence.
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
    SELECT CASE WHEN a.is_cancelled THEN 'Cancelled' ELSE a.attendance_flag END AS flag,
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
      SELECT CASE WHEN a.is_cancelled THEN 'Cancelled' ELSE a.appointment_status END AS appointment_status,
             CASE WHEN a.is_cancelled THEN 'Cancelled' ELSE a.attendance_flag END AS flag,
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

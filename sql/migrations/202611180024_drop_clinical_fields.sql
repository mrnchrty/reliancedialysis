-- Remove the clinical fields Allergies through Previous dialysis center from patient_medical_profiles.
-- Permanent: the values are deleted. The recurring-schedule generator no longer reads the prescribed
-- frequency (it only fed an audit note), so the function is replaced first.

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
        format('Staff-verified recurring suggestion. Days: %s.', array_to_string(p_recurring_days,', ')),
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

ALTER TABLE public.patient_medical_profiles
  DROP COLUMN IF EXISTS allergies,
  DROP COLUMN IF EXISTS existing_medical_conditions,
  DROP COLUMN IF EXISTS previous_surgeries,
  DROP COLUMN IF EXISTS current_medications,
  DROP COLUMN IF EXISTS attending_nephrologist,
  DROP COLUMN IF EXISTS prescribed_dialysis_frequency,
  DROP COLUMN IF EXISTS dialysis_start_date,
  DROP COLUMN IF EXISTS previous_dialysis_center;

-- Migration 025: patients change the date of an unconfirmed request directly; confirmed appointments still use request_reschedule.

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

REVOKE EXECUTE ON FUNCTION public.change_request_date(uuid,date,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_request_date(uuid,date,text) TO authenticated, service_role;

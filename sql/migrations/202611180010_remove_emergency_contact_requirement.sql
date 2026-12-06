-- Reliance Dialysis Center Inc.: emergency contact is no longer required for booking or portal access.
-- Stored emergency contact columns are kept (no data is deleted).
-- Applied to MINI CAPSTONE as remove_emergency_contact_requirement.

CREATE OR REPLACE FUNCTION public.get_patient_portal_access()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
declare
  v_patient public.patients;
  v_med public.patient_medical_profiles;
  v_has_med boolean;
  v_docs text[];
  v_uploaded text[];
  v_missing text[] := '{}';
  v_docs_missing text[] := '{}';
  v_med_complete boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_patient from public.patients where user_id = auth.uid();
  if not found then
    return jsonb_build_object('is_patient', false);
  end if;

  select * into v_med from public.patient_medical_profiles where patient_id = v_patient.patient_id;
  v_has_med := found;

  if coalesce(trim(v_patient.full_name), '') = '' then v_missing := array_append(v_missing, 'Full name'); end if;
  if v_patient.date_of_birth is null then v_missing := array_append(v_missing, 'Date of birth'); end if;
  if coalesce(trim(v_patient.sex), '') = '' then v_missing := array_append(v_missing, 'Sex'); end if;
  if coalesce(trim(v_patient.address), '') = '' then v_missing := array_append(v_missing, 'Complete address'); end if;
  if coalesce(trim(v_patient.contact_number), '') = '' then v_missing := array_append(v_missing, 'Contact number'); end if;

  if not v_has_med then
    v_missing := v_missing || array['Height','Weight','Blood type','Known allergies','Kidney condition',
      'Existing medical conditions','Current medications','Previous surgeries',
      'Attending nephrologist','Prescribed frequency'];
  else
    if v_med.height is null then v_missing := array_append(v_missing, 'Height'); end if;
    if v_med.weight is null then v_missing := array_append(v_missing, 'Weight'); end if;
    if coalesce(trim(v_med.blood_type), '') = '' then v_missing := array_append(v_missing, 'Blood type'); end if;
    if coalesce(trim(v_med.allergies), '') = '' then v_missing := array_append(v_missing, 'Known allergies'); end if;
    if coalesce(trim(v_med.diagnosis), '') = '' then v_missing := array_append(v_missing, 'Kidney condition'); end if;
    if coalesce(trim(v_med.existing_medical_conditions), '') = '' then v_missing := array_append(v_missing, 'Existing medical conditions'); end if;
    if coalesce(trim(v_med.current_medications), '') = '' then v_missing := array_append(v_missing, 'Current medications'); end if;
    if coalesce(trim(v_med.previous_surgeries), '') = '' then v_missing := array_append(v_missing, 'Previous surgeries'); end if;
    if coalesce(trim(v_med.attending_nephrologist), '') = '' then v_missing := array_append(v_missing, 'Attending nephrologist'); end if;
    if coalesce(trim(v_med.prescribed_dialysis_frequency), '') = '' then v_missing := array_append(v_missing, 'Prescribed frequency'); end if;
  end if;

  v_med_complete := array_length(v_missing, 1) is null;

  if jsonb_typeof(public.get_system_config() -> 'required_document_types') = 'array' then
    select array_agg(value) into v_docs
      from jsonb_array_elements_text(public.get_system_config() -> 'required_document_types') as value;
  else
    v_docs := array['Nephrologist''s Endorsement','Medical Abstract','Latest Laboratory Results','Valid Identification'];
  end if;

  select array_agg(distinct d.document_type)
    into v_uploaded
    from public.patient_documents d
   where d.patient_id = v_patient.patient_id
     and d.is_current
     and coalesce(d.is_outdated, false) = false
     and d.verification_status in ('Pending', 'Verified', 'Needs Correction');

  select coalesce(array_agg(t), '{}')
    into v_docs_missing
    from unnest(v_docs) as t
   where not (t = any (coalesce(v_uploaded, '{}')));

  return jsonb_build_object(
    'is_patient', true,
    'patient_id', v_patient.patient_id,
    'medical_complete', v_med_complete,
    'documents_complete', array_length(v_docs_missing, 1) is null,
    'missing_fields', to_jsonb(v_missing),
    'missing_documents', to_jsonb(v_docs_missing),
    'required_documents', to_jsonb(v_docs),
    'has_medical_record', v_has_med,
    'profile_completed_at', v_patient.profile_completed_at,
    'can_access_portal', v_med_complete and array_length(v_docs_missing, 1) is null
  );
end;
$fn$;

CREATE OR REPLACE FUNCTION public.create_appointment_request(p_requested_date date, p_requested_time text, p_notes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_patient public.patients%ROWTYPE; v_medical public.patient_medical_profiles%ROWTYPE;
  v_cfg jsonb := public.get_system_config(); v_slot jsonb; v_missing_docs text[];
  v_open int; v_capacity int; v_id uuid; v_destination jsonb; v_actor jsonb := public.current_actor();
BEGIN
  IF public.is_active_staff() THEN RAISE EXCEPTION 'Staff accounts cannot submit patient appointment requests.'; END IF;
  SELECT * INTO v_patient FROM public.patients WHERE patient_id = public.current_patient_id();
  IF v_patient.patient_id IS NULL THEN RAISE EXCEPTION 'Active patient account required.'; END IF;

  IF v_patient.full_name IS NULL OR v_patient.date_of_birth IS NULL OR v_patient.sex IS NULL
     OR v_patient.address IS NULL OR v_patient.contact_number IS NULL THEN
    RAISE EXCEPTION 'Complete your personal profile before booking.';
  END IF;
  SELECT * INTO v_medical FROM public.patient_medical_profiles WHERE patient_id = v_patient.patient_id;
  IF v_medical.medical_profile_id IS NULL OR v_medical.height IS NULL OR v_medical.weight IS NULL
     OR v_medical.blood_type IS NULL OR v_medical.diagnosis IS NULL
     OR v_medical.allergies IS NULL OR v_medical.existing_medical_conditions IS NULL
     OR v_medical.previous_surgeries IS NULL OR v_medical.current_medications IS NULL
     OR v_medical.attending_nephrologist IS NULL OR v_medical.prescribed_dialysis_frequency IS NULL THEN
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
END
$fn$;

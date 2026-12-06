-- Confirmation requires current submitted documents, not a separate verification action.
-- Existing correction requests, rejected/outdated records and audit history are retained.
CREATE OR REPLACE FUNCTION public.missing_verified_documents(p_patient_id uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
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
      AND d.verification_status IN ('Pending','Verified') AND d.correction_requested = false AND d.is_outdated = false
  );
  RETURN v_missing;
END $$;

-- Preserve the installed confirmation function and all its checks, changing only its error wording.
DO $$
DECLARE def text; revised text;
BEGIN
  SELECT pg_get_functiondef('public.assign_machine_and_confirm_appointment(uuid,uuid,date,time without time zone,time without time zone,text,text)'::regprocedure) INTO def;
  revised := replace(def, 'All current required documents must be verified before confirmation. Missing:', 'Current required documents must be submitted before confirmation. Missing:');
  IF revised = def THEN RAISE EXCEPTION 'Unexpected confirmation function; migration not applied'; END IF;
  EXECUTE revised;
END $$;

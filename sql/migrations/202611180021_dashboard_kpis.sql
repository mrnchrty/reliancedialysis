-- Migration 021: dashboard KPIs. Adds registered_accounts, completed_appointments, and
-- missed_appointments to get_admin_dashboard_stats. Other keys are unchanged.
-- Missed = attendance_flag 'No-Show'. Completed = appointment with a Completed dialysis session.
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

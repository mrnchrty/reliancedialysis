-- Migration 018: fixes the 4.1 trend function from migration 017.
-- date_trunc does not accept 'daily'. Granularity is now mapped to a valid unit (day, week, month),
-- the same mapping that get_analytics_bundle uses in the live database.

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

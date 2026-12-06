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

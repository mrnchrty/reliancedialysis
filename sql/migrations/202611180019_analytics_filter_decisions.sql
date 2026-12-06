-- Migration 019: Administrator decisions for the analytics category filters.
-- 1. Month or Year overrides the date range. When either is set, only the month/year is matched.
-- Replaces: analytics_date_match, analytics_scope. The 4.3 change is in migration 202611180020.
-- The category wrappers and the other cores pick up the new date rule automatically.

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

-- Count processed cancellations even when the legacy attendance flag is stale.
-- Retain the existing rule that a completed dialysis session takes precedence.
-- Update both the aggregate and status-filter subqueries in the deployed core.
DO $migration$
DECLARE
  target regprocedure := to_regprocedure('public.analytics_attendance_core(date,date,jsonb)');
  source text;
  old_fragment text := 'a.attendance_flag AS flag,';
  new_fragment text := 'CASE WHEN a.is_cancelled THEN ''Cancelled'' ELSE a.attendance_flag END AS flag,';
  matches integer;
BEGIN
  IF target IS NULL THEN RAISE EXCEPTION 'Attendance analytics function is missing'; END IF;
  source := pg_get_functiondef(target);
  IF position(new_fragment IN source) > 0 AND position(old_fragment IN source) = 0 THEN RETURN; END IF;
  matches := (length(source) - length(replace(source, old_fragment, ''))) / length(old_fragment);
  IF matches <> 2 THEN RAISE EXCEPTION 'Unexpected attendance analytics definition; expected two flag expressions, found %', matches; END IF;
  EXECUTE replace(source, old_fragment, new_fragment);
END
$migration$;

-- Integration regression test: run ONLY on a disposable Supabase database
-- after applying all migrations. The transaction rolls back its test users.
BEGIN;
DO $$
DECLARE
  candidate uuid;
  claimed_role text;
BEGIN
  FOREACH claimed_role IN ARRAY ARRAY['patient', 'staff', 'super_admin', 'unexpected'] LOOP
    candidate := gen_random_uuid();
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (candidate, candidate::text || '@signup-test.invalid',
            jsonb_build_object('full_name', 'Signup Test', 'intended_role', claimed_role,
                               'permissions', jsonb_build_object('manage_appointments', true)));
    IF NOT EXISTS (SELECT 1 FROM public.patients WHERE user_id = candidate AND account_status = 'Active') THEN
      RAISE EXCEPTION 'No active patient created for claimed role %', claimed_role;
    END IF;
    IF EXISTS (SELECT 1 FROM public.staff WHERE user_id = candidate) THEN
      RAISE EXCEPTION 'Signup created privileged staff for claimed role %', claimed_role;
    END IF;
  END LOOP;
END $$;
ROLLBACK;

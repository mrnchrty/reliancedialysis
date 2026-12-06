-- Display wording only: "Super Administrator" becomes "Administrator" in user-visible
-- error messages. Role value 'super_admin', function names and routes are unchanged.
DO $$
DECLARE r record; d text;
BEGIN
  FOR r IN
    SELECT p.oid, pg_get_functiondef(p.oid) AS def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f' AND position('Super Administrator' in pg_get_functiondef(p.oid)) > 0
  LOOP
    d := replace(r.def, 'a Super Administrator', 'an Administrator');
    d := replace(d, 'Super Administrator', 'Administrator');
    EXECUTE d;
  END LOOP;
END $$;

-- Public signup metadata cannot grant staff or administrator access.
-- Apply after 202611180025; existing privileged accounts are not changed.

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $$
DECLARE v_name text;
BEGIN
  -- raw_user_meta_data is supplied by the registering user and must never
  -- determine a privileged role. Staff provisioning happens separately through
  -- the authorized admin-accounts function using the service role.
  v_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));
  INSERT INTO public.patients (user_id, email, full_name)
  VALUES (NEW.id, NEW.email, v_name) ON CONFLICT (user_id) DO NOTHING;

  PERFORM public.write_notification(
    NEW.id, 'Welcome to Reliance Dialysis Center Inc.',
    'Your patient account has been created. Complete your Personal and Medical Profile before booking.',
    'Welcome', NULL, NULL, NULL, NULL,
    jsonb_build_object('panel','patient','section','dashboard'), 'Open dashboard'
  );

  INSERT INTO public.audit_logs (user_id, actor_email, actor_name, actor_role, activity, affected_module, affected_record_id, details)
  VALUES (NEW.id, NEW.email, v_name, 'patient', 'Patient Account Registered', 'Authentication', NEW.id::text,
          jsonb_build_object('email', NEW.email, 'full_name', v_name));
  RETURN NEW;
END $$;

-- 1. Allow 'dispatcher' role on profiles and link dispatchers to their company owner
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('user', 'admin', 'dispatcher'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS dispatcher_id text;

CREATE INDEX IF NOT EXISTS profiles_owner_user_id_idx ON public.profiles(owner_user_id);

-- 2. Allow service_role / SQL Editor (auth.uid() IS NULL) and admins to set role/status
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.role := OLD.role;
    NEW.status := OLD.status;
    NEW.approved_at := OLD.approved_at;
    NEW.approved_by := OLD.approved_by;
    NEW.monthly_upload_limit := OLD.monthly_upload_limit;
    NEW.uploads_reset_at := OLD.uploads_reset_at;

    BEGIN
      NEW.manual_load_limit := OLD.manual_load_limit;
      NEW.file_upload_limit := OLD.file_upload_limit;
    EXCEPTION WHEN undefined_column THEN
      NULL;
    END;

    BEGIN
      IF NEW.manual_loads_used < OLD.manual_loads_used THEN
        NEW.manual_loads_used := OLD.manual_loads_used;
      END IF;
      IF NEW.file_uploads_used < OLD.file_uploads_used THEN
        NEW.file_uploads_used := OLD.file_uploads_used;
      END IF;
      IF NEW.uploads_used < OLD.uploads_used THEN
        NEW.uploads_used := OLD.uploads_used;
      END IF;
    EXCEPTION WHEN undefined_column THEN
      NULL;
    END;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Auto-link any existing auth users whose email matches an owner's saved_dispatchers.loginEmail
UPDATE public.profiles p
SET
  role = 'dispatcher',
  status = 'approved',
  owner_user_id = us.user_id,
  dispatcher_id = d->>'id'
FROM public.user_settings us,
LATERAL jsonb_array_elements(COALESCE(us.saved_dispatchers, '[]'::jsonb)) AS d
WHERE LOWER(COALESCE(d->>'loginEmail', '')) = LOWER(p.email)
  AND COALESCE(d->>'loginEmail', '') <> ''
  AND p.id <> us.user_id;

-- 4. Allow dispatchers to read their owner's user_settings (for saved drivers & dispatcher config)
DROP POLICY IF EXISTS "Dispatchers read owner settings" ON public.user_settings;
CREATE POLICY "Dispatchers read owner settings"
  ON public.user_settings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'dispatcher'
        AND p.is_disabled = false
        AND p.owner_user_id = user_settings.user_id
    )
  );

-- 5. Allow dispatchers to manage ONLY their own loads under their owner's account
DROP POLICY IF EXISTS "Dispatchers manage own booked loads" ON public.loads;
CREATE POLICY "Dispatchers manage own booked loads"
  ON public.loads FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'dispatcher'
        AND p.is_disabled = false
        AND p.owner_user_id = loads.user_id
        AND p.dispatcher_id = loads.dispatcher_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'dispatcher'
        AND p.is_disabled = false
        AND p.owner_user_id = loads.user_id
        AND p.dispatcher_id = loads.dispatcher_id
    )
  );

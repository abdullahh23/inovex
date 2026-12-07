-- 1. Allow 'dispatcher' role on profiles and link dispatchers to their company owner
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('user', 'admin', 'dispatcher'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS dispatcher_id text;

CREATE INDEX IF NOT EXISTS profiles_owner_user_id_idx ON public.profiles(owner_user_id);

-- 2. Allow dispatchers to read their owner's user_settings (for saved drivers & dispatcher config)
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

-- 3. Allow dispatchers to manage ONLY their own loads under their owner's account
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

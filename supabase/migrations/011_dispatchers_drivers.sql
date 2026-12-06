-- 1. Add saved_dispatchers JSONB column to user_settings
ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS saved_dispatchers jsonb DEFAULT '[]'::jsonb;

-- 2. Add driver, dispatcher, invoice lifecycle, and ordering columns to loads
ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS driver_id text,
  ADD COLUMN IF NOT EXISTS driver_name text,
  ADD COLUMN IF NOT EXISTS dispatcher_id text,
  ADD COLUMN IF NOT EXISTS dispatcher_name text,
  ADD COLUMN IF NOT EXISTS dispatcher_commission_pct numeric,
  ADD COLUMN IF NOT EXISTS company_dispatch_pct numeric,
  ADD COLUMN IF NOT EXISTS invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sort_order integer,
  ADD COLUMN IF NOT EXISTS saved_to_record boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS dispatcher_paid boolean DEFAULT false;

CREATE INDEX IF NOT EXISTS loads_invoice_id_idx ON public.loads(invoice_id);
CREATE INDEX IF NOT EXISTS loads_driver_id_idx ON public.loads(driver_id);
CREATE INDEX IF NOT EXISTS loads_dispatcher_id_idx ON public.loads(dispatcher_id);

-- 3. Backfill old profiles' user_settings:
--    a) If a profile has an active carrier but saved_carriers is empty, seed it into saved_carriers.
UPDATE public.user_settings
SET saved_carriers = jsonb_build_array(
  jsonb_build_object(
    'id', gen_random_uuid()::text,
    'carrierName', COALESCE(carrier->>'carrierName', ''),
    'carrierAddress', COALESCE(carrier->>'carrierAddress', ''),
    'mcNumber', COALESCE(carrier->>'mcNumber', ''),
    'carrierPhone', COALESCE(carrier->>'carrierPhone', ''),
    'dispatchPercentage', COALESCE(NULLIF(company->>'dispatchPercentage', '')::numeric, 10)
  )
)
WHERE COALESCE(carrier->>'carrierName', '') <> ''
  AND jsonb_array_length(COALESCE(saved_carriers, '[]'::jsonb)) = 0;

--    b) Ensure every entry in saved_carriers has dispatchPercentage populated.
UPDATE public.user_settings us
SET saved_carriers = (
  SELECT COALESCE(
    jsonb_agg(
      CASE
        WHEN elem ? 'dispatchPercentage' THEN elem
        ELSE elem || jsonb_build_object(
          'dispatchPercentage',
          COALESCE(NULLIF(us.company->>'dispatchPercentage', '')::numeric, 10)
        )
      END
    ),
    '[]'::jsonb
  )
  FROM jsonb_array_elements(COALESCE(us.saved_carriers, '[]'::jsonb)) AS elem
)
WHERE jsonb_array_length(COALESCE(us.saved_carriers, '[]'::jsonb)) > 0;

-- 4. Backfill existing loads for old profiles:
--    a) Link old loads that already appear in saved invoices so they do not re-appear as uninvoiced.
WITH matched_invoices AS (
  SELECT DISTINCT ON (l.id)
    l.id AS load_id,
    i.id AS inv_id,
    NULLIF(i.carrier_name, '') AS inv_carrier_name,
    i.dispatch_percentage AS inv_dispatch_pct
  FROM public.loads l
  JOIN public.invoices i ON i.user_id = l.user_id AND i.created_at >= l.created_at
  JOIN public.invoice_loads il ON il.invoice_id = i.id
    AND COALESCE(il.load_number, '') = COALESCE(l.load_number, '')
    AND COALESCE(il.gross_amount, 0) = COALESCE(l.gross_amount, 0)
  WHERE l.invoice_id IS NULL
  ORDER BY l.id, i.created_at ASC
)
UPDATE public.loads l
SET
  invoice_id = m.inv_id,
  driver_name = COALESCE(NULLIF(l.driver_name, ''), m.inv_carrier_name),
  company_dispatch_pct = COALESCE(l.company_dispatch_pct, m.inv_dispatch_pct)
FROM matched_invoices m
WHERE l.id = m.load_id;

--    b) Populate missing company_dispatch_pct and driver_name on remaining loads from user_settings.
UPDATE public.loads l
SET
  company_dispatch_pct = COALESCE(
    l.company_dispatch_pct,
    NULLIF(us.company->>'dispatchPercentage', '')::numeric,
    10
  ),
  driver_name = COALESCE(
    NULLIF(l.driver_name, ''),
    NULLIF(us.carrier->>'carrierName', '')
  )
FROM public.user_settings us
WHERE us.user_id = l.user_id
  AND (l.company_dispatch_pct IS NULL OR NULLIF(l.driver_name, '') IS NULL);

--    c) Assign sequential sort_order per user where missing.
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at ASC) AS rn
  FROM public.loads
  WHERE sort_order IS NULL
)
UPDATE public.loads l
SET sort_order = ordered.rn
FROM ordered
WHERE l.id = ordered.id;

-- Activity catalog: hourly and fixed-price activities, entries without start/end time.
-- Existing entries, invoices and invoice lines are not modified. An entry belongs to the
-- catalog when activity_id or fixed_price is set; everything else keeps its previous rules.
-- Apply after 20261002_clean_invoice_descriptions.sql, before deploying the matching application.
-- Safe to run repeatedly.

BEGIN;

CREATE TABLE IF NOT EXISTS public.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> ''),
  invoice_description text,
  category text,
  pricing_type text NOT NULL CHECK (pricing_type IN ('hourly', 'fixed')),
  -- The upper bound also rejects NaN.
  price numeric(10,2) NOT NULL CHECK (price >= 0 AND price <= 99999999.99),
  -- Copied into hourly entries (one day at most); only a plan for a fixed price.
  default_minutes integer,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id),
  CONSTRAINT activities_default_minutes_check CHECK (
    default_minutes BETWEEN 1 AND CASE pricing_type WHEN 'hourly' THEN 1440 ELSE 10000 END
  )
);
CREATE INDEX IF NOT EXISTS idx_activities_user_id ON public.activities(user_id);

ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activities FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activities TO authenticated;

DROP POLICY IF EXISTS "Users can view own activities" ON public.activities;
CREATE POLICY "Users can view own activities" ON public.activities
  FOR SELECT USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert own activities" ON public.activities;
CREATE POLICY "Users can insert own activities" ON public.activities
  FOR INSERT WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update own activities" ON public.activities;
CREATE POLICY "Users can update own activities" ON public.activities
  FOR UPDATE USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can delete own activities" ON public.activities;
CREATE POLICY "Users can delete own activities" ON public.activities
  FOR DELETE USING ((select auth.uid()) = user_id);

ALTER TABLE public.entries
  ADD COLUMN IF NOT EXISTS activity_id uuid,
  -- Total for all pieces. hourly_rate stays 0 for fixed-price entries.
  ADD COLUMN IF NOT EXISTS fixed_price numeric(10,2),
  ADD COLUMN IF NOT EXISTS quantity integer,
  ALTER COLUMN start_time DROP NOT NULL,
  ALTER COLUMN end_time DROP NOT NULL;

-- The pair of columns stops an entry from using an activity of another account.
ALTER TABLE public.entries DROP CONSTRAINT IF EXISTS entries_activity_owner_fkey;
ALTER TABLE public.entries ADD CONSTRAINT entries_activity_owner_fkey
  FOREIGN KEY (activity_id, user_id) REFERENCES public.activities(id, user_id);
CREATE INDEX IF NOT EXISTS idx_entries_activity_id ON public.entries(activity_id);

ALTER TABLE public.entries DROP CONSTRAINT IF EXISTS check_time_pair;
ALTER TABLE public.entries ADD CONSTRAINT check_time_pair
  CHECK ((start_time IS NULL) = (end_time IS NULL));
-- Fixed-price work can be saved without a measured time.
ALTER TABLE public.entries DROP CONSTRAINT IF EXISTS check_positive_duration;
ALTER TABLE public.entries ADD CONSTRAINT check_positive_duration
  CHECK (duration_minutes > 0 OR (duration_minutes = 0 AND fixed_price IS NOT NULL));
ALTER TABLE public.entries DROP CONSTRAINT IF EXISTS check_fixed_price;
ALTER TABLE public.entries ADD CONSTRAINT check_fixed_price
  CHECK (fixed_price IS NULL OR (fixed_price >= 0 AND fixed_price <= 99999999.99 AND hourly_rate = 0));
ALTER TABLE public.entries DROP CONSTRAINT IF EXISTS check_positive_quantity;
ALTER TABLE public.entries ADD CONSTRAINT check_positive_quantity
  CHECK (quantity IS NULL OR quantity >= 1);

CREATE OR REPLACE FUNCTION public.protect_entry_billing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.invoice_id IS NOT NULL OR NEW.billing_status IS DISTINCT FROM 'unbilled' THEN
        RAISE EXCEPTION 'Invoice links can only be changed through invoice operations';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
         OR NEW.billing_status IS DISTINCT FROM OLD.billing_status THEN
        RAISE EXCEPTION 'Invoice links can only be changed through invoice operations';
      END IF;
      IF (OLD.invoice_id IS NOT NULL OR OLD.billing_status IS DISTINCT FROM 'unbilled')
         AND ROW(NEW.user_id, NEW.client_id, NEW.phase_id, NEW.project_id,
                 NEW.date, NEW.start_time, NEW.end_time, NEW.duration_minutes,
                 NEW.description, NEW.hourly_rate,
                 NEW.activity_id, NEW.fixed_price, NEW.quantity)
             IS DISTINCT FROM
             ROW(OLD.user_id, OLD.client_id, OLD.phase_id, OLD.project_id,
                 OLD.date, OLD.start_time, OLD.end_time, OLD.duration_minutes,
                 OLD.description, OLD.hourly_rate,
                 OLD.activity_id, OLD.fixed_price, OLD.quantity) THEN
        RAISE EXCEPTION 'Delete the invoice before editing a billed entry';
      END IF;
    ELSIF TG_OP = 'DELETE' THEN
      IF OLD.invoice_id IS NOT NULL OR OLD.billing_status <> 'unbilled' THEN
        RAISE EXCEPTION 'Delete the invoice before deleting a billed entry';
      END IF;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_entry_billing() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_linked_invoice(p_input jsonb)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_client_id uuid;
  v_entry_ids uuid[];
  v_requested integer;
  v_locked integer;
  v_changed integer;
  v_group_by text;
  v_custom_description text;
  v_issue_date date;
  v_due_date date;
  v_tax_rate numeric;
  v_client_name text;
  v_client_address text;
  v_client_ico text;
  v_bank_account text;
  v_invoice public.invoices;
  v_subtotal numeric;
  v_tax_amount numeric;
BEGIN
  IF v_user_id IS NULL OR p_input IS NULL OR jsonb_typeof(p_input) <> 'object' THEN
    RAISE EXCEPTION 'Authenticated invoice input is required';
  END IF;
  v_client_id := (p_input->>'client_id')::uuid;
  v_group_by := p_input->>'group_by';
  v_custom_description := regexp_replace(p_input->>'custom_description', '^\s+|\s+$', '', 'g');
  v_issue_date := (p_input->>'issue_date')::date;
  v_due_date := (p_input->>'due_date')::date;
  v_tax_rate := round(COALESCE((p_input->>'tax_rate')::numeric, 0), 2);
  IF v_client_id IS NULL OR v_group_by NOT IN ('entry', 'phase', 'project', 'day', 'activity', 'custom')
     OR v_group_by IS NULL OR v_issue_date IS NULL OR v_due_date IS NULL
     OR v_due_date < v_issue_date OR v_tax_rate < 0 OR v_tax_rate > 100 THEN
    RAISE EXCEPTION 'Invalid invoice details';
  END IF;
  IF v_group_by = 'custom' AND (
    v_custom_description IS NULL OR char_length(v_custom_description) NOT BETWEEN 1 AND 1000
  ) THEN
    RAISE EXCEPTION 'Vlastní popis položky musí obsahovat 1 až 1000 znaků.';
  END IF;
  IF jsonb_typeof(p_input->'entry_ids') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Entry IDs must be an array';
  END IF;
  v_requested := jsonb_array_length(p_input->'entry_ids');
  IF v_requested < 1 OR v_requested > 500 THEN
    RAISE EXCEPTION 'Select between 1 and 500 entries';
  END IF;
  SELECT array_agg(DISTINCT value::uuid ORDER BY value::uuid)
  INTO v_entry_ids
  FROM jsonb_array_elements_text(p_input->'entry_ids') AS value;
  IF cardinality(v_entry_ids) <> v_requested THEN
    RAISE EXCEPTION 'Entry IDs must be unique';
  END IF;

  SELECT c.name, c.address, c.ico
  INTO v_client_name, v_client_address, v_client_ico
  FROM public.clients c
  WHERE c.id = v_client_id AND c.user_id = v_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client not found'; END IF;
  SELECT COALESCE(NULLIF(btrim(p_input->>'bank_account'), ''), NULLIF(btrim(s.bank_account), ''))
  INTO v_bank_account
  FROM public.settings s WHERE s.user_id = v_user_id;

  -- The locks last until commit. A second invoice cannot claim the same entries.
  SELECT COUNT(*) INTO v_locked FROM (
    SELECT e.id
    FROM public.entries e
    WHERE e.id = ANY(v_entry_ids)
      AND e.user_id = v_user_id
      AND e.client_id = v_client_id
      AND e.billing_status = 'unbilled'
      AND e.invoice_id IS NULL
    ORDER BY e.id
    FOR UPDATE OF e
  ) locked_entries;
  IF v_locked <> v_requested THEN
    RAISE EXCEPTION 'Some entries are missing, billed, or belong to another client';
  END IF;
  -- PostgreSQL numeric can hold NaN, which passes a simple nonnegative CHECK.
  IF EXISTS (
    SELECT 1 FROM public.entries e
    WHERE e.id = ANY(v_entry_ids)
      AND (e.hourly_rate < 0 OR e.hourly_rate > 99999999.99)
  ) THEN
    RAISE EXCEPTION 'An entry has an invalid hourly rate';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.entries e
    WHERE e.id = ANY(v_entry_ids)
      AND (
        (e.phase_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.phases p
          WHERE p.id = e.phase_id AND p.user_id = v_user_id AND p.client_id = v_client_id
        ))
        OR (e.project_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.projects p
          WHERE p.id = e.project_id AND p.user_id = v_user_id AND p.client_id = v_client_id
        ))
      )
  ) THEN
    RAISE EXCEPTION 'An entry has a phase or project outside this client';
  END IF;

  INSERT INTO public.invoices(
    user_id, client_id, client_name, client_address, client_ico, invoice_number,
    issue_date, due_date, invoice_type, status, subtotal, tax_rate, tax_amount,
    total_amount, notes, variable_symbol, bank_account
  ) VALUES (
    v_user_id, v_client_id, v_client_name, v_client_address, v_client_ico,
    private.next_invoice_number(v_user_id, EXTRACT(YEAR FROM CURRENT_DATE)::integer),
    v_issue_date, v_due_date, 'linked', 'draft', 0, v_tax_rate, 0, 0,
    p_input->>'notes', p_input->>'variable_symbol', v_bank_account
  ) RETURNING * INTO v_invoice;

  -- Keep work descriptions clean. Fixed-price amounts still use exact minutes
  -- and separate hourly-rate groups to preserve fractional-hour totals.
  IF v_group_by = 'custom' THEN
    -- One custom line totals the rounded amounts of all selected work entries,
    -- including entries with different hourly rates. Entry links remain below.
    -- Use the manual-item unit so historical suffix formatting leaves this text intact.
    INSERT INTO public.invoice_items(
      invoice_id, description, quantity, unit, unit_price, total_price, sort_order
    )
    SELECT v_invoice.id, v_custom_description, 1, 'ks',
           SUM(COALESCE(e.fixed_price, round(e.duration_minutes::numeric * e.hourly_rate / 60, 2))),
           SUM(COALESCE(e.fixed_price, round(e.duration_minutes::numeric * e.hourly_rate / 60, 2))), 0
    FROM public.entries e WHERE e.id = ANY(v_entry_ids);
  ELSIF v_group_by = 'entry' THEN
    INSERT INTO public.invoice_items(
      invoice_id, entry_id, phase_id, project_id, description, quantity,
      unit, unit_price, total_price, sort_order
    )
    SELECT v_invoice.id, e.id, e.phase_id, e.project_id,
           COALESCE(NULLIF(e.description, ''), 'Práce ' || e.date::text),
           1, 'položka',
           COALESCE(e.fixed_price, round(e.duration_minutes::numeric * e.hourly_rate / 60, 2)),
           COALESCE(e.fixed_price, round(e.duration_minutes::numeric * e.hourly_rate / 60, 2)),
           row_number() OVER (ORDER BY e.date, e.start_time, e.id) - 1
    FROM public.entries e WHERE e.id = ANY(v_entry_ids);
  ELSE
    INSERT INTO public.invoice_items(
      invoice_id, phase_id, project_id, description, quantity, unit, unit_price, total_price, sort_order
    )
    WITH priced AS (
      SELECT g.group_key, g.label, e.hourly_rate, e.fixed_price, e.duration_minutes,
             bool_or(e.activity_id IS NOT NULL OR e.fixed_price IS NOT NULL)
               OVER (PARTITION BY g.group_key) AS merged
      FROM public.entries e
      LEFT JOIN public.phases ph ON ph.id = e.phase_id AND ph.user_id = v_user_id
      LEFT JOIN public.projects pr ON pr.id = e.project_id AND pr.user_id = v_user_id
      LEFT JOIN public.activities a ON a.id = e.activity_id AND a.user_id = v_user_id
      CROSS JOIN LATERAL (
        SELECT
          CASE v_group_by
            WHEN 'phase' THEN e.phase_id::text
            WHEN 'project' THEN e.project_id::text
            WHEN 'activity' THEN e.activity_id::text
            ELSE e.date::text
          END AS group_key,
          CASE v_group_by
            WHEN 'phase' THEN COALESCE(ph.name, 'Bez fáze')
            WHEN 'project' THEN COALESCE(pr.name, 'Bez projektu')
            WHEN 'activity' THEN COALESCE(NULLIF(btrim(a.invoice_description), ''), a.name, 'Ostatní práce')
            ELSE 'Práce dne ' || e.date::text
          END AS label
      ) g
      WHERE e.id = ANY(v_entry_ids)
    ), rated AS (
      -- Hourly work keeps its rounding per rate. Fixed prices are added as they are.
      SELECT group_key, label, merged, hourly_rate,
             COALESCE(round(SUM(duration_minutes) FILTER (WHERE fixed_price IS NULL)::numeric
               * hourly_rate / 60, 2), 0) + COALESCE(SUM(fixed_price), 0) AS amount
      FROM priced
      GROUP BY group_key, label, merged, hourly_rate
    ), lines AS (
      -- Groups with catalog work become one line. Older work stays split by rate.
      SELECT group_key, label, line_rate, SUM(amount) AS amount
      FROM (
        SELECT group_key, label, amount, CASE WHEN merged THEN NULL ELSE hourly_rate END AS line_rate
        FROM rated
      ) by_line
      GROUP BY group_key, label, line_rate
    )
    SELECT v_invoice.id,
           CASE WHEN v_group_by = 'phase' THEN group_key::uuid END,
           CASE WHEN v_group_by = 'project' THEN group_key::uuid END,
           label, 1, 'položka', amount, amount,
           row_number() OVER (
             ORDER BY (v_group_by = 'activity' AND group_key IS NULL), label, line_rate, group_key
           ) - 1
    FROM lines;
  END IF;

  SELECT COALESCE(SUM(total_price), 0) INTO v_subtotal
  FROM public.invoice_items WHERE invoice_id = v_invoice.id;
  v_tax_amount := round(v_subtotal * v_tax_rate / 100, 2);
  UPDATE public.invoices
  SET subtotal = v_subtotal, tax_amount = v_tax_amount,
      total_amount = v_subtotal + v_tax_amount
  WHERE id = v_invoice.id RETURNING * INTO v_invoice;
  UPDATE public.entries
  SET billing_status = 'billed', invoice_id = v_invoice.id
  WHERE id = ANY(v_entry_ids) AND user_id = v_user_id
    AND billing_status = 'unbilled' AND invoice_id IS NULL;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> v_requested THEN
    RAISE EXCEPTION 'Entry claim changed during invoice creation';
  END IF;
  RETURN v_invoice;
END;
$$;
REVOKE ALL ON FUNCTION public.create_linked_invoice(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_linked_invoice(jsonb) TO authenticated;

COMMIT;

-- Run after 20261224_invoice_year_and_no_vat.sql on a disposable PostgreSQL database.
BEGIN;
INSERT INTO auth.users(id) VALUES ('00000000-0000-0000-0000-000000000071');
INSERT INTO public.clients(id, user_id, name) VALUES
  ('10000000-0000-0000-0000-000000000071', '00000000-0000-0000-0000-000000000071', 'Client');
INSERT INTO public.entries(id, user_id, client_id, date, start_time, end_time, duration_minutes, description, hourly_rate)
SELECT ('20000000-0000-0000-0000-00000000007' || n)::uuid, '00000000-0000-0000-0000-000000000071',
       '10000000-0000-0000-0000-000000000071', '2026-12-01', '09:00', '10:00', 60, 'Work ' || n, 850
FROM generate_series(1, 5) AS n;
-- An account that already issued 19 invoices in the past year continues with 20.
INSERT INTO private.invoice_number_counters(user_id, invoice_year, last_number)
VALUES ('00000000-0000-0000-0000-000000000071', EXTRACT(YEAR FROM CURRENT_DATE)::integer - 1, 19);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000071';

CREATE FUNCTION pg_temp.linked(entry integer, issued date, tax jsonb DEFAULT 'null') RETURNS text LANGUAGE sql AS $$
  SELECT (public.create_linked_invoice(jsonb_build_object(
    'client_id', '10000000-0000-0000-0000-000000000071',
    'entry_ids', jsonb_build_array('20000000-0000-0000-0000-00000000007' || entry),
    'group_by', 'entry', 'issue_date', issued, 'due_date', issued + 14, 'tax_rate', tax
  ))).invoice_number
$$;
CREATE FUNCTION pg_temp.standalone(issued date, tax jsonb DEFAULT 'null') RETURNS text LANGUAGE sql AS $$
  SELECT (public.create_standalone_invoice(jsonb_build_object(
    'issue_date', issued, 'due_date', issued + 14, 'tax_rate', tax,
    'items', jsonb_build_array(jsonb_build_object('description', 'Service', 'quantity', 1, 'unit', 'ks', 'unit_price', 100))
  ))).invoice_number
$$;

DO $$
DECLARE
  this_year integer := EXTRACT(YEAR FROM CURRENT_DATE);
  last_day date := make_date(this_year - 1, 12, 31);
  first_day date := make_date(this_year, 1, 1);
  actual text[];
  expected text[] := ARRAY[
    this_year - 1 || '-0020', this_year || '-0001', this_year - 1 || '-0021', this_year || '-0002', this_year + 1 || '-0001'
  ];
  attempt text;
BEGIN
  -- The number follows the issue date, not the day the invoice is created.
  actual := ARRAY[
    pg_temp.linked(1, last_day), pg_temp.linked(2, first_day),
    pg_temp.standalone(last_day, '0'), pg_temp.standalone(first_day), pg_temp.linked(3, first_day + 370)
  ];
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Numbers do not follow the issue year: expected %, got %', expected, actual;
  END IF;
  IF EXISTS (SELECT 1 FROM public.invoices WHERE tax_rate <> 0 OR tax_amount <> 0 OR total_amount <> subtotal) THEN
    RAISE EXCEPTION 'An invoice contains VAT';
  END IF;

  FOREACH attempt IN ARRAY ARRAY[
    'SELECT pg_temp.linked(4, CURRENT_DATE, ''21'')', 'SELECT pg_temp.standalone(CURRENT_DATE, ''21'')',
    'SELECT pg_temp.linked(4, CURRENT_DATE, ''0.001'')', 'SELECT pg_temp.standalone(CURRENT_DATE, ''"NaN"'')',
    -- A mistyped year must not open a new number series.
    'SELECT pg_temp.linked(4, ''0206-12-31'')', 'SELECT pg_temp.standalone(CURRENT_DATE + 800)'
  ] LOOP
    BEGIN
      EXECUTE attempt;
      RAISE EXCEPTION 'expected rejection of %', attempt;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM NOT IN ('Dodavatel není plátce DPH, faktura nesmí obsahovat DPH.', 'Zkontrolujte rok v datu vystavení.') THEN
        RAISE;
      END IF;
    END;
  END LOOP;
  -- A rejected invoice leaves no gap and keeps its entry free.
  IF pg_temp.linked(4, first_day) <> this_year || '-0003' THEN
    RAISE EXCEPTION 'A rejected invoice used up a number or an entry';
  END IF;
END $$;
ROLLBACK;
SELECT 'non-VAT invoices and issue-year numbers passed' AS result;

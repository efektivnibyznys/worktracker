-- Run after 20261224_add_activities.sql on a disposable PostgreSQL database.
BEGIN;
INSERT INTO auth.users(id) VALUES
  ('00000000-0000-0000-0000-000000000061'), ('00000000-0000-0000-0000-000000000062');
INSERT INTO public.clients(id, user_id, name) VALUES
  ('10000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000061', 'Activity client'),
  ('10000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000062', 'Second account');
INSERT INTO public.phases(id, user_id, client_id, name) VALUES
  ('50000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000061', '10000000-0000-0000-0000-000000000061', 'Realizace');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000061';

-- A yearly fixed price can plan more than one day of work.
INSERT INTO public.activities(user_id, name, pricing_type, price, default_minutes)
VALUES ('00000000-0000-0000-0000-000000000061', 'Roční plán', 'fixed', 1, 10000);
DELETE FROM public.activities WHERE name = 'Roční plán';
INSERT INTO public.activities(id, user_id, name, invoice_description, pricing_type, price, default_minutes) VALUES
  ('70000000-0000-0000-0000-000000000061', '00000000-0000-0000-0000-000000000061', 'A', 'Práce A', 'hourly', 1000, 30),
  ('70000000-0000-0000-0000-000000000062', '00000000-0000-0000-0000-000000000061', 'Práce B', ' ', 'fixed', 350, NULL);
INSERT INTO public.entries(
  id, user_id, client_id, phase_id, date, start_time, end_time, duration_minutes,
  description, hourly_rate, activity_id, fixed_price, quantity
)
SELECT id::uuid, '00000000-0000-0000-0000-000000000061', '10000000-0000-0000-0000-000000000061',
       '50000000-0000-0000-0000-000000000061', '2026-12-24', start_time::time, end_time::time, minutes,
       description, rate, activity::uuid, fixed_price, quantity
FROM (VALUES
  ('20000000-0000-0000-0000-000000000061', '09:00', '10:00', 60, 'L1', 850, NULL, NULL, NULL),
  ('20000000-0000-0000-0000-000000000062', '10:00', '10:01', 1, 'L2', 900, NULL, NULL, NULL),
  ('20000000-0000-0000-0000-000000000063', NULL, NULL, 30, 'N1', 1000, '70000000-0000-0000-0000-000000000061', NULL, NULL),
  ('20000000-0000-0000-0000-000000000064', NULL, NULL, 0, 'N2', 0, '70000000-0000-0000-0000-000000000062', 700, 2),
  ('20000000-0000-0000-0000-000000000065', NULL, NULL, 45, 'N3', 0, '70000000-0000-0000-0000-000000000062', 0, 1)
) AS fixture(id, start_time, end_time, minutes, description, rate, activity, fixed_price, quantity);

-- Returns "description=amount" lines in invoice order, then releases the entries again.
CREATE FUNCTION pg_temp.invoice_lines(group_name text, suffixes text[], tax numeric DEFAULT 0)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  created public.invoices;
  result text;
BEGIN
  created := public.create_linked_invoice(jsonb_build_object(
    'client_id', '10000000-0000-0000-0000-000000000061',
    'entry_ids', (SELECT jsonb_agg('20000000-0000-0000-0000-0000000000' || s) FROM unnest(suffixes) AS s),
    'group_by', group_name, 'custom_description', 'Souhrn', 'tax_rate', tax,
    'issue_date', '2026-12-24', 'due_date', '2027-01-07'
  ));
  SELECT string_agg(description || '=' || total_price, '; ' ORDER BY sort_order)
         || ' | ' || created.subtotal || ' ' || created.tax_amount || ' ' || created.total_amount
  INTO result FROM public.invoice_items WHERE invoice_id = created.id AND quantity = 1 AND unit_price = total_price;
  PERFORM public.delete_invoice(created.id);
  RETURN result;
END $$;

DO $$
DECLARE
  every_entry text[] := ARRAY['61', '62', '63', '64', '65'];
  expected record;
  actual text;
BEGIN
  FOR expected IN SELECT * FROM (VALUES
    ('entry', every_entry, 0, 'L1=850.00; L2=15.00; N1=500.00; N2=700.00; N3=0.00 | 2065.00 0.00 2065.00'),
    ('phase', every_entry, 0, 'Realizace=2065.00 | 2065.00 0.00 2065.00'),
    ('project', every_entry, 0, 'Bez projektu=2065.00 | 2065.00 0.00 2065.00'),
    ('day', every_entry, 0, 'Práce dne 2026-12-24=2065.00 | 2065.00 0.00 2065.00'),
    ('custom', every_entry, 0, 'Souhrn=2065.00 | 2065.00 0.00 2065.00'),
    ('activity', every_entry, 0, 'Práce A=500.00; Práce B=700.00; Ostatní práce=850.00; Ostatní práce=15.00 | 2065.00 0.00 2065.00'),
    ('phase', ARRAY['61', '62'], 0, 'Realizace=850.00; Realizace=15.00 | 865.00 0.00 865.00'),
    ('entry', ARRAY['63', '64'], 21, 'N1=500.00; N2=700.00 | 1200.00 252.00 1452.00')
  ) AS cases(group_name, suffixes, tax, lines) LOOP
    actual := pg_temp.invoice_lines(expected.group_name, expected.suffixes, expected.tax);
    IF actual IS DISTINCT FROM expected.lines THEN
      RAISE EXCEPTION 'Grouping %: expected [%], got [%]', expected.group_name, expected.lines, actual;
    END IF;
  END LOOP;
END $$;

CREATE FUNCTION pg_temp.expect_error(statement text, fragment text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF position(fragment IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'Statement [%] failed with [%], expected [%]', statement, SQLERRM, fragment;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'Statement [%] was accepted, expected [%]', statement, fragment;
END $$;

SELECT public.create_linked_invoice('{"client_id":"10000000-0000-0000-0000-000000000061","entry_ids":["20000000-0000-0000-0000-000000000064"],"group_by":"entry","issue_date":"2026-12-24","due_date":"2026-12-24"}');
SELECT pg_temp.expect_error(
  'UPDATE public.entries SET ' || change || ' WHERE id = ''20000000-0000-0000-0000-000000000064''',
  'Delete the invoice before editing a billed entry')
FROM unnest(ARRAY['fixed_price = 1', 'activity_id = NULL', 'quantity = 3']) AS change;

SELECT pg_temp.expect_error(
  'UPDATE public.entries SET ' || change || ' WHERE id = ''20000000-0000-0000-0000-0000000000' || entry || '''',
  'violates check constraint')
FROM (VALUES
  ('63', 'duration_minutes = 0'), ('61', 'end_time = NULL'), ('61', 'start_time = NULL'),
  ('65', 'hourly_rate = 100'), ('65', 'fixed_price = -1'), ('65', 'fixed_price = ''NaN'''),
  ('65', 'quantity = 0'), ('65', 'duration_minutes = -1')
) AS invalid(entry, change);
SELECT pg_temp.expect_error(
  'INSERT INTO public.activities(user_id, name, pricing_type, price, default_minutes) VALUES (''00000000-0000-0000-0000-000000000061'', ' || row_values || ')',
  'violates check constraint')
FROM unnest(ARRAY[
  ''' '', ''fixed'', 1, NULL', '''X'', ''daily'', 1, NULL', '''X'', ''fixed'', -1, NULL',
  '''X'', ''fixed'', ''NaN'', NULL', '''X'', ''hourly'', 1, 0', '''X'', ''hourly'', 1, 1441', '''X'', ''fixed'', 1, 10001'
]) AS row_values;
SELECT pg_temp.expect_error(
  'DELETE FROM public.activities WHERE id = ''70000000-0000-0000-0000-000000000061''', 'violates foreign key constraint');

SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000062';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.activities) THEN
    RAISE EXCEPTION 'Another account can read the price list';
  END IF;
END $$;
SELECT pg_temp.expect_error(
  'INSERT INTO public.entries(user_id, client_id, date, duration_minutes, description, hourly_rate, activity_id) VALUES (''00000000-0000-0000-0000-000000000062'', ''10000000-0000-0000-0000-000000000062'', ''2026-12-24'', 30, ''Cizí'', 1, ''70000000-0000-0000-0000-000000000061'')',
  'violates foreign key constraint');
SELECT pg_temp.expect_error(
  'INSERT INTO public.activities(user_id, name, pricing_type, price) VALUES (''00000000-0000-0000-0000-000000000061'', ''X'', ''fixed'', 1)',
  'violates row-level security policy');
RESET ROLE;
-- Removing an account must still remove its price list together with the entries that use it.
UPDATE public.entries SET billing_status = 'unbilled', invoice_id = NULL WHERE user_id = '00000000-0000-0000-0000-000000000061';
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000061';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.activities) THEN RAISE EXCEPTION 'Account activities were not removed'; END IF;
END $$;
ROLLBACK;
SELECT 'activity pricing, invoicing and ownership passed' AS result;

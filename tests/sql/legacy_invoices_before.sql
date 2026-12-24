-- Records the invoice lines produced from work entries that predate the activity catalog.
-- Run on a disposable database before 20261224_add_activities.sql; compare with legacy_invoices_after.sql.
-- Pass -v with_fixture=1 to add test data. Without it only the restored entries are used.
\if :{?with_fixture}
INSERT INTO auth.users(id) VALUES ('00000000-0000-0000-0000-000000000051');
INSERT INTO public.clients(id, user_id, name) VALUES
  ('10000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000051', 'Legacy client');
INSERT INTO public.phases(id, user_id, client_id, name) VALUES
  ('50000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000051', '10000000-0000-0000-0000-000000000051', 'Návrh'),
  ('50000000-0000-0000-0000-000000000052', '00000000-0000-0000-0000-000000000051', '10000000-0000-0000-0000-000000000051', 'Realizace');
-- Phases with the same name and rate have no defined order, so their lines may swap.
INSERT INTO public.phases(id, user_id, client_id, name)
SELECT ('50000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000051',
       '10000000-0000-0000-0000-000000000051', 'Opakovaná'
FROM generate_series(1, 9) AS n;
INSERT INTO public.projects(id, user_id, client_id, name) VALUES
  ('60000000-0000-0000-0000-000000000051', '00000000-0000-0000-0000-000000000051', '10000000-0000-0000-0000-000000000051', 'Web');
INSERT INTO public.entries(user_id, client_id, phase_id, project_id, date, start_time, end_time, duration_minutes, description, hourly_rate)
SELECT '00000000-0000-0000-0000-000000000051', '10000000-0000-0000-0000-000000000051',
       phase::uuid, project::uuid, day::date, start_time::time, end_time::time, minutes, description, rate
FROM (VALUES
  ('50000000-0000-0000-0000-000000000051', '60000000-0000-0000-0000-000000000051', '2026-10-01', '09:00', '11:39', 159, 'Úprava webu', 850),
  ('50000000-0000-0000-0000-000000000051', NULL, '2026-10-01', '12:00', '12:01', 1, 'Krátká úprava', 900),
  ('50000000-0000-0000-0000-000000000051', NULL, '2026-10-01', '13:00', '13:01', 1, 'Další úprava', 850),
  ('50000000-0000-0000-0000-000000000052', '60000000-0000-0000-0000-000000000051', '2026-10-02', '09:00', '09:30', 30, 'Zdarma', 0),
  (NULL, NULL, '2026-10-03', '09:00', '09:25', 25, '', 333.33)
) AS fixture(phase, project, day, start_time, end_time, minutes, description, rate);
INSERT INTO public.entries(user_id, client_id, phase_id, date, start_time, end_time, duration_minutes, description, hourly_rate)
SELECT '00000000-0000-0000-0000-000000000051', '10000000-0000-0000-0000-000000000051',
       ('50000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid,
       '2026-10-04', '09:00', time '09:00' + n * interval '1 minute', n, 'Opakovaná ' || n, 850
FROM generate_series(1, 9) AS n;
\endif

CREATE FUNCTION public.test_legacy_invoice_lines()
RETURNS TABLE (
  client_id uuid, invoice_group text, sort_order integer, description text,
  quantity numeric, unit text, unit_price numeric, total_price numeric
)
LANGUAGE plpgsql AS $$
DECLARE
  target record;
  group_name text;
  created public.invoices;
BEGIN
  FOR target IN
    SELECT legacy.client_id, legacy.user_id, jsonb_agg(legacy.id ORDER BY legacy.id) AS entry_ids
    FROM (
      SELECT e.id, e.client_id, e.user_id,
             row_number() OVER (PARTITION BY e.client_id ORDER BY e.id) AS position
      FROM public.entries e
      WHERE e.billing_status = 'unbilled' AND e.invoice_id IS NULL
        AND e.hourly_rate <= 99999999.99
        -- Read through JSON because these columns do not exist before the migration.
        AND to_jsonb(e)->>'activity_id' IS NULL AND to_jsonb(e)->>'fixed_price' IS NULL
    ) legacy
    WHERE legacy.position <= 500
    GROUP BY legacy.client_id, legacy.user_id
  LOOP
    PERFORM set_config('request.jwt.claim.sub', target.user_id::text, true);
    FOREACH group_name IN ARRAY ARRAY['entry', 'phase', 'project', 'day', 'custom'] LOOP
      created := public.create_linked_invoice(jsonb_build_object(
        'client_id', target.client_id, 'entry_ids', target.entry_ids, 'group_by', group_name,
        'custom_description', 'Souhrn práce', 'issue_date', '2026-10-31', 'due_date', '2026-11-14'
      ));
      RETURN QUERY
        SELECT target.client_id, group_name, i.sort_order, i.description,
               i.quantity, i.unit, i.unit_price, i.total_price
        FROM public.invoice_items i WHERE i.invoice_id = created.id;
      PERFORM public.delete_invoice(created.id);
    END LOOP;
  END LOOP;
END $$;

CREATE TABLE public.test_legacy_items AS SELECT * FROM public.test_legacy_invoice_lines();
SELECT 'legacy invoice lines recorded=' || count(*) FROM public.test_legacy_items;
\if :{?with_fixture}
DO $$ BEGIN
  IF (SELECT count(*) FROM public.test_legacy_items) = 0 THEN
    RAISE EXCEPTION 'No legacy invoice lines were recorded';
  END IF;
END $$;
\endif

-- Run after 20261224_add_activities.sql on the database prepared by legacy_invoices_before.sql.
CREATE TABLE public.test_legacy_items_after AS SELECT * FROM public.test_legacy_invoice_lines();

-- Lines with the same text and rate never had a defined order. They may swap places, so the
-- full lines are compared without their position, and the order is compared by text.
CREATE FUNCTION pg_temp.differs(columns text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  result boolean;
BEGIN
  EXECUTE format(
    'SELECT EXISTS (SELECT %1$s FROM public.test_legacy_items EXCEPT ALL SELECT %1$s FROM public.test_legacy_items_after)
         OR EXISTS (SELECT %1$s FROM public.test_legacy_items_after EXCEPT ALL SELECT %1$s FROM public.test_legacy_items)',
    columns) INTO result;
  RETURN result;
END $$;
DO $$
BEGIN
  IF pg_temp.differs('client_id, invoice_group, description, quantity, unit, unit_price, total_price') THEN
    RAISE EXCEPTION 'Legacy invoice lines changed';
  END IF;
  IF pg_temp.differs('client_id, invoice_group, sort_order, description') THEN
    RAISE EXCEPTION 'Order of legacy invoice lines changed';
  END IF;
END $$;
SELECT CASE count(*) WHEN 0 THEN 'no unbilled legacy entries to compare'
       ELSE 'legacy invoice lines unchanged=' || count(*) END
FROM public.test_legacy_items_after;

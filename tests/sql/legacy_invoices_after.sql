-- Run after 20261224_add_activities.sql on the database prepared by legacy_invoices_before.sql.
CREATE TABLE public.test_legacy_items_after AS SELECT * FROM public.test_legacy_invoice_lines();
DO $$
BEGIN
  IF EXISTS (SELECT * FROM public.test_legacy_items EXCEPT ALL SELECT * FROM public.test_legacy_items_after)
     OR EXISTS (SELECT * FROM public.test_legacy_items_after EXCEPT ALL SELECT * FROM public.test_legacy_items) THEN
    RAISE EXCEPTION 'Legacy invoice lines changed';
  END IF;
END $$;
SELECT CASE count(*) WHEN 0 THEN 'no unbilled legacy entries to compare'
       ELSE 'legacy invoice lines unchanged=' || count(*) END
FROM public.test_legacy_items_after;

-- Compare all existing business and Storage metadata rows around a migration rehearsal.
-- Columns added by 20261224_add_activities.sql are excluded so the digest works on both sides of it.
SELECT md5(jsonb_build_object(
  'clients', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.clients t),
  'phases', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.phases t),
  'projects', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.projects t),
  'entries', (SELECT jsonb_agg(to_jsonb(t) - 'activity_id' - 'fixed_price' - 'quantity' ORDER BY id) FROM public.entries t),
  'settings', (SELECT jsonb_agg(to_jsonb(t) ORDER BY user_id) FROM public.settings t),
  'invoices', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.invoices t),
  'invoice_items', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.invoice_items t),
  'storage_objects', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM storage.objects t)
)::text) AS existing_row_digest;

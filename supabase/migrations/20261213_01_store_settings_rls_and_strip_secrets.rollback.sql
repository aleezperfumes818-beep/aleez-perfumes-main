-- ==============================================================================
-- ROLLBACK FOR ITEM 3 MIGRATION: Restore prior store_settings RLS policies
-- Note: Stripped secret values should stay in server environment variables
-- (Vercel / .env) and are not re-inserted into store_settings.
-- ==============================================================================

DROP POLICY IF EXISTS "Public can read safe storefront settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can insert store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can update store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can delete store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Anyone can read store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can manage store settings" ON public.store_settings;

CREATE POLICY "Anyone can read store settings"
ON public.store_settings FOR SELECT
USING (true);

CREATE POLICY "Admins can manage store settings"
ON public.store_settings FOR ALL
USING (public.is_admin());

-- ==============================================================================
-- ITEM 3 MIGRATION: Strip Secrets from store_settings & Enforce Strict RLS
-- Safe, idempotent, non-destructive migration.
-- BACK UP YOUR DATABASE BEFORE RUNNING THIS MIGRATION IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- 1. Ensure RLS is enabled on public.store_settings
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

-- 2. Non-destructively strip any secret/credential keys from public 'general' JSON
--    (keeps all storefront branding, currency, shipping fee type, policies & review toggles)
UPDATE public.store_settings
SET
    value = value
        - 'shiprocket_email'
        - 'shiprocket_password'
        - 'shiprocket'
        - 'whatsapp_access_token'
        - 'whatsapp_phone_number_id'
        - 'whatsapp_bsp_api_key'
        - 'whatsapp_bsp_endpoint'
        - 'razorpay_key_secret'
        - 'phonepe_client_secret'
        - 'phonepe_salt_key',
    updated_at = timezone('utc'::text, now())
WHERE key = 'general'
  AND jsonb_typeof(value) = 'object';

-- 3. Drop overly permissive existing policies on public.store_settings
DROP POLICY IF EXISTS "Anyone can read store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Public can read safe storefront settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can manage store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can insert store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can update store settings" ON public.store_settings;
DROP POLICY IF EXISTS "Admins can delete store settings" ON public.store_settings;

-- 4. Restrict SELECT on store_settings:
--    - Anon & normal customers may ONLY read safe public keys ('general', 'homepage').
--    - Private/internal keys ('coupons', 'subscribers', 'reviews', etc.) require admin or service_role.
CREATE POLICY "Public can read safe storefront settings"
ON public.store_settings FOR SELECT
USING (
    key IN ('general', 'homepage')
    OR public.is_admin()
);

-- 5. Block ALL anon & normal customer writes (INSERT / UPDATE / DELETE) on store_settings
CREATE POLICY "Admins can insert store settings"
ON public.store_settings FOR INSERT
WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update store settings"
ON public.store_settings FOR UPDATE
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete store settings"
ON public.store_settings FOR DELETE
USING (public.is_admin());

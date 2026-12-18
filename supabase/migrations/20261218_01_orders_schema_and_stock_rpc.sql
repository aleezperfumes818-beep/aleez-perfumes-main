-- ==============================================================================
-- ORDERS SCHEMA COMPLETION, CUSTOM SCENT ORDER_ITEMS & ATOMIC STOCK RPC
-- Safe, idempotent, non-destructive migration.
-- ==============================================================================

-- 1. Add discount, coupon, and Shiprocket fulfillment columns to public.orders
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS coupon_code TEXT,
    ADD COLUMN IF NOT EXISTS awb_code TEXT,
    ADD COLUMN IF NOT EXISTS courier_name TEXT,
    ADD COLUMN IF NOT EXISTS tracking_url TEXT,
    ADD COLUMN IF NOT EXISTS shiprocket_order_id TEXT,
    ADD COLUMN IF NOT EXISTS shiprocket_shipment_id TEXT;

-- 2. Allow bespoke custom fragrances in order_items without failing UUID FK checks
ALTER TABLE public.order_items
    ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE public.order_items
    ADD COLUMN IF NOT EXISTS selected_size TEXT,
    ADD COLUMN IF NOT EXISTS custom_product_ref TEXT;

-- 3. Atomic stock decrement RPC restricted to service_role
CREATE OR REPLACE FUNCTION public.decrement_product_stock(p_id UUID, p_qty INTEGER)
RETURNS INTEGER AS $$
DECLARE
    v_remaining INTEGER;
BEGIN
    IF p_id IS NULL OR p_qty IS NULL OR p_qty <= 0 THEN
        RETURN NULL;
    END IF;

    UPDATE public.products
    SET stock_quantity = GREATEST(0, stock_quantity - p_qty),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_id
    RETURNING stock_quantity INTO v_remaining;

    RETURN v_remaining;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.decrement_product_stock(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_product_stock(UUID, INTEGER) TO service_role;

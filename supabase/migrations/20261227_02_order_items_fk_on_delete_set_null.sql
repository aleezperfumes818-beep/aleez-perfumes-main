-- ==============================================================================
-- ALLOW DELETING DISCONTINUED PRODUCTS WITHOUT BREAKING PAST ORDERS
-- order_items already stores snapshot fields (product_name, unit_price, quantity).
-- Switching product_id FK from RESTRICT to ON DELETE SET NULL keeps full order
-- history while allowing admins to remove products cleanly.
-- Safe, idempotent, non-destructive migration.
-- ==============================================================================

ALTER TABLE public.order_items
    ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE public.order_items
    DROP CONSTRAINT IF EXISTS order_items_product_id_fkey;

ALTER TABLE public.order_items
    ADD CONSTRAINT order_items_product_id_fkey
    FOREIGN KEY (product_id) REFERENCES public.products(id)
    ON DELETE SET NULL;

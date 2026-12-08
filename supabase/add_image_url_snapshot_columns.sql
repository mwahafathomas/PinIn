-- ==============================================================================
-- PinIn: Supabase SQL migration for image_url snapshot columns on orders & saved_items
-- ==============================================================================

-- 1. Add image_url column to orders table if not exists
ALTER TABLE IF EXISTS public.orders
ADD COLUMN IF NOT EXISTS image_url text;

-- 2. Add image_url column to saved_items and saved_listings tables if not exists
ALTER TABLE IF EXISTS public.saved_items
ADD COLUMN IF NOT EXISTS image_url text;

ALTER TABLE IF EXISTS public.saved_listings
ADD COLUMN IF NOT EXISTS image_url text;

ALTER TABLE IF EXISTS public.user_saved_items
ADD COLUMN IF NOT EXISTS image_url text;

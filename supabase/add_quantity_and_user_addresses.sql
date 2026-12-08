-- ==============================================================================
-- PinIn: Supabase SQL migration for quantity on listings & user delivery addresses
-- ==============================================================================

-- 1. Add quantity column to listings table if not exists (default 1)
ALTER TABLE IF EXISTS public.listings
ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1;

-- 2. Create user_delivery_addresses table for persisting saved delivery addresses
CREATE TABLE IF NOT EXISTS public.user_delivery_addresses (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_email text NOT NULL,
    recipient_name text,
    recipient_phone text,
    street_address_line1 text,
    street_address_line2 text,
    street_address_line3 text,
    city_town text,
    province text DEFAULT 'Gauteng',
    postal_code text,
    delivery_instructions text,
    created_at timestamp with time zone DEFAULT now()
);

-- Enable RLS and public access policies for user_delivery_addresses
ALTER TABLE public.user_delivery_addresses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public access to user_delivery_addresses" ON public.user_delivery_addresses;
CREATE POLICY "Public access to user_delivery_addresses" ON public.user_delivery_addresses FOR ALL USING (true);

GRANT ALL ON TABLE public.user_delivery_addresses TO anon, authenticated, service_role;

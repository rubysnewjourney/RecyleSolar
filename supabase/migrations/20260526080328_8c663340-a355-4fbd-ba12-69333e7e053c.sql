-- Listings: allow the full lifecycle (draft → active → inactive, plus historical sold/pending)
ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_status_check;
ALTER TABLE public.listings ADD CONSTRAINT listings_status_check
  CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'inactive'::text, 'sold'::text, 'pending'::text]));

-- Orders: ensure the escrow lifecycle statuses are allowed
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'in_escrow'::text, 'paid'::text, 'shipped'::text, 'completed'::text, 'cancelled'::text]));
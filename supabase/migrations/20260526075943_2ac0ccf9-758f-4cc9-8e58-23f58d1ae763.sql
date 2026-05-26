-- Listings: default new listings to draft (sellers explicitly publish)
ALTER TABLE public.listings ALTER COLUMN status SET DEFAULT 'draft';

-- Orders: timestamps for lifecycle transitions (escrow → shipped → received)
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;
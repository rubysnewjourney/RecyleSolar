-- 1. Remove public INSERT policy on panel-photos
DROP POLICY IF EXISTS "panel photos public insert" ON storage.objects;

-- 2. condition_reports: add explicit deny-all client policy (server uses service role, which bypasses RLS)
CREATE POLICY "no client access to condition_reports"
ON public.condition_reports
FOR ALL
TO anon, authenticated
USING (false)
WITH CHECK (false);

-- 3. orders: add owner-scoped SELECT policy (buyer or seller of the listing can see)
CREATE POLICY "orders viewable by buyer or seller"
ON public.orders
FOR SELECT
TO authenticated
USING (
  buyer_id = (auth.uid())::text
  OR EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.id = orders.listing_id AND l.seller_id = (auth.uid())::text
  )
);
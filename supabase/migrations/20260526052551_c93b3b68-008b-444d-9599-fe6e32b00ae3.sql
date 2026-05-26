-- 1) Orders: drop client SELECT policy (server uses service role for all order reads)
DROP POLICY IF EXISTS "orders viewable by buyer or seller" ON public.orders;

CREATE POLICY "no client access to orders"
ON public.orders
FOR ALL
TO anon, authenticated
USING (false)
WITH CHECK (false);

-- 2) Panel photos: require uploads to live under a folder named after the user's uid
DROP POLICY IF EXISTS "panel photos auth insert" ON storage.objects;

CREATE POLICY "panel photos owner insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'panel-photos'
  AND (storage.foldername(name))[1] = (auth.uid())::text
);
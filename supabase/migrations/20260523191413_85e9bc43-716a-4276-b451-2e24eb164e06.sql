
-- LISTINGS: keep public SELECT, remove public write
DROP POLICY IF EXISTS "public write listings" ON public.listings;

-- ORDERS: remove all public access (server-only via service role)
DROP POLICY IF EXISTS "public read orders" ON public.orders;
DROP POLICY IF EXISTS "public write orders" ON public.orders;

-- CONDITION REPORTS: remove all public access (server-only via service role)
DROP POLICY IF EXISTS "public read reports" ON public.condition_reports;
DROP POLICY IF EXISTS "public write reports" ON public.condition_reports;

-- PROFILES: keep public read, remove public write
DROP POLICY IF EXISTS "public write profiles" ON public.profiles;

-- STORAGE panel-photos: restrict writes to authenticated users
DROP POLICY IF EXISTS "panel photos auth insert" ON storage.objects;
DROP POLICY IF EXISTS "panel photos auth update" ON storage.objects;
DROP POLICY IF EXISTS "panel photos auth delete" ON storage.objects;
DROP POLICY IF EXISTS "panel photos public read" ON storage.objects;

CREATE POLICY "panel photos public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'panel-photos');

CREATE POLICY "panel photos auth insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'panel-photos');

CREATE POLICY "panel photos auth update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'panel-photos' AND owner = auth.uid())
  WITH CHECK (bucket_id = 'panel-photos' AND owner = auth.uid());

CREATE POLICY "panel photos auth delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'panel-photos' AND owner = auth.uid());

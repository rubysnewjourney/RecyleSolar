
-- Profiles (mock users for hackathon demo)
create table public.profiles (
  id text primary key,
  display_name text not null,
  role text not null check (role in ('seller','buyer','both')) default 'both',
  city text,
  state text,
  rating numeric(2,1) default 5.0,
  verified boolean default true,
  created_at timestamptz not null default now()
);

-- Listings
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id text not null references public.profiles(id) on delete cascade,
  brand text not null,
  model text not null,
  wattage int not null,
  quantity int not null,
  condition_grade text not null check (condition_grade in ('A','B','C')),
  location_city text not null,
  location_state text not null,
  location_zip text,
  price_per_unit numeric(10,2) not null,
  photo_urls text[] not null default '{}',
  serial_numbers text,
  mfg_year int,
  status text not null check (status in ('active','sold','pending')) default 'active',
  verified boolean default true,
  description text,
  created_at timestamptz not null default now()
);

create index listings_status_idx on public.listings(status);
create index listings_brand_idx on public.listings(brand);
create index listings_grade_idx on public.listings(condition_grade);

-- Condition reports (AI-generated)
create table public.condition_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  grade text not null,
  defects jsonb not null default '[]'::jsonb,
  notes text,
  price_low numeric(10,2),
  price_high numeric(10,2),
  ai_generated boolean default true,
  created_at timestamptz not null default now()
);

create index condition_reports_listing_idx on public.condition_reports(listing_id);

-- Orders
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete restrict,
  buyer_id text not null references public.profiles(id) on delete cascade,
  quantity int not null,
  price_per_unit numeric(10,2) not null,
  subtotal numeric(10,2) not null,
  platform_fee numeric(10,2) not null,
  freight_cost numeric(10,2) not null,
  carbon_cert boolean default false,
  carbon_cert_fee numeric(10,2) default 0,
  total numeric(10,2) not null,
  status text not null check (status in ('pending','paid','shipped','delivered')) default 'pending',
  stripe_session_id text,
  created_at timestamptz not null default now()
);

create index orders_buyer_idx on public.orders(buyer_id);
create index orders_listing_idx on public.orders(listing_id);

-- Enable RLS with permissive policies (hackathon demo, no auth)
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.condition_reports enable row level security;
alter table public.orders enable row level security;

create policy "public read profiles" on public.profiles for select using (true);
create policy "public write profiles" on public.profiles for all using (true) with check (true);

create policy "public read listings" on public.listings for select using (true);
create policy "public write listings" on public.listings for all using (true) with check (true);

create policy "public read reports" on public.condition_reports for select using (true);
create policy "public write reports" on public.condition_reports for all using (true) with check (true);

create policy "public read orders" on public.orders for select using (true);
create policy "public write orders" on public.orders for all using (true) with check (true);

-- Storage bucket for panel photos
insert into storage.buckets (id, name, public) values ('panel-photos', 'panel-photos', true);

create policy "panel photos public read" on storage.objects for select using (bucket_id = 'panel-photos');
create policy "panel photos public write" on storage.objects for insert with check (bucket_id = 'panel-photos');
create policy "panel photos public update" on storage.objects for update using (bucket_id = 'panel-photos');

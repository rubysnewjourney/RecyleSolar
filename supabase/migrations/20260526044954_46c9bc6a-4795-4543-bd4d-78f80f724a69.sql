
-- Auto-create a profile row when a new auth user signs up.
-- The profiles.id column is `text` so we cast the uuid to text.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, role, city, state)
  values (
    new.id::text,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'role', 'buyer'),
    new.raw_user_meta_data->>'city',
    new.raw_user_meta_data->>'state'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Allow signed-in users to update their own profile.
create policy "users update own profile"
on public.profiles
for update
to authenticated
using (auth.uid()::text = id)
with check (auth.uid()::text = id);

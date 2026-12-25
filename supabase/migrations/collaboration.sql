-- JetEdit — online presence, shared rooms and GitHub rights.
-- Run once in the Supabase SQL editor. Safe to run again.

create extension if not exists "pgcrypto";

-- --- profiles --------------------------------------------------------------

alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists has_github boolean not null default false;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

update public.profiles
set username = coalesce(nullif(username, ''), name)
where username is null or username = '';

-- True when the account has a GitHub identity.
create or replace function public.user_has_github(uid uuid)
returns boolean
language sql
security definer
stable
set search_path = public, auth
as $$
  select exists (
    select 1 from auth.identities i
    where i.user_id = uid and i.provider = 'github'
  );
$$;

-- Copy the GitHub flag to the profile row.
create or replace function public.sync_has_github()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid;
begin
  uid := coalesce(new.id, old.id);
  update public.profiles
  set has_github = public.user_has_github(uid),
      updated_at = now()
  where id = uid;
  return null;
end;
$$;

drop trigger if exists profiles_has_github on public.profiles;
create trigger profiles_has_github
  after insert or update on public.profiles
  for each row execute function public.sync_has_github();

drop trigger if exists identities_has_github on auth.identities;
create trigger identities_has_github
  after insert or delete on auth.identities
  for each row execute function public.sync_has_github();

-- Fill the flag for accounts that already have GitHub.
update public.profiles p
set has_github = public.user_has_github(p.id)
where p.has_github is distinct from public.user_has_github(p.id);

-- --- rooms -----------------------------------------------------------------

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  name text not null default 'Комната',
  owner_id uuid not null references auth.users (id) on delete cascade,
  active_file_name text not null default 'main.js',
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rooms_owner on public.rooms (owner_id);

alter table public.rooms enable row level security;

drop policy if exists "rooms: read" on public.rooms;
create policy "rooms: read" on public.rooms
  for select to authenticated using (true);

-- Only an account with GitHub makes rooms.
drop policy if exists "rooms: create with github" on public.rooms;
create policy "rooms: create with github" on public.rooms
  for insert to authenticated
  with check (owner_id = auth.uid() and public.user_has_github(auth.uid()));

drop policy if exists "rooms: update" on public.rooms;
create policy "rooms: update" on public.rooms
  for update to authenticated using (true) with check (true);

drop policy if exists "rooms: delete owner" on public.rooms;
create policy "rooms: delete owner" on public.rooms
  for delete to authenticated using (owner_id = auth.uid());

-- --- profiles rights -------------------------------------------------------

drop policy if exists "profiles: read" on public.profiles;
create policy "profiles: read" on public.profiles
  for select to authenticated using (true);

-- --- rights ----------------------------------------------------------------

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.rooms to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant execute on function public.user_has_github(uuid) to authenticated, service_role;
grant execute on function public.sync_has_github() to service_role;
